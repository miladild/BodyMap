"""Closes the skin. The scanned skin that is left after skinclean.py has several hundred gaps (hands, soles, inner thighs, armpits, eyes, mouth),
and lies inside the muscles in many places (up to 15 mm at the shoulders and the scalp). Reads the finished packs dist/{skin,muscles,bones}.json
and makes one closed surface: the scanned skin where it lies outside, elsewhere a smooth cover over the muscles and bones, THIN metres above
them or at the skin thickness measured around a gap. Face, ears, navel, fingers and toes are sculpted on top (skinface.py, skinlimbs.py); where
the shader paints eyes, brows, lips and nails goes to ../src/render/skin-marks.json. Start from the skin.json that pack.py wrote, not from a closed one.
  python skinclose.py            (from pipeline/, writes ../dist/skin.json; needs numpy scipy scikit-image fast-simplification)
"""
import json, gzip, base64, sys, time, numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
import fast_simplification
from skinface import marks,sculpt
from skinlimbs import limbs as hands_and_feet
D='../dist/'; H=0.002; THIN=0.0022; FACES=130000
T0=time.time()
def log(*a): print(f'{time.time()-T0:6.1f} s',*a,flush=True)
def load(name):
    js=json.load(open(D+name)); raw=gzip.decompress(base64.b64decode(js['gz'])); o=0; out=[]
    def take(dt,n):
        nonlocal o
        a=np.frombuffer(raw,dt,n,o); o+=(a.nbytes+3)&~3; return a
    for m in js['meta']:
        n=m['nv']; q=np.frombuffer(raw,np.uint16,n*6,o).reshape(2,n,3); o+=(n*12+3)&~3
        un=lambda a,b:a/65535*np.maximum(np.array(b[3:])-b[:3],1e-6)+b[:3]
        v,vf=un(q[0],m['b']),un(q[1],m['bf']); take(np.uint8,n); take(np.uint8,n)
        f=take(np.uint32 if m['i32'] else np.uint16,m['nf']*3).reshape(-1,3).astype(np.int64); out.append((m,v,vf,f))
    return out
def normals(v,f):
    c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); n=np.zeros_like(v)
    for k in range(3): n+=np.stack([np.bincount(f[:,k],c[:,i],len(v)) for i in range(3)],1)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def sample(f,step,*arrays):
    """points spread evenly over the triangles, about one per step^2, with the given vertex values"""
    v=arrays[0]; a=np.linalg.norm(np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]),axis=1)/2
    rng=np.random.default_rng(1); n=np.floor(a/step**2+rng.random(len(a))).astype(int); t=np.repeat(np.arange(len(f)),n); r=np.sqrt(rng.random(len(t))); s=rng.random(len(t)); w=np.stack([1-r,r*(1-s),r*s],1)
    return [np.concatenate([x,np.einsum('ij,ijk->ik',w,x[f[t]])]) for x in arrays]
smoothstep=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))

meta,sv,svf,sf=load('skin.json')[0]
bones=load('bones.json'); body=load('muscles.json')+bones
sn=normals(sv,sf); sp,snp,sdp=sample(sf,H*0.6,sv,sn,svf-sv); snp/=np.maximum(np.linalg.norm(snp,axis=1,keepdims=True),1e-9)
bp=np.concatenate([sample(f,H*0.6,v)[0] for _,v,_,f in body]); bv=np.concatenate([v for _,v,_,_ in body]); bd=np.concatenate([vf-v for _,v,vf,_ in body])
EDGE=0.028  # free space around the body: more than the widest closing below, which would otherwise grow onto the border of the grid
lo=np.minimum(sv.min(0),bv.min(0))-EDGE; dim=np.ceil((np.maximum(sv.max(0),bv.max(0))+EDGE-lo)/H).astype(int)+1
log('loaded',len(sv),'skin vertices, grid',dim)

# ---- solid body: surfaces filled in, small gaps closed (wider ones on the head: eye sockets, nose, mouth, cheeks) ----
solid=np.zeros(dim,bool); solid[tuple(np.floor((bp-lo)/H).astype(int).T)]=True
Y=lo[1]+np.arange(dim[1])*H
def close(a,r):
    out=nd.distance_transform_edt(~a)*H<r
    return nd.distance_transform_edt(out)*H>r
