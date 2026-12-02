// Review iphone-hiss (11-23): does a browser's own Web Audio lose accuracy as the context's clock grows? A playlist
// heard for three tracks is a context ten minutes old, and a phase or a time kept in single precision somewhere
// under the page (an oscillator, a ramp, a delay's read head) would put a hiss on everything that slowly grows.
//
// Each case below is a small graph whose output repeats exactly every second (a second of a wave in a looped
// buffer, events on eighths of a second), rendered offline for `--seconds`. The second from 10 s is held against
// later ones: the residue, in dB under the signal, is what the clock's age cost (-300: the same samples). The three
// oscillator cases are read apart: an OscillatorNode's frequency is a few parts in 1e8 off in WebKit, so its phase
// walks against the first second (a detune, no noise); the plain sine's line is its own power above 8 kHz, in dB
// under the whole, which a hiss would raise. Silent by construction (offline renders).
//
//   node tools/hiss-clock.ts [--engine webkit|chromium] [--seconds 1500] [--rate 48000]

import { playwright, launchOptions } from '../../engine/tools/harness.ts';

const argv = process.argv.slice(2);
const take = (k: string, d: string) => { const i = argv.indexOf(`--${k}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const ENGINE = take('engine', 'webkit');
const SECONDS = +take('seconds', '1500');
const RATE = +take('rate', '48000');

const PAGE = `
async function run(name, seconds, rate) {
  const ctx = new OfflineAudioContext(1, seconds * rate, rate);
  const T = seconds;
  const osc = (hz, type = 'sine') => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.start(0); return o; };
  const noise = (len) => { const b = ctx.createBuffer(1, len, rate); const d = b.getChannelData(0); let s = 12345; for (let i = 0; i < len; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = s / 0x40000000 - 1; } return b; };
  const out = ctx.destination;
  // a source that repeats exactly: one second of a wave in a looped buffer (an OscillatorNode's own phase drifts by a
  // few parts in 1e8, which is a detune and no noise, and would hide everything behind it)
  const loop = (hz, type = 'sine') => { const b = ctx.createBuffer(1, rate, rate); const d = b.getChannelData(0);
    for (let i = 0; i < rate; i++) { const ph = (i * hz / rate) % 1; d[i] = type === 'sine' ? Math.sin(2 * Math.PI * ph) : 2 * ph - 1; }
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.start(0); return s; };
  const cases = {
    'oscillator, sine 1 kHz': () => osc(1000).connect(out),
    'oscillator, saw 110 Hz': () => { const g = ctx.createGain(); g.gain.value = 0.5; osc(110, 'sawtooth').connect(g).connect(out); },
    'oscillator, detune by a 1 Hz LFO': () => { const o = osc(440, 'sawtooth'); const d = ctx.createGain(); d.gain.value = 30; osc(1).connect(d).connect(o.detune); const g = ctx.createGain(); g.gain.value = 0.5; o.connect(g).connect(out); },
    'gain, linear ramps every 1/8 s': () => { const g = ctx.createGain(); g.gain.setValueAtTime(0, 0); for (let t = 0; t < T; t += 0.125) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.0625); g.gain.linearRampToValueAtTime(0.0001, t + 0.125); } loop(1000).connect(g).connect(out); },
    'gain, exponential ramps every 1/8 s': () => { const g = ctx.createGain(); for (let t = 0; t < T; t += 0.125) { g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.125); } loop(1000).connect(g).connect(out); },
    'gain, setTarget every 1/8 s': () => { const g = ctx.createGain(); for (let t = 0; t < T; t += 0.125) { g.gain.setValueAtTime(1, t); g.gain.setTargetAtTime(0, t + 0.01, 0.02); } loop(1000).connect(g).connect(out); },
    'gain, value curves every 1/4 s': () => { const g = ctx.createGain(); const c = new Float32Array(64); for (let i = 0; i < 64; i++) c[i] = Math.sin(Math.PI * i / 63); for (let t = 0; t < T; t += 0.25) g.gain.setValueCurveAtTime(c, t, 0.1875); loop(1000).connect(g).connect(out); },
    'noise loop, 1 s': () => { const s = ctx.createBufferSource(); s.buffer = noise(rate); s.loop = true; s.start(0); s.connect(out); },
    'noise loop, 0.5 s at half rate': () => { const s = ctx.createBufferSource(); s.buffer = noise(rate / 2); s.loop = true; s.playbackRate.value = 0.5; s.start(0); s.connect(out); },
    'one-shots at 1/8 s + 1/3 ms': () => { const b = noise(2048); for (let t = 0; t < T; t += 0.125) { const s = ctx.createBufferSource(); s.buffer = b; s.start(t + 16 / rate); s.connect(out); } },
    'delay, swept by a 1 Hz LFO': () => { const d = ctx.createDelay(0.1); d.delayTime.value = 0.01; const m = ctx.createGain(); m.gain.value = 0.004; loop(1).connect(m).connect(d.delayTime); loop(1000).connect(d).connect(out); },
    'delay with feedback 0.6': () => { const d = ctx.createDelay(1); d.delayTime.value = 0.125; const f = ctx.createGain(); f.gain.value = 0.6; const s = ctx.createBufferSource(); s.buffer = noise(rate); s.loop = true; s.start(0); const g = ctx.createGain(); g.gain.value = 0.2; s.connect(g).connect(d); d.connect(f).connect(d); d.connect(out); },
    'lowpass, swept by a 2 Hz LFO': () => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2000; f.Q.value = 4; const m = ctx.createGain(); m.gain.value = 1500; loop(2).connect(m).connect(f.frequency); const g = ctx.createGain(); g.gain.value = 0.3; loop(110, 'sawtooth').connect(g).connect(f).connect(out); },
    'lowpass, frequency ramps every 1/8 s': () => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2; for (let t = 0; t < T; t += 0.125) { f.frequency.setValueAtTime(8000, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.125); } const g = ctx.createGain(); g.gain.value = 0.3; loop(110, 'sawtooth').connect(g).connect(f).connect(out); },
    'waveshaper 4x on a 1 kHz sine': () => { const w = ctx.createWaveShaper(); const c = new Float32Array(1025); for (let i = 0; i < 1025; i++) c[i] = Math.tanh(3 * (i / 512 - 1)); w.curve = c; w.oversample = '4x'; loop(1000).connect(w).connect(out); },
    'compressor on a pulsed tone': () => { const g = ctx.createGain(); for (let t = 0; t < T; t += 0.25) { g.gain.setValueAtTime(1, t); g.gain.setValueAtTime(0.05, t + 0.125); } const c = ctx.createDynamicsCompressor(); c.threshold.value = -24; c.ratio.value = 8; loop(1000).connect(g).connect(c).connect(out); },
    'stereo panner swept (mono sum)': () => { const p = ctx.createStereoPanner(); loop(1).connect(p.pan); loop(1000).connect(p).connect(out); },
    'convolver, 0.5 s room': () => { const c = ctx.createConvolver(); const b = noise(rate / 2); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] *= Math.exp(-6 * i / d.length) * 0.05; c.normalize = false; c.buffer = b; const g = ctx.createGain(); for (let t = 0; t < T; t += 0.25) { g.gain.setValueAtTime(1, t); g.gain.setValueAtTime(0, t + 0.01); } loop(1000).connect(g).connect(c).connect(out); },
  };
  if (name === '?') return Object.keys(cases);
  cases[name]();
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0);
  const res = [];
  // an oscillator is read on its own: the high band (above 8 kHz) of a 1 kHz sine's second, in dB under the whole,
  // by a plain DFT of 4096 Hann-windowed frames; a hiss would raise it, a detune would not
  const hiss = (at) => { const N = 4096, o = at * rate; let tot = 0, hf = 0; const w = new Float64Array(N);
    for (let i = 0; i < N; i++) w[i] = d[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    for (let k = 1; k < N / 2; k += 1) { if (k * rate / N < 8000 && k % 16) continue; let re = 0, im = 0;
      for (let i = 0; i < N; i++) { re += w[i] * Math.cos(2 * Math.PI * k * i / N); im -= w[i] * Math.sin(2 * Math.PI * k * i / N); }
      const p = re * re + im * im; if (k * rate / N >= 8000) hf += p; else tot += p * 16; }
    return 10 * Math.log10(hf / (tot + hf) + 1e-30); };
  for (const at of [60, Math.floor(T / 4), Math.floor(T / 2), T - 2]) {
    if (name === 'oscillator, sine 1 kHz') { res.push([at, hiss(at)]); continue; }
    let e = 0, s = 0;
    for (let i = 0; i < rate; i++) { const a = d[10 * rate + i], b = d[at * rate + i]; e += (a - b) * (a - b); s += a * a; }
    res.push([at, s > 0 ? 10 * Math.log10(e / s + 1e-30) : 0]);
  }
  return res;
}
`;

const { pw, label } = await playwright();
const browser = await pw[ENGINE].launch(launchOptions(ENGINE));
console.log(`${label}, ${ENGINE}; ${SECONDS} s offline at ${RATE} Hz; the second from 10 s against a later one, residue in dB under the signal (-300: the same samples); the plain sine: its power above 8 kHz`);
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: PAGE });
  const names = await page.evaluate('run("?", 1, 48000)') as string[];
  for (const name of names) {
    try {
      const res = await page.evaluate(`run(${JSON.stringify(name)}, ${SECONDS}, ${RATE})`) as Array<[number, number]>;
      console.log(`  ${name.padEnd(40)} ${res.map(([at, v]) => `${at} s: ${v.toFixed(0)}`).join('   ')}`);
    } catch (e) {
      console.log(`  ${name.padEnd(40)} failed: ${(e as Error).message.split('\n')[0]}`);
    }
  }
} finally {
  await browser.close();
}
