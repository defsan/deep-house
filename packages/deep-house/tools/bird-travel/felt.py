import sys, collections, statistics, json
grp = sys.argv[1] if len(sys.argv)>1 else None
sys.argv=[sys.argv[0]]+([grp] if grp else [])
from analyze import *
FOLLOW=('master.busComp','master.sumClip','plan.themeGain','master.limiter','master.drumClip','plan.sound.roles','program.')
def quiet(run):
    """run: list of consecutive step rows (a,b pairs). True if nothing a hand would hear moved from the first to the last."""
    first=run[0][9][0]; last=run[-1][9][1]
    for r in run:
        if kind(r[8]) in ('cliff','error'): return False
    for k,d in lane_num_delta(first,last).items():
        if '.knob.' in k:
            if abs(d)>=0.12: return False
        elif k.endswith('gainDb'):
            if abs(d)>=1.0: return False
        elif k.endswith(('.lp','.cutoffMul')):
            if abs(d)>=0.06: return False
        elif abs(d)>=0.04: return False
    chain={}
    for r in run:
        for k,(x,y) in (r[9][1].get('moved') or {}).items():
            if k.startswith(FOLLOW): continue
            if k not in chain: chain[k]=[x,y]
            else: chain[k][1]=y
    for k,(x,y) in chain.items():
        if x==y: continue
        if not (isinstance(x,(int,float)) and isinstance(y,(int,float))): return False
        if k=='plan.trimDb':
            if abs(y-x)>=1.0: return False
            continue
        if k.endswith('Db') or k.endswith('.db'):
            if abs(y-x)>=1.0: return False
            continue
        if abs(x)<1e-9:
            if abs(y)>0.02: return False
            continue
        if abs(y-x)/abs(x)>=0.12: return False
    return True
starts=sorted({r[0] for r in rows})
res={}
print('felt-quiet = no redraw, no lane level move of 1 dB, no send move of 0.04, no setting move of 12 % from the run\'s first step to its last')
print('bird     median longest quiet run (ring %) | starts with a quiet run >=10 % | >=20 % | >=40 % | steps inside a quiet run >=10 %')
cover={b:[0]*20 for b in BIRDS}
worst={}
for b in BIRDS:
    best_all=[]; inside=0; total=0
    for st in starts:
        rs=sorted([r for r in rows if r[2]==b and r[0]==st], key=lambda r:r[3])
        best=0; mark=[False]*len(rs); bestspan=None
        for i in range(len(rs)):
            j=i
            while j<len(rs) and quiet(rs[i:j+1]): j+=1
            if j>i:
                span=rs[j-1][7]-rs[i][6]
                if span>best: best=span; bestspan=(rs[i][6],rs[j-1][7])
                if span>=10:
                    for k in range(i,j): mark[k]=True
        best_all.append((best,st,bestspan))
        for k,m in enumerate(mark):
            total+=1
            if m: inside+=1; cover[b][k]+=1
    best_all.sort(key=lambda x:x[0])
    worst[b]=best_all[-6:]
    n=len(best_all)
    print(f'{b:7s}  {best_all[n//2][0]:4d} | {100*sum(x[0]>=10 for x in best_all)/n:4.0f}% | {100*sum(x[0]>=20 for x in best_all)/n:4.0f}% | {100*sum(x[0]>=40 for x in best_all)/n:4.0f}% | {100*inside/total:4.0f}%')
    res[b]=best_all
print('\nwhere the quiet runs sit: share of starts quiet at each step')
for b in BIRDS:
    pcts=[r[6] for r in rows if r[2]==b and r[0]==starts[0]][:20]
    print(f'{b:7s} pct  '+' '.join(f'{p:3d}' for p in pcts)+' 130')
    print('        quiet'+' '.join(f'{100*c/len(starts):3.0f}' for c in cover[b]))
print('\nthe longest quiet runs')
for b in BIRDS:
    print(b, '; '.join(f'{st} {sp[0]}-{sp[1]} %' for best,st,sp in reversed(worst[b]) if sp))
print('\nwhich lane a step redraws (share of steps whose notes change, by lane)')
LANES=['kick','clap','hats','shaker','bass','keys','pad','fx']
print('bird    '+' '.join(f'{l:>6s}' for l in LANES)+'  voices-swap  form  parts')
for b in BIRDS:
    rs=[r for r in rows if r[2]==b and 'error' not in r[8]]
    out=[]
    for l in LANES:
        both=[r for r in rs if l in r[9][0]['layers'] and l in r[9][1]['layers']]
        ch=sum(r[9][0]['layers'][l]['notes']!=r[9][1]['layers'][l]['notes'] for r in both)
        out.append(f'{100*ch/max(1,len(both)):5.0f}%')
    print(f'{b:7s} '+' '.join(out)+f"  {100*sum('voices' in r[8] for r in rs)/len(rs):5.0f}%  {100*sum('form' in r[8] for r in rs)/len(rs):5.0f}% {100*sum('parts' in r[8] for r in rs)/len(rs):5.0f}%")
