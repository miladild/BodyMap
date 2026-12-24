import json, numpy as np, trimesh, fast_simplification as fs, time
C='./cache/'
I=json.load(open(C+'info.json'))
BUD={'muscle':560000,'tendon':30000,'bone':190000}
area={k:sum(p['area'] for p in I if p['cat']==k) for k in BUD}
t0=time.time(); out={}
for p in I:
    d=np.load(C+p['id']+'.npz'); v,f=d['v'],d['f']
    if p['cat']=='skin':
        m=trimesh.Trimesh(v,f,process=False); cc=m.split(only_watertight=False)
        m=max(cc,key=lambda c:len(c.faces)); v,f=m.vertices.astype(np.float32),m.faces
        target=150000
    else:
        target=int(BUD[p['cat']]*p['area']/area[p['cat']])
        target=max(target,{'muscle':260,'tendon':200,'bone':160}[p['cat']])
        target=min(target,{'muscle':9000,'tendon':5000,'bone':7000}[p['cat']])
    if len(f)>target:
        red=1-target/len(f)
        v2,f2=fs.simplify(v.astype(np.float32),f.astype(np.int32),target_reduction=red,agg=7)
    else: v2,f2=v,f
    m=trimesh.Trimesh(v2,f2,process=True)
    m.remove_unreferenced_vertices()
    p['nf2']=len(m.faces)
    np.savez(C+p['id']+'_d.npz',v=m.vertices.astype(np.float32),f=m.faces.astype(np.int32))
json.dump(I,open(C+'info.json','w'))
print('tot',sum(p['nf2'] for p in I), {k:sum(p['nf2'] for p in I if p['cat']==k) for k in ['skin','muscle','tendon','bone']}, time.time()-t0)
