import sys, collections, statistics
sys.argv=[sys.argv[0]]
from analyze import *
import re
def norm(k): return re.sub(r'\d+', '#', k)
for b in BIRDS:
    rs=[r for r in rows if r[2]==b and 'error' not in r[8]]
    n=len(rs)
    cnt=collections.Counter(); rel=collections.defaultdict(list)
    lanes=collections.defaultdict(list)
    for r in rs:
        a,bb=r[9]
        for k,(x,y) in (bb.get('moved') or {}).items():
            cnt[k]+=1
            if isinstance(x,(int,float)) and isinstance(y,(int,float)) and abs(x)>1e-9: rel[k].append(abs(y-x)/abs(x))
        for k,d in lane_num_delta(a,bb).items(): lanes[k].append(abs(d))
    print(f'\n=== {b}: {n} steps; settings leaves that move, share of steps, median relative move per 0.05')
    for k,c in cnt.most_common(45):
        m=statistics.median(rel[k]) if rel[k] else float('nan')
        print(f'  {100*c/n:5.1f}%  {m:7.3f}  {k}')
    print('  -- lane means that move: share of steps, median |move|')
    for k,v in sorted(lanes.items(), key=lambda kv:-len(kv[1]))[:30]:
        print(f'  {100*len(v)/n:5.1f}%  {statistics.median(v):7.3f}  {k}')