wide=close(solid,0.004); head=close(solid[:,Y>1.36],0.015); at=np.argmax(Y>1.36); g=smoothstep(1.40,1.41,Y)
wide[:,at:][:,g[at:]>0.5]|=head[:,g[at:]>0.5]; solid|=wide
for y in range(dim[1]): solid[:,y]=nd.binary_fill_holes(solid[:,y])
for z in range(dim[2]): solid[:,:,z]=nd.binary_fill_holes(solid[:,:,z])
dist=(nd.distance_transform_edt(~solid)-nd.distance_transform_edt(solid)).astype(np.float32)*H
# the cover: grooves between muscles filled (not between fingers and toes), then evened out like the fat below the skin does
X=np.abs(lo[0]+np.arange(dim[0])*H); limbs=np.maximum(smoothstep(0.17,0.20,X)[:,None]*(1-smoothstep(0.92,0.98,Y))[None],(1-smoothstep(0.03,0.06,Y))[None])[:,:,None]
even=lambda a,r,s:nd.gaussian_filter((lambda c:(nd.distance_transform_edt(~c)-nd.distance_transform_edt(c)).astype(np.float32)*H)(close(a,r)),s)
trunk=((1-smoothstep(0.13,0.16,X))[:,None]*(smoothstep(0.92,0.97,Y)*(1-smoothstep(1.34,1.39,Y)))[None])[:,:,None]  # wider hollows filled: around the shoulder blades, above the hip bones; not between the thighs
cover=((even(solid,0.012,3.0)*(1-trunk)+even(solid,0.022,3.5)*trunk)*(1-limbs)+even(solid,0.0015,0.8)*limbs).astype(np.float32)
hand=smoothstep(0.19,0.22,X)[:,None]*(1-smoothstep(0.74,0.80,Y))[None]; cover-=0.0012*hand[:,:,None].astype(np.float32)  # more padding on the hand
log('solid',int(solid.sum()))

# ---- thickness of the skin, from the scanned parts ----
at=lambda a,p:nd.map_coordinates(a,((p-lo)/H-0.5).T,order=1,mode='nearest')
allp,alld=sp,sdp; some=sp[::7]; thick=np.clip(at(cover,some),THIN,0.0080); tree=cKDTree(some)
band=np.argwhere(np.abs(dist)<0.016).astype(np.int32); x=lo+(band+0.5)*H
log('band',len(band),'thickness mm',np.round(np.percentile(thick*1000,[10,50,90]),1))
coarse=(np.ceil(np.array(dim)*H/0.008).astype(int)+2); cg=np.stack(np.meshgrid(*[np.arange(n) for n in coarse],indexing='ij'),-1).reshape(-1,3)*0.008+lo
dd,ii=tree.query(cg,k=48,workers=-1); w=1/(dd+0.006)**2; tg=((thick[ii]*w).sum(1)/w.sum(1)).reshape(coarse); tg=nd.gaussian_filter(tg,1.5)
c=at(cover,x); over=c-nd.map_coordinates(tg,((x-lo)/0.008).T,order=1,mode='nearest')

# ---- the scanned skin wins where there is any; single scraps of it, folds, and the groin (smoothed earlier, rough) do not count ----
grad=np.stack([at(cover,sp+e)-at(cover,sp-e) for e in np.eye(3)*H*2],1); grad/=np.maximum(np.linalg.norm(grad,axis=1,keepdims=True),1e-9)
good=((grad*snp).sum(1)>0.6)&(at(cover,sp)>THIN)&~((np.abs(sp[:,0])<0.13)&(np.abs(sp[:,1]-0.85)<0.09)&(sp[:,2]>0.06)); j=np.flatnonzero(good)
sp,snp=sp[j],snp[j]; around=cKDTree(sp).query_ball_point(sp,0.012,workers=-1,return_length=True); full=np.pi*0.012**2/(H*0.6)**2; j=around>0.75*full; sp,snp=sp[j],snp[j]
log('scan used',round(float(good.mean()),3),round(float(j.mean()),3))
d,i=cKDTree(sp).query(x,workers=-1,distance_upper_bound=0.02); ok=np.isfinite(d); i[~ok]=0
u=x-sp[i]; along=(u*snp[i]).sum(1); side=np.sqrt(np.maximum(d**2-along**2,0)); side[~ok]=1
w=(1-smoothstep(0.002,0.011,side))*(1-smoothstep(0.008,0.013,np.abs(along)))
phi=np.where(dist>0,0.016,-0.016).astype(np.float32); a=w*along+(1-w)*over; b=np.minimum(c,at(dist,x)+0.001)-THIN; k=0.004; h=np.clip(0.5+0.5*(b-a)/k,0,1)
phi[tuple(band.T)]=np.clip(b*(1-h)+a*h-k*h*(1-h),-0.016,0.016)  # smooth union of the scan and the cover
phi=nd.gaussian_filter(phi,1.6)*(1-limbs)+nd.gaussian_filter(phi,0.8)*limbs

