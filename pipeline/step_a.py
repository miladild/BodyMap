# load + clean + decimate each part, convert to meters Y-up (+Z front), save npz cache
import json, numpy as np, trimesh, fast_simplification as fs, sys, os, time
D='raw/BodyParts3D/assets/BodyParts3D_data/stl/'
parts=json.load(open('./parts.json'))
DROP=['platysma','external anal sphincter']
info=[]
t0=time.time()
for fid,name,cat in parts:
    if any(d in name for d in DROP): continue
    m=trimesh.load(D+fid+'.stl',process=False)
    v=m.vertices.astype(np.float64); f=m.faces
    # weld
    m=trimesh.Trimesh(v,f,process=True,validate=False)
    m.remove_unreferenced_vertices()
    v=m.vertices; f=m.faces
    # to meters, Y up, front +Z
    V=np.stack([v[:,0], v[:,2], -v[:,1]],1)/1000.0
    info.append(dict(id=fid,name=name,cat=cat,area=float(m.area),nf=int(len(f))))
    np.savez_compressed(f'./cache/{fid}.npz',v=V.astype(np.float32),f=f.astype(np.int32))
json.dump(info,open('./cache/info.json','w'))
print('done',len(info),time.time()-t0)
