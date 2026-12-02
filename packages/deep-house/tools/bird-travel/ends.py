"""The two ends of a run, rendered (tools/bird-travel-render.ts --jobs): what moved between them (round review-birds)."""
import json, sys, collections
rows=[json.loads(l) for l in open(sys.argv[1]) if l.strip()]
by=collections.defaultdict(list)
for r in rows:
    if 'error' not in r: by[(r['name'],r['bird'])].append(r)
B=['sub','low','lowMid','mid','presence','air']
print('start | bird | from % to % | LUFS move | largest band move (dB) | centroid | the side | the same notes in the window')
worst=[]
for (name,bird),rs in sorted(by.items(), key=lambda kv:(kv[0][1],kv[0][0])):
    rs.sort(key=lambda r:r['v'])
    if len(rs)<2: continue
    a,z=rs[0],rs[-1]
    d={k:z['bands'][k]-a['bands'][k]-(0) for k in B}
    # bands as shares of the mix, so a level move does not read as six band moves
    import math
    def share(r): t=sum(10**(r['bands'][k]/10) for k in B); return {k:10*math.log10(10**(r['bands'][k]/10)/t) for k in B}
    sa,sz=share(a),share(z); ds={k:sz[k]-sa[k] for k in B}
    k=max(B[:5], key=lambda k:abs(ds[k]))
    same=a['events']==z['events'] and a['section']==z['section']
    print(f"{name} | {bird} | {a['pct']} to {z['pct']} | {z['lufs']-a['lufs']:+.1f} | {k} {ds[k]:+.1f} | {a['centroid']} to {z['centroid']} Hz | {z['width']-a['width']:+.1f} | {'yes' if same else 'no'}")