# ---- head, hands and feet, on a grid twice as fine: the parts that a cover alone cannot give (skinface.py, skinlimbs.py) ----
h=H/2; o=lo+0.5*H
j=int((1.36-o[1])/H); c=phi[:,j:]; out=nd.distance_transform_edt(c>0)*H; back=nd.distance_transform_edt(out<0.014)*H  # the hollows below the jaw and behind it, as the fat there fills them
c=np.minimum(c,nd.gaussian_filter(np.where(back>0.014,0.014-back,np.where(out<0.014,0.014-back,0.016)),2.0)); g=smoothstep(1.395,1.425,Y[j:]+0.5*H)[None,:,None]; phi[:,j:]=c*g+phi[:,j:]*(1-g)
digits,limbs3=hands_and_feet(H,bp,bones); log('hands and feet')
fine=(np.array(phi.shape)*2-1); X,Yf,Z=[o[k]+np.arange(fine[k])*h for k in range(3)]; V,F,count=[],[],0
for a in range(0,fine[1]-1,64): # slabs that share their first and last layer
    b=min(a+64,fine[1]-1); lo2,hi2=max(0,a//2-3),min(phi.shape[1],b//2+5); c=nd.zoom(phi[:,lo2:hi2],[(n*2-1)/n for n in phi[:,lo2:hi2].shape],order=2,mode='nearest')[:,a-lo2*2:b+1-lo2*2]; y=Yf[a:b+1]
    c=sculpt(c,X,y,Z)
    for side,corner,f3,w3 in limbs3:
        k=np.round((corner-o)/h).astype(int); m=f3.shape; i0=np.arange(m[0])+k[0]
        if side<0: i0=np.round((-corner[0]-np.arange(m[0])*h-o[0])/h).astype(int)
        q=np.arange(m[1])+k[1]; use=(q>=a)&(q<=b); kz=np.arange(m[2])+k[2]; ok=[(i0>=0)&(i0<fine[0]),use,(kz>=0)&(kz<fine[2])]
        if use.any(): at3=np.ix_(i0[ok[0]],q[use]-a,kz[ok[2]]); sub=np.ix_(*ok); c[at3]=c[at3]*(1-w3[sub])+f3[sub]*w3[sub]
    if c.min()>=0 or c.max()<=0: continue
    v,f,_,_=marching_cubes(c.astype(np.float32),0,spacing=(h,)*3); V.append(v+[o[0],y[0],o[2]]); F.append(f+count); count+=len(v)
v=np.concatenate(V); f=np.concatenate(F).astype(np.int64); _,i,back=np.unique(np.round(v*1e6).astype(np.int64),axis=0,return_index=True,return_inverse=True); v=v[i]; f=back.reshape(-1)[f]; f=f[(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2])]
if np.einsum('ij,ij->',v[f[:,0]],np.cross(v[f[:,1]],v[f[:,2]]))<0: f=f[:,::-1]
lab=np.arange(len(v))  # largest piece only
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
_,lab=connected_components(coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),(len(v),len(v)))); big=np.bincount(lab).argmax(); keep=lab==big; new=np.cumsum(keep)-1; f=new[f[keep[f[:,0]]]]; v=v[keep]
log('surface',len(v),len(f))

# ---- even out the grid, then back onto the scan ----
def adjacency(n,f):
    a=coo_matrix((np.ones(len(f)*6),(np.r_[f[:,0],f[:,1],f[:,1],f[:,2],f[:,2],f[:,0]],np.r_[f[:,1],f[:,0],f[:,2],f[:,1],f[:,0],f[:,2]])),(n,n)).tocsr(); a.data[:]=1
    return a,1/np.maximum(np.asarray(a.sum(1)),1)
