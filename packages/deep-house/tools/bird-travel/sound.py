import json, sys, collections
rows=[json.loads(l) for l in open(sys.argv[1]) if l.strip()]
by=collections.defaultdict(list)
for r in rows: by[(r['name'],r['bird'])].append(r)
B=['sub','low','lowMid','mid','presence','air']
for (name,bird),rs in sorted(by.items()):
    rs.sort(key=lambda r:r['v'])
    print(f'\n{name} | {bird}')
    print('   v  pct  bpm   LUFS  trim   sub   low  lmid   mid  pres   air  centroid width crest  section        events')
    for r in rs:
        if 'error' in r: print(f"  {r['v']:.2f} ERROR {r['error'][:80]}"); continue
        b=r['bands']; t=sum(10**(b[k]/10) for k in B); rel=[10*__import__('math').log10(10**(b[k]/10)/t) for k in B]
        ev=' '.join(f'{k}:{v}' for k,v in sorted(r['events'].items()))
        print(f"  {r['v']:.2f} {r['pct']:3d} {r['bpm']:4.0f} {r['lufs']:6.1f} {r['trimDb']:5.1f} "+' '.join(f'{x:5.1f}' for x in rel)+f"  {r['centroid']:6d} {r['width']:6.1f} {r['crest']:5.1f}  {r['section']:14s} {ev[:90]}")
