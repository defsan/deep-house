// Review iphone-hiss (11-23): WebKit's hand-over of a MediaStream's audio to a media element, replayed outside the
// browser. On an Apple phone the set leaves through a media element (`OUT = 'element'`, src/control.ts): the context
// renders into a MediaStreamAudioDestinationNode and the element plays its stream. WebKit's renderer for that stream
// (`AudioMediaStreamTrackRendererCocoa`) pushes every render quantum into `AudioSampleDataSource::pushSamplesInternal`
// (Source/WebCore/platform/audio/cocoa/AudioSampleDataSource.mm), which converts it to the output device's rate
// where the two differ and writes it into a ring buffer at a frame index worked out from the quantum's time. Each
// index is then held against where the last write ended, and taken as that where they are within a frame:
//
//     if (m_expectedNextPushedSampleTimeValue
//         && std::abs((float)m_expectedNextPushedSampleTimeValue - (float)ringBufferIndexToWrite) <= 1)
//         ringBufferIndexToWrite = m_expectedNextPushedSampleTimeValue;
//
// Both are int64 and both are cast to float. A float holds whole numbers exactly to 2^24: 16 777 216 frames, which
// is 349.5 s of sound at 48 kHz and 380.4 s at 44.1 kHz. Past that, two indices one frame apart can round to floats
// two apart (then four, then eight), the test fails, and the write lands a frame late (one frame of silence put in)
// or a frame early (one frame lost). Where the context and the device run at one rate the two indices are always
// equal and nothing happens. Where they differ (a context made at the phone speaker's 48 kHz, played on a 44.1 kHz
// Bluetooth route, or the other way round), a quantum is 117.6 or 139.3 frames, the index from the time and the
// count the converter made differ by a frame every few quanta, and each failed test is a click.
//
// This file is that function, line for line, around the system's own AudioConverter (the one WebKit calls), fed a
// 1 kHz sine in 128-frame quanta from the stream's first frame. It counts the frames put in and lost by the ten
// seconds, and writes the first channel of what the ring buffer would hold as raw float32 for a spectrum.
// `--fixed` compares the two indices as integers: the same run with the test as it was meant.
//
// MEASURED 11-23 (macOS's AudioConverter): a 48 kHz context on a 44.1 kHz device, nothing for 380 s, then 75 frames
// put in and 75 lost a second (everything but the tone at -22 dB under it, where it was at -102 dB), half that from
// 761 s, nothing from 1522 s; 44.1 kHz on 48 kHz, nothing for 349.5 s, then 16 and 16 a second (-30 dB), thinning by
// steps; the two rates one, or the test on integers: nothing, ever.
//
// **Not what the review found to be the owner's hiss** (that is the engine's cut nodes held by WebKit, `graph-scope.ts`): it
// needs a context and a device at two rates, which nothing has shown on the owner's phone. Kept because the fault is real, it
// is WebKit's, and the element path would meet it wherever the two rates part.
//
//   clang -O2 -Wno-four-char-constants -o <out> tools/hiss-webkit-push.c -framework AudioToolbox -framework CoreFoundation
//   hiss-webkit-push <context rate> <device rate> <seconds> [--fixed] [--raw out.f32]

#include <AudioToolbox/AudioToolbox.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define QUANTUM 128

typedef struct { float *ch[2]; UInt32 frames; } Input;

static OSStatus feed(AudioConverterRef c, UInt32 *n, AudioBufferList *io, AudioStreamPacketDescription **d, void *ref) {
  Input *in = (Input *)ref;
  if (!in->frames) { *n = 0; return 'more'; }
  *n = in->frames;
  for (UInt32 i = 0; i < io->mNumberBuffers; i++) { io->mBuffers[i].mData = in->ch[i]; io->mBuffers[i].mDataByteSize = in->frames * sizeof(float); }
  in->frames = 0;
  return 0;
}

static AudioStreamBasicDescription format(double rate) {
  AudioStreamBasicDescription f = {0};
  f.mSampleRate = rate; f.mFormatID = kAudioFormatLinearPCM;
  f.mFormatFlags = kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked | kAudioFormatFlagIsNonInterleaved;
  f.mBitsPerChannel = 32; f.mChannelsPerFrame = 2; f.mFramesPerPacket = 1; f.mBytesPerFrame = 4; f.mBytesPerPacket = 4;
  return f;
}

