import pickle,sys,json,numpy as np
sys.path.insert(0,'.')
from pack import pack_parts
from linespec import LINES
P=pickle.load(open('./cache/P2.pkl','rb'))
for p in P:
    if 'vf' not in p: p['vf']=p['v']
FILES=[[p for p in P if p['layer']=='skin'],[p for p in P if p['layer'] in('sup','deep')],[p for p in P if p['layer']=='bone']]
if len(sys.argv)<2 or sys.argv[1]!='lines':
    for fl,name in zip(FILES[1:],['muscles.json','bones.json']): pack_parts(fl,name)  # the scanned skin only shapes the female form (build2.py) and is not shipped
REF={}
for fi,fl in enumerate(FILES):
    for pi,p in enumerate(fl): REF[p['raw']]=(fi,pi,p)
V1=json.load(open('./v1data.json'))
V1L={l['id']:l for l in V1['LINES']}
def resolve(name,chain,fl,fy,fz,dr):
    nm=name.replace('{s}',chain).replace('{o}','left' if chain=='right' else 'right')
    if nm not in REF: raise SystemExit('missing part '+nm)
    fi,pi,p=REF[nm]; v=p['v']; n=p['n']
    lat = 1 if p['side']=='L' else -1 if p['side']=='R' else (1 if chain=='left' else -1)
    mn=v.min(0); mx=v.max(0); w=mx-mn; c=(mn+mx)/2
    h=np.array([c[0]+(fl-.5)*w[0]*lat, mn[1]+fy*w[1], mn[2]+fz*w[2]])
    D={'l':[lat,0,0],'m':[-lat,0,0],'f':[0,0,1],'b':[0,0,-1],'u':[0,1,0],'d':[0,-1,0]}
    d=np.sum([D[k] for k in dr],0) if dr else np.zeros(3); d=d/(np.linalg.norm(d)+1e-9)
    ok=(n@d>0.3) if dr else np.ones(len(v),bool)
    if ok.sum()<3: ok=(n@d>-0.2)
    cand=np.where(ok)[0]; i=cand[np.argmin(((v[cand]-h)**2).sum(1))]
    return dict(fi=fi,pi=pi,vi=int(i),p=p,pos=v[i],n=n[i],nm=nm)
OUT={}
for lid,spec in LINES.items():
    chain=spec.get('chain','left'); copies=[]
    hlparts=set()
    for ci,ch in enumerate([chain,'right' if chain=='left' else 'left']):
        anchors=[resolve(a[0],ch,*a[1:5]) for a in spec['pts']]
        pts=[]; st={}
        for k,a in enumerate(anchors):
            if k>0:
                A=anchors[k-1]; Bn=a
                dist=np.linalg.norm(Bn['pos']-A['pos']); m=int(np.ceil(dist/0.022))
                od=A['n']+Bn['n']; od/= (np.linalg.norm(od)+1e-9)
                parts=[A['p'],Bn['p']] if A['p'] is not Bn['p'] else [A['p']]
                for s in np.linspace(0,1,m+1)[1:-1]:
                    q=A['pos']+(Bn['pos']-A['pos'])*s
                    best=None
                    for pp in parts:
                        ok=np.where(pp['n']@od>0.05)[0]
                        if not len(ok): continue
                        dd=((pp['v'][ok]-q)**2).sum(1); j=np.argmin(dd)
                        if best is None or dd[j]<best[0]: best=(dd[j],pp,int(ok[j]))
                    if best:
                        fi,pi,_=REF[best[1]['raw']]; r=[fi,pi,best[2]]
                        if r!=pts[-1]: pts.append(r)
            r=[a['fi'],a['pi'],a['vi']]
            if not pts or r!=pts[-1]: pts.append(r)
            if spec['pts'][k][5] is not None and ci==0: st[spec['pts'][k][5]]=len(pts)-1
            if a['fi']==1: hlparts.add(a['pi'])
        copies.append(dict(primary=ci==0,pts=pts,st=[st[i] for i in sorted(st)]))
    keys=set(V1L[lid]['muscles'])
    for pi,p in enumerate(FILES[1]):
        if p['key'] in keys: hlparts.add(pi)
    OUT[lid]=dict(copies=copies,hl=sorted(hlparts))
    print(lid,[len(c['pts']) for c in copies],'stations',len(copies[0]['st']),'hl',len(hlparts))
json.dump(OUT,open('../src/lines3d.json','w'),separators=(',',':'))
