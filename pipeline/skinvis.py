import numpy as np, trimesh, time
def visible_skin(v,f,nviews=120,px=0.002,tol=0.003,npts=2500000):
    t0=time.time()
    m=trimesh.Trimesh(v,f,process=False)
    pts,fid=trimesh.sample.sample_surface(m,npts,seed=3)
    pts=np.concatenate([pts,m.triangles_center]); fid=np.concatenate([fid,np.arange(len(f))])
    hits=np.zeros(len(f),np.int32)
    i=np.arange(nviews)+0.5; phi=np.arccos(1-2*i/nviews); th=np.pi*(1+5**0.5)*i
    dirs=np.stack([np.cos(th)*np.sin(phi),np.cos(phi),np.sin(th)*np.sin(phi)],1)
    c=pts.mean(0)
    for d in dirs:
        a=np.cross(d,[0,1,0] if abs(d[1])<0.9 else [1,0,0]); a/=np.linalg.norm(a); b=np.cross(d,a)
        q=pts-c; u=q@a; w=q@b; z=q@d   # z larger = closer to viewer at +d
        iu=np.floor((u-u.min())/px).astype(np.int64); iw=np.floor((w-w.min())/px).astype(np.int64)
        key=iu*(iw.max()+1)+iw
        zmax=np.full(key.max()+1,-1e9); np.maximum.at(zmax,key,z)
        vis=z>=zmax[key]-tol
        np.add.at(hits,fid[vis],1)
    keep=hits>=2
    m2=trimesh.Trimesh(v,f[keep],process=True)
    cc=m2.split(only_watertight=False); big=max(len(x.faces) for x in cc)
    m3=trimesh.util.concatenate([x for x in cc if len(x.faces)>0.01*big])
    print('visible skin faces',len(f),'->',len(m3.faces),'comps',len(cc),round(time.time()-t0,1),'s')
    return np.asarray(m3.vertices),np.asarray(m3.faces)
