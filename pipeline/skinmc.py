import numpy as np, trimesh, time, fast_simplification as fs
from scipy import ndimage
from skimage import measure
def mc_skin(v,f,pitch=0.0022,target=130000):
    t0=time.time()
    m=trimesh.Trimesh(v,f,process=False)
    pts=np.concatenate([m.sample(3000000),v])
    lo=v.min(0)-pitch*4; shape=np.ceil((v.max(0)+pitch*4-lo)/pitch).astype(int)+1
    ii=np.floor((pts-lo)/pitch).astype(int)
    mat=np.zeros(shape,bool); mat[ii[:,0],ii[:,1],ii[:,2]]=True
    cl=ndimage.binary_closing(mat,iterations=2)
    filled=np.zeros_like(cl)
    for y in range(cl.shape[1]): filled[:,y,:]=ndimage.binary_fill_holes(cl[:,y,:])
    filled=ndimage.binary_opening(filled,iterations=1)
    lab,n=ndimage.label(filled); sizes=ndimage.sum(filled,lab,range(1,n+1)); filled=lab==(np.argmax(sizes)+1)
    vol=ndimage.gaussian_filter(filled.astype(np.float32),1.0)
    vv,ff,_,_=measure.marching_cubes(vol,0.5,spacing=(pitch,pitch,pitch))
    vv=vv+lo; ff=ff[:,::-1]
    mm=trimesh.Trimesh(vv,ff,process=True)
    trimesh.smoothing.filter_taubin(mm,lamb=0.5,nu=-0.53,iterations=12)
    red=1-target/len(mm.faces)
    v2,f2=fs.simplify(np.asarray(mm.vertices,np.float32),np.asarray(mm.faces,np.int32),target_reduction=red,agg=7)
    out=trimesh.Trimesh(v2,f2,process=True)
    if out.volume<0: out.invert()
    print('mc skin',len(out.faces),'faces, volume',round(out.volume,4),'m3,',round(time.time()-t0,1),'s')
    return np.asarray(out.vertices,np.float64),np.asarray(out.faces)