// MediaTime::toTimeScale, RoundingFlags::HalfAwayFromZero (Source/WTF/wtf/MediaTime.cpp)
static int64_t toTimeScale(int64_t value, int64_t scale, int64_t newScale) {
  __int128 v = (__int128)value * newScale;
  int64_t rem = (int64_t)(v % scale);
  int64_t out = (int64_t)(v / scale);
  if (rem && llabs(rem) * 2 >= scale) out += rem < 0 ? -1 : 1;
  return out;
}

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "usage: hiss-webkit-push <context rate> <device rate> <seconds> [--fixed] [--raw out.f32]\n"); return 2; }
  const double inRate = atof(argv[1]), outRate = atof(argv[2]);
  const int seconds = atoi(argv[3]);
  int fixed = 0; const char *raw = NULL;
  for (int i = 4; i < argc; i++) { if (!strcmp(argv[i], "--fixed")) fixed = 1; else if (!strcmp(argv[i], "--raw") && i + 1 < argc) raw = argv[++i]; }

  AudioStreamBasicDescription in = format(inRate), out = format(outRate);
  AudioConverterRef conv = NULL;
  const int same = inRate == outRate;   // AudioSampleDataConverter::setFormats: no regular converter where the formats are one
  if (!same && AudioConverterNew(&in, &out, &conv)) { fprintf(stderr, "no converter\n"); return 1; }

  const size_t capacity = (size_t)(inRate * 0.5);   // AudioSampleDataSource::create(description.sampleRate() * 0.5, ...)
  float *scratch[2] = { calloc(capacity, sizeof(float)), calloc(capacity, sizeof(float)) };
  float *quantum[2] = { calloc(QUANTUM, sizeof(float)), calloc(QUANTUM, sizeof(float)) };
  const int64_t total = (int64_t)seconds * (int64_t)outRate;
  float *ring = calloc((size_t)total + 2 * capacity, sizeof(float));   // the ring buffer, laid out flat: a frame never written is silence
  const int bins = seconds / 10 + 1;
  long *late = calloc(bins, sizeof(long)), *early = calloc(bins, sizeof(long)), *far = calloc(bins, sizeof(long));

  int haveInputOffset = 0;
  int64_t inputSampleOffset = 0, converterInputOffset = 0, expectedNext = 0;
  const int64_t pushes = (int64_t)seconds * (int64_t)inRate / QUANTUM;
  for (int64_t k = 0; k < pushes; k++) {
    for (int i = 0; i < QUANTUM; i++) {
      const double t = (double)(k * QUANTUM + i) / inRate;
      quantum[0][i] = quantum[1][i] = (float)(0.25 * sin(2 * M_PI * 1000.0 * t));
    }
    // MediaStreamAudioSource::consumeAudio: CMTimeMake(m_numberOfFrames, sampleRate)
    int64_t index = toTimeScale(k * QUANTUM, (int64_t)inRate, (int64_t)outRate);
    int64_t offset = 0;
    size_t sampleCount = QUANTUM;
    const float *data = quantum[0];
    if (!same) {
      Input feedIn = { { quantum[0], quantum[1] }, QUANTUM };
      struct { AudioBufferList list; AudioBuffer second; } abl;
      abl.list.mNumberBuffers = 2;
      for (int c = 0; c < 2; c++) { abl.list.mBuffers[c].mNumberChannels = 1; abl.list.mBuffers[c].mData = scratch[c]; abl.list.mBuffers[c].mDataByteSize = (UInt32)(capacity * sizeof(float)); }
      UInt32 made = (UInt32)capacity;
      const OSStatus err = AudioConverterFillComplexBuffer(conv, feed, &feedIn, &made, &abl.list, NULL);
      if (err && err != 'more') { fprintf(stderr, "convert: %d\n", (int)err); return 1; }
      const double expectedSampleCount = QUANTUM * outRate / inRate;
      if (expectedSampleCount > made) { offset = 0; sampleCount = (size_t)expectedSampleCount; }
      else { offset = (int64_t)(made - expectedSampleCount); sampleCount = made; }
      data = scratch[0];
    }
    if (!haveInputOffset) { inputSampleOffset = 0 - index; index = 0; haveInputOffset = 1; }
    else index += inputSampleOffset;
    if (converterInputOffset) index += converterInputOffset;
    const int64_t fromTime = index;
    const int near = fixed ? llabs(expectedNext - index) <= 1 : fabsf((float)expectedNext - (float)index) <= 1;
    if (expectedNext && near) index = expectedNext;
    if (expectedNext && index != expectedNext) {
      const int b = (int)(index / (int64_t)outRate / 10);
      if (b < bins) { if (index == expectedNext + 1) late[b]++; else if (index == expectedNext - 1) early[b]++; else far[b]++; }
    }
    (void)fromTime;
    expectedNext = index + (int64_t)sampleCount;
    if (index >= 0 && index + (int64_t)sampleCount < total + (int64_t)capacity) memcpy(ring + index, data, sampleCount * sizeof(float));   // CARingBuffer::store: a skipped frame stays silence, an early write lands on the last frame
    converterInputOffset += offset;
  }

  printf("context %.0f Hz -> device %.0f Hz, %d s, the test %s; 2^24 frames at the device's rate is %.1f s\n", inRate, outRate, seconds,
    fixed ? "on integers (as meant)" : "on floats (WebKit's)", 16777216.0 / outRate);
  printf("  from s   a frame of silence put in /s   a frame lost /s   further off /s\n");
  for (int b = 0; b < bins - 1; b += (b < 44 ? 2 : 6))
    printf("  %6d   %10.1f                   %10.1f        %10.1f\n", b * 10, late[b] / 10.0, early[b] / 10.0, far[b] / 10.0);
  if (raw) { FILE *f = fopen(raw, "wb"); fwrite(ring, sizeof(float), (size_t)total, f); fclose(f); }
  return 0;
}
