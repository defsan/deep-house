import json, glob, os, collections
D=os.path.dirname(os.path.abspath(__file__))
BIRDS=['ember','tide','zephyr','root','gleam','veil','spark','loom']
agg=collections.defaultdict(lambda: collections.defaultdict(lambda:[0,0]))   # group -> (bird) -> [reached, total]
lane=collections.defaultdict(lambda: collections.defaultdict(lambda:[0,0]))
noknob=collections.Counter(); allv=collections.Counter()
per={}
for f in sorted(glob.glob(os.path.join(os.environ.get('TRAVEL', 'lab/travel'), '*.json'))):
    s=json.load(open(f))
    g=s['group'] if s['group']!='tile' else 'tile '+s['name'].split(' seed')[0][5:]
    tot=collections.defaultdict(lambda:[0,0])
    for b in BIRDS:
        for r in s['birds'][b]:
            if 'error' in r: continue
            for ln,L in r['layers'].items():
                n=L['n']
                agg[g][b][1]+=n; agg[g][b][0]+=n*L['reach'].get(b,0)
                lane[ln][b][1]+=n; lane[ln][b][0]+=n*L['reach'].get(b,0)
                tot[b][1]+=n; tot[b][0]+=n*L['reach'].get(b,0)
                if b=='zephyr':
                    for v,sh in L['share'].items():
                        allv[(ln,v)]+=n*sh
                        if not L['reach']: noknob[(ln,v)]+=n*sh
    per[s['name']]={b:round(100*tot[b][0]/max(1,tot[b][1])) for b in BIRDS}
print('share of a track\'s notes (all lanes, while that bird walks) played by a voice with a knob on the bird, %')
print('group'.ljust(26)+' '.join(f'{b:>7s}' for b in BIRDS))
for g in sorted(agg): print(g.ljust(26)+' '.join(f'{100*agg[g][b][0]/max(1,agg[g][b][1]):7.0f}' for b in BIRDS))
print('\nby lane')
for ln in sorted(lane, key=lambda l:-lane[l]['ember'][1]): print(ln.ljust(26)+' '.join(f'{100*lane[ln][b][0]/max(1,lane[ln][b][1]):7.0f}' for b in BIRDS)+f"   n={lane[ln]['ember'][1]}")
print('\nper start'); 
for k,v in per.items(): print(k.ljust(28)+' '.join(f'{v[b]:7d}' for b in BIRDS))
print('\nmost-played voices with no knob at all (lane, voice, share of that lane\'s notes during Zephyr walks)')
lt=collections.Counter()
for (ln,v),n in allv.items(): lt[ln]+=n
for (ln,v),n in noknob.most_common(60):
    if ln in ('bass','keys','pad','lead','riff','stab','chords','drone','held','voice','arp') or True:
        print(f'  {ln:10s} {v:28s} {100*n/lt[ln]:5.1f}%')
