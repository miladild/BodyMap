import numpy as np, trimesh, time, pymeshlab, fast_simplification as fs
from skinvis import visible_skin
def poisson_skin(v,f,depth=10,target=120000):
    t0=time.time()
    vv,ff=visible_skin(v,f,nviews=96)
    m=trimesh.Trimesh(vv,ff,process=False)
    pts,fid=trimesh.sample.sample_surface_even(m,700000,seed=2)
    nrm=m.face_normals[fid]
    ms=pymeshlab.MeshSet(); ms.add_mesh(pymeshlab.Mesh(vertex_matrix=pts,v_normals_matrix=nrm))
    ms.generate_surface_reconstruction_screened_poisson(depth=depth,preclean=True,samplespernode=2.0,pointweight=6.0)
    out=ms.current_mesh(); V=out.vertex_matrix(); F=out.face_matrix()
    mm=trimesh.Trimesh(V,F,process=True)
    # remove Poisson bulges far from data
    from scipy.spatial import cKDTree
    d,_=cKDTree(pts).query(mm.vertices); 
    cc=mm.split(only_watertight=False); mm=max(cc,key=lambda c:len(c.faces))
    red=1-target/len(mm.faces)
    v2,f2=fs.simplify(np.asarray(mm.vertices,np.float32),np.asarray(mm.faces,np.int32),target_reduction=max(0,red),agg=7)
    o=trimesh.Trimesh(v2,f2,process=True)
    if o.volume<0: o.invert()
    print('poisson skin',len(o.faces),'vol',round(o.volume,4),'watertight',o.is_watertight,round(time.time()-t0,1),'s')
    return np.asarray(o.vertices,np.float64),np.asarray(o.faces)
