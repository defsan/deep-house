"""A pull of 10 or 20 points from where a track sits: nothing felt, a glide, or a redraw (round review-birds)."""
import sys, json, glob, os, io, contextlib, importlib.util, collections
T=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,T); sys.argv=['x','featured']
buf=io.StringIO()
with contextlib.redirect_stdout(buf):
    spec=importlib.util.spec_from_file_location('felt',os.path.join(T,'felt.py')); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
H={'ember':0.394,'tide':0.558,'zephyr':0.377,'root':0.717,'gleam':0.359,'veil':0.473,'spark':0.275,'loom':0.578}
def pct(b,v):
    h=H[b]; return 100.0 if v==h else (v/h*100 if v<h else 100+(v-h)/(1-h)*30)
S={json.load(open(f))['name']:json.load(open(f)) for f in sorted(glob.glob(os.path.join(os.environ.get('TRAVEL','lab/travel'),'*.json')))}
print('a pull from where each featured track sits, by the nearest steps of the walk: share of the 34 tracks')
for size in (10,20):
    print(f'\n{size} points            down: nothing / glide / a lane or two redrawn / another voice, form or 3+ lanes      up: the same')
    for b in m.BIRDS:
        res={'down':collections.Counter(),'up':collections.Counter()}
        for st in m.starts:
            p0=pct(b,S[st]['spell'][b])
            rs=sorted([r for r in m.rows if r[2]==b and r[0]==st], key=lambda r:r[3])
            for way,(lo,hi) in (('down',(p0-size,p0)),('up',(p0,p0+size))):
                if lo<-0.5 or hi>130.5: continue
                run=[r for r in rs if r[7]>lo+1e-6 and r[6]<hi-1e-6]
                # keep the steps mostly inside the pull
                run=[r for r in run if min(r[7],hi)-max(r[6],lo) >= 0.5*(r[7]-r[6])] or run[:1]
                if not run: continue
                if any(m.kind(r[8]) in ('cliff','error') for r in run):
                    a, z = run[0][9][0], run[-1][9][1]
                    lanes = [l for l in ('kick','clap','hats','shaker','bass','keys','pad') if l in a['layers'] and l in z['layers']]
                    swapped = [l for l in ('bass','keys','pad') if l in a['layers'] and l in z['layers'] and a['layers'][l]['voices'] != z['layers'][l]['voices']]
                    renoted = [l for l in lanes if a['layers'][l]['notes'] != z['layers'][l]['notes']]
                    big = bool(swapped) or len(renoted) >= 3 or a['form'] != z['form'] or set(a['layers']) != set(z['layers'])
                    res[way]['redraw' if big else 'small']+=1
                elif m.quiet(run): res[way]['nothing']+=1
                else: res[way]['glide']+=1
        def f(c):
            n=sum(c.values()) or 1
            return f"{100*c['nothing']/n:4.0f}% {100*c['glide']/n:4.0f}% {100*c['small']/n:4.0f}% {100*c['redraw']/n:4.0f}%  (n={sum(c.values())})"
        print(f'{b:8s}          {f(res["down"])}          {f(res["up"])}')
