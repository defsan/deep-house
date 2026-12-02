import sys, collections
sys.argv=[sys.argv[0]]
from analyze import *
LANES=['kick','clap','hats','shaker','bass','keys','pad']
print('per 5-point step: lanes whose notes change together (of kick, clap, hats, shaker, bass, keys, pad present on both sides)')
print('bird     none   1-2 lanes   3+ lanes  all present |  per 20 % pull (4 steps below the house): chance of an all-lane redraw')
for b in BIRDS:
    rs=[r for r in rows if r[2]==b and 'error' not in r[8]]
    c=collections.Counter()
    dice=collections.Counter()
    for r in rs:
        a,bb=r[9]
        both=[l for l in LANES if l in a['layers'] and l in bb['layers']]
        ch=[l for l in both if a['layers'][l]['notes']!=bb['layers'][l]['notes']]
        k='none' if not ch else ('all' if len(ch)==len(both) and len(both)>=3 else ('3+' if len(ch)>=3 else '1-2'))
        c[k]+=1
        if k in('all','3+'):
            for d in set(a['dice'])|set(bb['dice']):
                if a['dice'].get(d)!=bb['dice'].get(d): dice[d]+=1
            if a['form']!=bb['form']: dice['FORM']+=1
            if a['bpm']!=bb['bpm']: dice['BPM']+=1
            if a['bars']!=bb['bars']: dice['BARS']+=1
            if a['selected']!=bb['selected']: dice['PARTS']+=1
            if a['room']!=bb['room']: dice['ROOM']+=1
    n=len(rs); big=(c['all']+c['3+'])/n
    print(f"{b:7s} {100*c['none']/n:5.0f}% {100*c['1-2']/n:8.0f}% {100*c['3+']/n:9.0f}% {100*c['all']/n:9.0f}%   | {100*(1-(1-big)**4):4.0f}%    with a big redraw: "+' '.join(f'{k}:{100*v/max(1,c["all"]+c["3+"]):.0f}' for k,v in dice.most_common(9)))
