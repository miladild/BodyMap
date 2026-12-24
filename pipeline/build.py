import json, numpy as np, re, sys, trimesh
sys.path.insert(0,'.')
from groups import group, SUPERFICIAL
from pack import pack_parts, side_of, pretty
C='./cache/'
I=json.load(open(C+'info.json'))
P=[]
for p in I:
    d=np.load(C+p['id']+'_d.npz'); v=d['v'].astype(np.float64); f=d['f']
    base=re.sub(r'\b(right|left)\b ?','',p['name']).strip()
    if p['cat']=='skin': key='skin'; layer='skin'
    elif p['cat']=='bone': key='bone'; layer='bone'
    else:
        key=group(base); layer='sup' if key in SUPERFICIAL else 'deep'
    kind={'muscle':0,'tendon':1,'bone':2,'skin':3}[p['cat']]
    if key in ('lineaAlba','inguinal','galea','flexRetinaculum','interosseous','interosseousArm','longPlantar','achilles','itb'): kind=1
    P.append(dict(id=p['id'],raw=p['name'],name=pretty(base),key=key,side=side_of(p['name']),layer=layer,kind=kind,v=v,f=f))
# ground at y=0, center x
allv=np.concatenate([p['v'] for p in P]); y0=allv[:,1].min(); xc=(allv[:,0].min()+allv[:,0].max())/2
for p in P: p['v']=p['v']-np.array([xc,y0,0])
def pca(p):
    v=p['v']; c=v.mean(0); u,s,vt=np.linalg.svd(v-c,full_matrices=False); a=vt[0]
    if a[1]<0: a=-a
    t=(v-c)@a; t=(t-t.min())/max(t.max()-t.min(),1e-9)
    p['axis']=a; p['t']=t; p['c']=c
for p in P: pca(p)
np.save(C+'built_placeholder.npy',np.zeros(1))
import pickle; pickle.dump(P,open(C+'P.pkl','wb'))
