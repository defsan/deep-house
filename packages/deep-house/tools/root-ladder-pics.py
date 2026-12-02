# The pairs' pictures (round root-ladder): for each tile and seed, the eight bars at Root 0.717, 0.86 and 1 stacked on one
# log-frequency spectrogram scale (the mix; and the bass stem alone), with a 16th grid, so the picture is read before
# any number. And the numbers after it: per Root the bass stem's power in the sub (under 100 Hz), the body (100-300)
# and the edge's band (300 Hz-2 kHz), the drums stem's level, and the bass over the drums (RMS), all in dB.
#
#   python tools/root-ladder-pics.py <wav dir> <jobs-render.json> <out dir>
import sys, json, os, numpy as np, soundfile as sf, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from scipy.signal import stft

wavs, jobsFile, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)
jobs = json.load(open(jobsFile))
ROOTS = ['0.717', '0.86', '1.00']

def load(name, stem):
    x, sr = sf.read(os.path.join(wavs, f'{name}-{stem}.wav'))
    if x.ndim > 1: x = x.mean(1)
    return x, sr

def db(x): return 10 * np.log10(max(x, 1e-18))
def power(x, sr, lo, hi):
    f, t, Z = stft(x, sr, nperseg=4096, noverlap=3072)
    P = (np.abs(Z) ** 2).mean(1)
    m = (f >= lo) & (f < hi)
    return float(P[m].sum())
def rms_db(x): return float(20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12))

table = {}
groups = {}
for j in jobs:
    key = j['name'].rsplit('-ro', 1)[0]
    groups.setdefault(key, {})[j['name'].rsplit('-ro', 1)[1]] = j
for key, by in sorted(groups.items()):
    for stem in ('mix', 'bass'):
        fig, ax = plt.subplots(3, 1, figsize=(16, 10))
        for a, ro in zip(ax, ROOTS):
            j = by.get(ro)
            if not j: continue
            x, sr = load(j['name'], stem)
            bar = j['barSeconds']
            f, t, Z = stft(x, sr, nperseg=2048, noverlap=1792)
            S = 20 * np.log10(np.abs(Z) + 1e-9)
            a.pcolormesh(t / bar * 16, f, S, vmin=-90, vmax=-10, shading='auto', cmap='magma')
            a.set_yscale('symlog', linthresh=200); a.set_ylim(30, 16000)
            a.set_title(f'{key} {stem}: Root {ro}  (bars {j["fromBar"]}-{j["toBar"]})')
            a.set_xticks(range(0, 129, 8)); a.grid(axis='x', color='w', alpha=0.2)
            for s in range(0, 129, 16): a.axvline(s, color='c', alpha=0.35, lw=0.8)
        ax[-1].set_xlabel('16ths (lines on the bars)')
        plt.tight_layout(); plt.savefig(os.path.join(out, f'{key}-{stem}.png'), dpi=72); plt.close(fig)
    row = {}
    for ro in ROOTS:
        j = by.get(ro)
        if not j: continue
        b, sr = load(j['name'], 'bass'); d, _ = load(j['name'], 'drums'); m, _ = load(j['name'], 'mix')
        row[ro] = { 'sub': round(db(power(b, sr, 20, 100)), 1), 'body': round(db(power(b, sr, 100, 300)), 1), 'edge': round(db(power(b, sr, 300, 2000)), 1), 'top': round(db(power(b, sr, 2000, 8000)), 1),
                    'bassDb': round(rms_db(b), 1), 'drumsDb': round(rms_db(d), 1), 'mixDb': round(rms_db(m), 1), 'bassOverDrums': round(rms_db(b) - rms_db(d), 1) }
    table[key] = row
    base = row.get('0.717')
    print(key)
    for ro, r in row.items():
        d = { k: round(v - base[k], 1) for k, v in r.items() } if base else {}
        print(f"  Root {ro}: bass {r['bassDb']} dB (drums {r['drumsDb']}, bass over drums {r['bassOverDrums']}); sub {r['sub']} body {r['body']} edge {r['edge']} top {r['top']}"
              + (f"   | vs the house: bass {d['bassDb']:+}, sub {d['sub']:+}, body {d['body']:+}, edge {d['edge']:+}, top {d['top']:+}, mix {d['mixDb']:+}" if base and ro != '0.717' else ''))
json.dump(table, open(os.path.join(out, 'table.json'), 'w'), indent=1)