A,inv=adjacency(len(v),f); step=lambda y,k:y+k*((A@y)*inv-y)
x=np.abs(v[:,0]); made=np.maximum(smoothstep(1.40,1.43,v[:,1]),np.maximum(smoothstep(.195,.205,x)*(1-smoothstep(.80,.84,v[:,1])),1-smoothstep(.07,.10,v[:,1])))[:,None]  # sculpted, not scanned
for _ in range(30): v=v+(step(step(v,0.55),-0.57)-v)*(1-0.92*made)
scan=cKDTree(sp); n=normals(v,f)
d,i=scan.query(v,k=12,workers=-1); g=1/(d+0.0015)**2; g/=g.sum(1,keepdims=True); near=(sp[i]*g[...,None]).sum(1); agree=((snp[i]*g[...,None]).sum(1)*n).sum(1)
u=near-v; along=(u*n).sum(1); side=np.linalg.norm(u-along[:,None]*n,axis=1); w=(1-smoothstep(0.0015,0.006,side))*smoothstep(0.5,0.8,agree)*(1-smoothstep(0.003,0.006,np.abs(along)))*smoothstep(THIN,THIN+0.0015,at(cover,near)); w=step(w[:,None],0.8)*(1-made); v=v+n*(along[:,None]*w)
for _ in range(6): v=v+(step(step(v,0.5),-0.52)-v)*(1-0.95*made)
log('share of the skin that is scanned',round(float((w>0.5).mean()),3))

# ---- thin out, then the female shape: the shift of the nearest skin, or of the muscles and bones below where the gap is wide ----
ys=np.linspace(-0.05,1.75,3601); grow=1+0.9*smoothstep(1.42,1.47,ys)+0.5*(1-smoothstep(.05,.11,ys))+0.2*smoothstep(.64,.68,ys)*(1-smoothstep(.80,.85,ys)); yt=np.concatenate([[0],np.cumsum((grow[1:]+grow[:-1])/2*np.diff(ys))])
g=np.interp(v[:,1],ys,grow); v=np.stack([v[:,0]*g,np.interp(v[:,1],ys,yt),v[:,2]*g],1)   # head, hands and feet enlarged while thinning, so that they keep more triangles
v,f=fast_simplification.simplify(v.astype(np.float32),f.astype(np.int32),target_count=FACES,agg=3); v=v.astype(float); f=f.astype(np.int64)
y=np.interp(v[:,1],yt,ys); g=np.interp(y,ys,grow); v=np.stack([v[:,0]/g,y,v[:,2]/g],1)
def shift(tree,val,k):
    d,i=tree.query(v,k=k,workers=-1); g=1/(d+0.003)**2; return d[:,0],(val[i]*g[...,None]).sum(1)/g.sum(1,keepdims=True)
ds,a=shift(cKDTree(allp),alld,24); _,b=shift(cKDTree(bv),bd,24); g=smoothstep(0.006,0.020,ds)[:,None]; s=a*(1-g)+b*g
A,inv=adjacency(len(v),f)
for _ in range(10): s=step(s,0.5*np.minimum(1,0.15+g))
vf=v+s; edges=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1); _,c=np.unique(edges,axis=0,return_counts=True)
log('muscle and bone points outside the skin',round(float((at(phi,bp[::9])>0).mean()),4)); log('thinned',len(v),len(f),'open edges',int((c==1).sum()),'worst',int(c.max()),'bounds',v.min(0).round(3),v.max(0).round(3))
sys.path.insert(0,'.'); import pack
pack.OUT=D; pack.pack_parts([dict(name=meta['n'],key=meta['k'],side=meta['s'],layer=meta['l'],kind=meta['d'],v=v,vf=vf,f=f,t=np.zeros(len(v)),axis=meta['ax'])],'skin.json')
# where the nails, eyes, brows and lips are, for the skin shader (mirrored on the other side)
r5=lambda a:[round(float(x),5) for x in a]
json.dump(dict(nails=[dict(name=g['name'],at=r5(g['at']),along=r5(g['a']),up=r5(g['n']),half=r5([g['long'],g['wide']])) for g in digits],**marks()),open('../src/render/skin-marks.json','w'),indent=1)
