import json, glob, sys, os
D=os.path.dirname(os.path.abspath(__file__))
name, bird = sys.argv[1], sys.argv[2]
lanes = sys.argv[3].split(',') if len(sys.argv)>3 else ['bass','keys','pad']
f=[x for x in glob.glob(os.path.join(os.environ.get('TRAVEL', 'lab/travel'), '*.json')) if json.load(open(x))['name']==name][0]
s=json.load(open(f))
prev=None
for r in s['birds'][bird]:
    if 'error' in r: print(r['v'], 'ERROR', r['error'][:80]); prev=None; continue
    out=[f"{r['v']:.2f} {r['pct']:3d}% bpm {r['bpm']:.0f} bars {r['bars']} room {r['room']}"]
    for l in lanes:
        L=r['layers'].get(l)
        if not L: out.append(f'{l}: -'); continue
        kn=' '.join(f'{k}={v}' for k,v in (L.get('knobs') or {}).items())
        out.append(f"{l}: {'+'.join(L['voices'])} n{L['n']} {L['gainDb']}dB {L['notes'][:4]} rv{L.get('reverb')} dl{L.get('delay')} {kn}")
    print(' | '.join(out))
    mv=r.get('moved') or {}
    keep={k:v for k,v in mv.items() if not k.startswith(('master.busComp','master.sumClip','plan.themeGain','program.levels','plan.sound.roles'))}
    if keep: print('      moved: '+'; '.join(f'{k} {a}->{b}' for k,(a,b) in list(keep.items())[:14])+(f' (+{len(keep)-14})' if len(keep)>14 else ''))
