# Which voices take drive, read off the pairs tools/voice-drive.ts rendered (round root-ladder): for each voice, the
# clean and the driven render of eight bars alone. Two numbers, then one fact:
#   thicken  the decibels the driven copy adds in the band the edge lives in (2-8 kHz for a struck or held voice through
#            the harmonic bus's edge; 150 Hz-2 kHz for a bass through the bass bus's copy), the whole window's power
#   fizz     how much more noise-like the top became: the spectral flatness of the driven render less the clean's, in
#            the same band (0 a pure tone, 1 noise)
#   takes    thicken over 9 dB (a fifth of the band's power doubled is nought, three times is one), held to 0..1, times
#            one less the fizz over 0.2, held to 0..1: harmonics that thicken while the notes stay legible take the
#            drive; mush or fizz does not
#
#   python tools/voice-drive.py <dir of the renders> <src/voice-drive.json>
import sys, json, os, numpy as np, soundfile as sf
from scipy.signal import stft

d, out = sys.argv[1], sys.argv[2]
facts = json.load(open(os.path.join(d, 'facts.json')))

def spectrum(path):
    x, sr = sf.read(path)
    if x.ndim > 1: x = x.mean(1)
    f, t, Z = stft(x, sr, nperseg=4096, noverlap=3072)
    P = (np.abs(Z) ** 2).mean(1)
    return f, P

def band(f, P, lo, hi):
    m = (f >= lo) & (f < hi)
    return P[m]

def flatness(p):
    p = np.maximum(p, 1e-18)
    return float(np.exp(np.mean(np.log(p))) / np.mean(p))

table = {}
for voice, F in sorted(facts.items()):
    a, b = os.path.join(d, f'{voice}-clean.wav'), os.path.join(d, f'{voice}-driven.wav')
    if not (os.path.exists(a) and os.path.exists(b)): continue
    f, Pc = spectrum(a); _, Pd = spectrum(b)
    lo, hi = (150, 2000) if F['layer'] == 'bass' else (2000, 8000)
    ec, ed = band(f, Pc, lo, hi).sum(), band(f, Pd, lo, hi).sum()
    whole_c, whole_d = Pc.sum(), Pd.sum()
    if whole_c <= 0: continue
    thicken = 10 * np.log10((ed + 1e-18) / (ec + 1e-18))
    fizz = flatness(band(f, Pd, lo, hi)) - flatness(band(f, Pc, lo, hi))
    level = 10 * np.log10((whole_d + 1e-18) / (whole_c + 1e-18))
    # a voice the stage does not reach (its own path past the bus: the piano, the conversation's bells and bowls, a
    # style's clean keys) renders the same both ways: no fact, and it stands at the draw's middle
    reached = abs(thicken) > 0.3 or abs(level) > 0.3
    takes = max(0.0, min(1.0, thicken / 9)) * max(0.0, min(1.0, 1 - fizz / 0.2)) if reached else None
    table[voice] = { 'layer': F['layer'], 'reached': reached, 'thickenDb': round(float(thicken), 2), 'fizz': round(float(fizz), 3), 'levelDb': round(float(level), 2), 'takes': None if takes is None else round(float(takes), 3), 'where': F['where'], 'bars': [F['from'], F['from'] + 8], 'notes': F['notes'] }
    print(f"{voice:20s} {F['layer']:5s} thicken {thicken:6.2f} dB  fizz {fizz:+.3f}  level {level:+.2f} dB  takes {'-' if takes is None else f'{takes:.2f}'}")

doc = {
  'kind': 'voice-drive', 'schema': 1,
  'note': 'Which voices take drive, measured from the sound by tools/voice-drive.ts and voice-drive.py (round root-ladder, his idea 11-09: voices following Root toward the ones that take a harder grit). Each voice alone, eight bars of a theme where it plays, rendered clean and through the stage the Root ladder drives it with (a struck or held voice: the harmonic bus edge at drive 0.88, its copy six decibels under the bus; a bass: the bass bus driven copy at drive 0.6, six under). thickenDb: the decibels the copy adds in the band the edge lives in (2-8 kHz; a bass 150 Hz-2 kHz). fizz: how much more noise-like that band became (spectral flatness, driven less clean). takes: thicken over 9 dB held to 0..1, times one less fizz over 0.2 held to 0..1: harmonics that thicken while the notes stay legible. reached: whether the stage reaches the voice at all (the piano, the bells and bowls and a style's clean keys pass it; they carry no fact and stand at the draw's middle). Read by the timbre lists draw (spell.ts drawTimbre) past the house Root: a lean toward the voices that take it, never a switch. Re-run when a voice or the stage changes.',
  'voices': table,
}
json.dump(doc, open(out, 'w'), indent=1)
open(out, 'a').write('\n')
print(f'{len(table)} voices -> {out}')
