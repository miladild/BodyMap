import numpy as np, trimesh, time
from scipy import ndimage
def clean_skin(v,f,pitch=0.003,keep=0.0075):
    t0=time.time()
    m=trimesh.Trimesh(v,f,process=False)
    pts=np.concatenate([m.sample(1600000),v])
    lo=v.min(0)-pitch*3; shape=np.ceil((v.max(0)+pitch*3-lo)/pitch).astype(int)+1
    ii=np.floor((pts-lo)/pitch).astype(int)
    mat=np.zeros(shape,bool); mat[ii[:,0],ii[:,1],ii[:,2]]=True
    cl=ndimage.binary_closing(mat,iterations=2)
    filled=np.zeros_like(cl)
    for y in range(cl.shape[1]): filled[:,y,:]=ndimage.binary_fill_holes(cl[:,y,:])
    filled=ndimage.binary_opening(filled,iterations=1)|mat
    print('filled voxels',filled.sum(),'shell',mat.sum())
    # distance (in voxels) from each inside voxel to the outside
    pad=np.pad(filled,1)
    edt=ndimage.distance_transform_edt(pad)[1:-1,1:-1,1:-1]*pitch
    c=m.triangles_center
    idx=np.floor((c-lo)/pitch).astype(int)
    idx=np.clip(idx,0,np.array(mat.shape)-1)
    d=edt[idx[:,0],idx[:,1],idx[:,2]]
    good=d<keep
    m2=trimesh.Trimesh(v,f[good],process=True)
    cc=m2.split(only_watertight=False)
    big=max(len(x.faces) for x in cc)
    m3=trimesh.util.concatenate([x for x in cc if len(x.faces)>0.002*big])
    print('skin clean: faces',len(f),'->',len(m3.faces),'comps',len(cc),round(time.time()-t0,1),'s')
    return np.asarray(m3.vertices),np.asarray(m3.faces)
