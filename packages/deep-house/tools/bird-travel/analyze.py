#!/usr/bin/env python3
"""Round review-birds: read the walks tools/bird-travel.ts wrote (TRAVEL=<its --out folder>) and classify every 0.05
step of every bird's walk as dead (the program identical), a glide (numbers only) or a cliff (a redraw). Scratch
readers beside it: felt.py (the quiet runs), collateral.py (lanes redrawn together), reach.py (the knobs' reach),
moved.py (the settings that move), walk.py <start> <bird> [lanes] (one walk, step by step), sound.py <jsonl> (the
renders of tools/bird-travel-render.ts as tables)."""
import json, glob, sys, collections, os, re
D = os.path.dirname(os.path.abspath(__file__))
BIRDS = ['ember', 'tide', 'zephyr', 'root', 'gleam', 'veil', 'spark', 'loom']
files = sorted(glob.glob(os.path.join(os.environ.get('TRAVEL', 'lab/travel'), '*.json')))  # TRAVEL: the folder tools/bird-travel.ts wrote
group = sys.argv[1] if len(sys.argv) > 1 else None

def lane_num_delta(a, b):
    """largest continuous move over shared lanes: level dB and sends"""
    out = {}
    for lane in set(a['layers']) & set(b['layers']):
        x, y = a['layers'][lane], b['layers'][lane]
        for k in ('gainDb', 'reverb', 'hall', 'delay', 'room', 'lp', 'cutoffMul', 'spread', 'panAbs', 'release', 'drive', 'background', 'echo'):
            if x.get(k) is None or y.get(k) is None: continue
            d = abs(x[k] - y[k])
            if d > 1e-6: out[f'{lane}.{k}'] = round(y[k] - x[k], 4)
        kx, ky = x.get('knobs') or {}, y.get('knobs') or {}
        for k in set(kx) | set(ky):
            if x['voices'] != y['voices']: continue
            p, q = kx.get(k), ky.get(k)
            if p is None or q is None:
                out[f'{lane}.knob.{k}'] = 1.0; continue
            if abs(p - q) > 1e-9 and abs(p) > 1e-9: out[f'{lane}.knob.{k}'] = round((q - p) / abs(p), 4)
    return out

def classify(a, b):
    """what a step changed, as a set of words"""
    w = set()
    if 'error' in a or 'error' in b: return {'error'}
    if a['whole'] == b['whole']: return {'dead'}
    if a['bpm'] != b['bpm']: w.add('tempo')
    if a['form'] != b['form']: w.add('form')
    if a['room'] != b['room']: w.add('room')
    if a['key'] != b['key']: w.add('key')
    if a['selected'] != b['selected']: w.add('parts')
    dd = [k for k in set(a['dice']) | set(b['dice']) if a['dice'].get(k) != b['dice'].get(k)]
    if dd: w.add('dice')
    la, lb = set(a['layers']), set(b['layers'])
    if la != lb: w.add('lanes')
    voice = notes = rhythm = count = False
    for lane in la & lb:
        x, y = a['layers'][lane], b['layers'][lane]
        if x['voices'] != y['voices']: voice = True
        if x['notes'] != y['notes']: notes = True
        if x['rhythm'] != y['rhythm']: rhythm = True
        if x['n'] != y['n']: count = True
    if voice: w.add('voices')
    if notes and 'tempo' not in w: w.add('notes')
    elif notes: w.add('notes')
    if lane_num_delta(a, b): w.add('levels')
    if b.get('moved'): w.add('settings')
    if a['automation'] != b['automation']: w.add('automation')
    return w or {'other'}

CLIFF = {'form', 'room', 'key', 'parts', 'lanes', 'voices', 'notes', 'dice'}

rows = []  # (start, group, bird, i, v0, v1, pct0, pct1, words, detail)
for f in files:
    s = json.load(open(f))
    if group and not s['group'].startswith(group): continue
    for b in BIRDS:
        r = s['birds'][b]
        for i in range(len(r) - 1):
            w = classify(r[i], r[i + 1])
            rows.append((s['name'], s['group'], b, i, r[i]['v'], r[i + 1]['v'], r[i]['pct'], r[i + 1]['pct'], w, (r[i], r[i + 1])))

def kind(w):
    if 'error' in w: return 'error'
    if 'dead' in w: return 'dead'
    if w & CLIFF: return 'cliff'
    return 'glide'

if __name__ == '__main__':
    starts = sorted({r[0] for r in rows})
    print(f'{len(starts)} starts, {len(rows)} steps')
    print('\n== per bird: share of 0.05 steps that are dead / glide only / cliff')
    for b in BIRDS:
        rs = [r for r in rows if r[2] == b]
        c = collections.Counter(kind(r[8]) for r in rs)
        n = len(rs)
        words = collections.Counter(w for r in rs for w in r[8])
        print(f'{b:7s} dead {100*c["dead"]/n:5.1f}%  glide {100*c["glide"]/n:5.1f}%  cliff {100*c["cliff"]/n:5.1f}%  err {c["error"]}   | ' + ' '.join(f'{k}:{100*v/n:.0f}' for k, v in words.most_common(14)))
    print('\n== per bird, per step: dead share / cliff share (of starts)')
    for b in BIRDS:
        line_d, line_c = [], []
        for i in range(20):
            rs = [r for r in rows if r[2] == b and r[3] == i]
            line_d.append(f'{100*sum(kind(r[8])=="dead" for r in rs)/len(rs):3.0f}')
            line_c.append(f'{100*sum(kind(r[8])=="cliff" for r in rs)/len(rs):3.0f}')
        pcts = [r[6] for r in rows if r[2] == b and r[0] == starts[0]][:20]
        print(f'{b:7s} pct  ' + ' '.join(f'{p:3d}' for p in pcts))
        print(f'        dead ' + ' '.join(line_d))
        print(f'        clif ' + ' '.join(line_c))
    print('\n== longest dead run per bird (in ring percent), per start: median, max, and share of starts with a dead run >= 10 % and >= 20 %')
    for b in BIRDS:
        runs = []
        for st in starts:
            rs = sorted([r for r in rows if r[2] == b and r[0] == st], key=lambda r: r[3])
            best = 0; cur = None
            for r in rs:
                if kind(r[8]) == 'dead':
                    cur = (cur[0], r[7]) if cur else (r[6], r[7])
                    best = max(best, cur[1] - cur[0])
                else: cur = None
            runs.append((best, st))
        runs.sort()
        med = runs[len(runs) // 2][0]
        print(f'{b:7s} median {med:3d}  max {runs[-1][0]:3d} ({runs[-1][1]})  >=10%: {100*sum(x[0]>=10 for x in runs)/len(runs):3.0f}%  >=20%: {100*sum(x[0]>=20 for x in runs)/len(runs):3.0f}%  whole walk dead: {sum(x[0]>=129 for x in runs)}')
