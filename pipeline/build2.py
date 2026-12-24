import pickle, json, numpy as np, trimesh, sys
from scipy.spatial import cKDTree
from scipy.interpolate import PchipInterpolator
sys.path.insert(0,'.')
C='./cache/'
P=pickle.load(open(C+'P.pkl','rb'))
B={p['raw']:p for p in P}
def vn(v,f):
    return trimesh.Trimesh(v,f,process=False).vertex_normals
for p in P: p['n']=vn(p['v'],p['f'])

# ---------------- procedural fascia / ligaments ----------------
def slab(grid, thick, nrmdir=None):
    """grid: (U,V,3) surface points; build closed slab of given thickness offset along -n (inside)."""
    U,V,_=grid.shape
    # normals of grid
    du=np.gradient(grid,axis=0); dv=np.gradient(grid,axis=1); n=np.cross(du,dv); n/=np.linalg.norm(n,axis=2,keepdims=True)+1e-12
    if nrmdir is not None:
        s=np.sign((n*nrmdir).sum(2,keepdims=True).mean()); n*=s if s!=0 else 1
    top=grid; bot=grid-n*thick
    verts=np.concatenate([top.reshape(-1,3),bot.reshape(-1,3)]); off=U*V
    F=[]
    idx=lambda u,v:u*V+v
    for u in range(U-1):
        for v in range(V-1):
            a,b,c,d=idx(u,v),idx(u+1,v),idx(u+1,v+1),idx(u,v+1)
            F+= [[a,b,c],[a,c,d],[off+a,off+c,off+b],[off+a,off+d,off+c]]
    # sides
    rim=[(u,0) for u in range(U)]+[(U-1,v) for v in range(1,V)]+[(u,V-1) for u in range(U-2,-1,-1)]+[(0,v) for v in range(V-2,0,-1)]
    for i in range(len(rim)):
        a=idx(*rim[i]); b=idx(*rim[(i+1)%len(rim)])
        F+=[[a,off+a,off+b],[a,off+b,b]]
    m=trimesh.Trimesh(verts,np.array(F),process=True)
    trimesh.repair.fix_normals(m)
    return m
def surface_min_z(points_src, gx, gy, r=0.012, pick='min'):
    """for each (x,y) grid point find min z (back-most) among src points within r in xy"""
    t=cKDTree(points_src[:,:2]); out=np.zeros(gx.shape)
    for i in np.ndindex(gx.shape):
        ids=t.query_ball_point([gx[i],gy[i]],r)
        if not ids: ids=[t.query([gx[i],gy[i]])[1]]
        z=points_src[ids,2]; out[i]=z.min() if pick=='min' else z.max()
    return out
NEW=[]
def add(name,key,side,layer,m,tparam):
    v=np.asarray(m.vertices,dtype=np.float64); f=np.asarray(m.faces)
    NEW.append(dict(id='P_'+name,raw=name,name=key_name[key],key=key,side=side,layer=layer,kind=1,v=v,f=f,t=tparam(v),axis=np.array([0,1.0,0])))
key_name={'tlf':'Thoracolumbar fascia','plantarFascia':'Plantar fascia','sacrotuberous':'Sacrotuberous ligament','patellarTendon':'Patellar tendon'}
# TLF diamond over lower back
srcs=np.concatenate([B[n]['v'] for n in B if any(k in n for k in ['longissimus thoracis','iliocostalis lumborum','multifidus','latissimus dorsi','sacrum','gluteus maximus','lumbar vertebra','thoracic vertebra'])])
srcs=srcs[srcs[:,2]<0.07]
ys=np.linspace(0.86,1.17,26); us=np.linspace(-1,1,21)
def hw(y):  # half width of diamond
    return np.interp(y,[0.86,0.93,1.0,1.08,1.17],[0.035,0.075,0.10,0.07,0.03])
gx=np.outer(np.ones_like(ys),us)*hw(ys)[:,None]; gy=np.outer(ys,np.ones_like(us))
gz=surface_min_z(srcs,gx,gy,0.014,'min')-0.0025
from scipy.ndimage import gaussian_filter
gz=gaussian_filter(gz,1.2)
grid=np.stack([gx,gy,gz],2)
add('thoracolumbar fascia','tlf','C','sup',slab(grid,0.0018,np.array([0,0,-1.0])),lambda v:(v[:,1]-0.86)/0.31)
for side,sg in (('right',-1),('left',1)):
    S='R' if side=='right' else 'L'
    # plantar fascia: from heel (calcaneus tuber) to metatarsal heads, under the foot
    fdb=B[f'{side} flexor digitorum brevis']['v']; cal=B[f'{side} calcaneus']['v']
    foot=np.concatenate([fdb,cal,B[f'{side} abductor hallucis']['v'],B[f'abductor digiti minimi of {side} foot']['v']]+[B[f'{side} {o} metatarsal bone']['v'] for o in ['first','second','third','fourth','fifth']])
    zs=np.linspace(cal[:,2].min()+0.012, fdb[:,2].max()-0.004, 24); vs=np.linspace(-1,1,9)
    xc=np.interp(zs,[zs[0],zs[-1]],[cal[:,0].mean(), sg*0.098]); w=np.interp(zs,[zs[0],zs[0]+0.05,zs[-1]],[0.012,0.018,0.036])
    gx=xc[:,None]+np.outer(w,vs); gz=np.outer(zs,np.ones_like(vs))
    # lowest y under each point
    t=cKDTree(foot[:,[0,2]]); gy=np.zeros(gx.shape)
    for i in np.ndindex(gx.shape):
        ids=t.query_ball_point([gx[i],gz[i]],0.01) or [t.query([gx[i],gz[i]])[1]]
        gy[i]=foot[ids,1].min()-0.0015
    gy=gaussian_filter(gy,1.0)
    grid=np.stack([gx,gy,gz],2)
    add(f'{side} plantar fascia','plantarFascia',S,'sup',slab(grid,0.0022,np.array([0,-1.0,0])),lambda v,z0=zs[0],z1=zs[-1]:1-(v[:,2]-z0)/(z1-z0))
    # sacrotuberous ligament: ischial tuberosity -> lateral sacrum/coccyx
    hb=B[f'{side} hip bone']['v']; sac=B['sacrum']['v']
    cand=hb[(hb[:,1]<hb[:,1].min()+0.03)]; isch=cand[np.argmin(cand[:,2]+cand[:,1]*0.5)]  # low & posterior
    isch=hb[np.argmin(hb[:,1]*1.0+hb[:,2]*0.6)]
    sl=sac[(sac[:,1]<0.86)]; sacp=sl[np.argmax(sg*sl[:,0]-sl[:,2]*0.5)]
    a=isch+np.array([0,0.004,-0.006]); b=sacp+np.array([0,0,-0.006])
    L=np.linspace(0,1,14); ax=b-a; ax/=np.linalg.norm(ax)
    side_v=np.cross(ax,[0,0,1.0]); side_v/=np.linalg.norm(side_v); up=np.cross(side_v,ax)
    rings=[]
    for s in L:
        c=a+(b-a)*s - np.array([0,0,0.006])*np.sin(np.pi*s)
        wd=0.006+0.010*np.sin(np.pi*min(1,s*1.1))**0.6 ; th=0.0035
        ang=np.linspace(0,2*np.pi,12,endpoint=False)
        rings.append([c+side_v*np.cos(q)*wd+up*np.sin(q)*th for q in ang])
    R=np.array(rings); m=trimesh.creation.cylinder(1,1)  # placeholder
    verts=R.reshape(-1,3); F=[]; nr=12
    for i in range(len(L)-1):
        for j in range(nr):
            a0=i*nr+j; a1=i*nr+(j+1)%nr; b0=a0+nr; b1=a1+nr; F+=[[a0,b0,b1],[a0,b1,a1]]
    c0=len(verts); c1=c0+1; verts=np.vstack([verts,R[0].mean(0),R[-1].mean(0)])
    for j in range(nr): F+=[[c0,(j+1)%nr,j],[c1,(len(L)-1)*nr+j,(len(L)-1)*nr+(j+1)%nr]]
    m=trimesh.Trimesh(verts,np.array(F),process=True); trimesh.repair.fix_normals(m)
    add(f'{side} sacrotuberous ligament','sacrotuberous',S,'deep',m,lambda v,a=a,b=b:((v-a)@(b-a))/np.dot(b-a,b-a))
    # patellar tendon: lower pole of patella -> tibial tuberosity
    pat=B[f'{side} patella']['v']; tib=B[f'{side} tibia']['v']
    pa=pat[np.argmin(pat[:,1]-pat[:,2]*0.3)]
    tt=tib[(tib[:,1]>0.34)&(tib[:,1]<0.37)]; tb=tt[np.argmax(tt[:,2])]
    ys=np.linspace(tb[1]-0.004,pa[1]+0.012,12); vs=np.linspace(-1,1,7)
    xc=np.interp(ys,[ys[0],ys[-1]],[tb[0],pa[0]]); w=np.interp(ys,[ys[0],ys[-1]],[0.012,0.016])
    src=np.concatenate([tib,pat,B[f'{side} femur']['v']]); t=cKDTree(src[:,:2])
    gx=xc[:,None]+np.outer(w,vs); gy=np.outer(ys,np.ones_like(vs)); gz=np.zeros(gx.shape)
    for i in np.ndindex(gx.shape):
        ids=t.query_ball_point([gx[i],gy[i]],0.008) or [t.query([gx[i],gy[i]])[1]]
        gz[i]=src[ids,2].max()+0.0035
    gz=gaussian_filter(gz,0.8); grid=np.stack([gx,gy,gz],2)
    add(f'{side} patellar ligament','patellarTendon',S,'sup',slab(grid,0.004,np.array([0,0,1.0])),lambda v,y0=ys[0],y1=ys[-1]:(v[:,1]-y0)/(y1-y0))
for q in NEW: q['n']=vn(q['v'],q['f'])
P+=NEW; B={p['raw']:p for p in P}
print('procedural',[(q['raw'],len(q['f'])) for q in NEW])

# ---------------- skin cleanup: smooth genital region ----------------
import fast_simplification as fsimp
d=np.load(C+'skin_vis_full.npz'); sv0,sf0=d['v'],d['f']
_v,_f=fsimp.simplify(sv0.astype(np.float32),sf0.astype(np.int32),target_reduction=1-140000/len(sf0),agg=6)
_m=trimesh.Trimesh(_v,_f,process=True); trimesh.repair.fill_holes(_m); _cc=_m.split(only_watertight=False); _m=max(_cc,key=lambda c:len(c.faces))
trimesh.repair.fix_winding(_m)
# remove folded / sliver faces: face normal disagreeing with its vertices' normals, or extreme aspect ratio
for _it in range(2):
    _fn=_m.face_normals; _vn=_m.vertex_normals[_m.faces].mean(1); _vn/=np.linalg.norm(_vn,axis=1,keepdims=True)+1e-12
    _e=np.linalg.norm(_m.vertices[_m.faces[:,[1,2,0]]]-_m.vertices[_m.faces],axis=2); _ar=_e.max(1)**2/(2*_m.area_faces+1e-12)
    _keep=((_fn*_vn).sum(1)>0.35)&(_ar<40)
    _m=trimesh.Trimesh(_m.vertices,_m.faces[_keep],process=True)
    _cc=_m.split(only_watertight=False); _m=max(_cc,key=lambda c:len(c.faces))
    trimesh.repair.fill_holes(_m)
trimesh.smoothing.filter_taubin(_m,lamb=0.5,nu=-0.53,iterations=6)
sv0,sf0=np.asarray(_m.vertices,np.float64),np.asarray(_m.faces)
# orientation: normals should point away from the body axis on the torso
_n=_m.face_normals; _c=_m.triangles_center; _sel=(_c[:,1]>0.95)&(_c[:,1]<1.35)
_out=np.c_[_c[_sel,0],np.zeros(_sel.sum()),_c[_sel,2]-0.07]
if ( (_n[_sel]*_out).sum(1) ).mean()<0: sf0=sf0[:,::-1].copy(); print('skin inverted to face outward')
print('skin faces',len(sf0))
skin=B['skin']; skin['v'],skin['f']=sv0,sf0; skin['t']=np.zeros(len(skin['v']))
sv=skin['v'].copy(); sf=skin['f']
cen=np.array([0.0,0.745,0.15]); rad=np.array([0.085,0.105,0.11])
d=np.sqrt((((sv-cen)/rad)**2).sum(1)); w=np.clip(1.3-d,0,1); w=np.minimum(1,w*2.2)
mask=w>0
nbr=trimesh.Trimesh(sv,sf,process=False).vertex_neighbors
ids=np.where(mask)[0]
for it in range(420):
    new=sv.copy()
    for i in ids:
        nb=nbr[i]; new[i]=sv[i]+w[i]*(sv[nb].mean(0)-sv[i])
    sv=new
skin['v']=sv; skin['n']=vn(sv,sf)
print('skin smoothed verts',mask.sum())

# ---------------- AO (proximity-based, male) ----------------
geo=[p for p in P if p['key']!='skin']
allv=np.concatenate([p['v'] for p in geo]); alln=np.concatenate([p['n'] for p in geo])
rng=np.random.default_rng(1); sub=rng.choice(len(allv),min(260000,len(allv)),replace=False)
tree=cKDTree(allv[sub]); sp=allv[sub]
K=40
for p in geo:
    v=p['v']; n=p['n']
    dd,ii=tree.query(v+n*0.0015,k=K,distance_upper_bound=0.03)
    ok=np.isfinite(dd); ii=np.where(ok,ii,0)
    dv=sp[ii]-v[:,None,:]; L=np.linalg.norm(dv,axis=2)+1e-9
    cos=np.einsum('ijk,ik->ij',dv,n)/L
    fall=np.clip(1-L/0.03,0,1)
    occ=(np.clip(cos-0.15,0,1)*fall*ok).sum(1)/K
    p['ao']=np.clip(1-occ*3.2,0.25,1.0)
skin['ao']=np.ones(len(skin['v']))

# ---------------- female warp ----------------
trunkkeys=lambda p: p['key'] not in ARMK
ARM=('humerus','radius','ulna','scaphoid','lunate','triquetral','pisiform','trapezium','trapezoid','capitate','hamate','metacarpal','finger','thumb',
     'biceps brachii','triceps','brachialis','anconeus','brachioradialis','pronator','flexor carpi','palmaris','flexor digitorum superficialis','flexor digitorum profundus',
     'flexor pollicis','extensor carpi','extensor digitorum of','extensor digiti minimi','extensor indicis','extensor pollicis','abductor pollicis','supinator',
     'retinaculum of','interosseous membrane of','opponens pollicis','pollicis brevis','adductor pollicis','of right hand','of left hand','lumbricals of')
def is_arm(p): 
    r=p['raw']; 
    if r=='skin': return False
    if p['key'] in ('extDigitorum',): return True
    return any(k in r for k in ARM)
# torso half-width profile from trunk geometry (male)
trunk=np.concatenate([p['v'] for p in P if p['key']!='skin' and not is_arm(p)])
yb=np.linspace(0,1.7,69); hwp=np.zeros_like(yb); zc=np.zeros_like(yb)
for i,y in enumerate(yb):
    s=trunk[np.abs(trunk[:,1]-y)<0.015]
    if len(s): hwp[i]=np.abs(s[:,0]).max(); zc[i]=(s[:,2].min()+s[:,2].max())/2
    else: hwp[i]=hwp[i-1]; zc[i]=zc[i-1]
from scipy.ndimage import uniform_filter1d
zc=uniform_filter1d(zc,5)
# arm axes per side (shoulder joint -> wrist)
AX={}
for side,sg in (('right',-1),('left',1)):
    h=B[f'{side} humerus']['v']; r=B[f'{side} radius']['v']; u=B[f'{side} ulna']['v']
    S=h[h[:,1]>h[:,1].max()-0.03].mean(0); W=np.concatenate([r,u]); W=W[W[:,1]<W[:,1].min()+0.02].mean(0)
    AX[sg]=(S,W)
H=1.655
SXY=[0,0.45,0.62,0.74,0.84,0.93,1.00,1.06,1.13,1.22,1.32,1.40,1.47,1.53,1.70]
SXV=[1,1.0,1.035,1.085,1.11,1.075,0.95,0.875,0.885,0.905,0.905,0.89,0.86,0.92,0.95]
sx=PchipInterpolator(SXY,SXV)
# depth: back (glutes) fuller, waist shallower, chest slightly shallower
SBY=[0,0.6,0.70,0.80,0.88,0.96,1.04,1.15,1.30,1.45,1.53,1.7]
SBV=[1,1,1.05,1.12,1.10,1.0,0.92,0.95,0.96,0.90,0.95,0.97]   # back side scale
SFV=[1,1,1.0,1.02,1.02,0.98,0.93,0.96,0.97,0.90,0.95,0.97]   # front side scale
sb=PchipInterpolator(SBY,SBV); sfz=PchipInterpolator(SBY,SFV)
GS=0.955
def core_warp(v):
    x,y,z=v[:,0],v[:,1],v[:,2]
    zcen=np.interp(y,yb,zc)
    leg=np.clip((0.70-y)/0.12,0,1)  # below crotch: reduce depth scaling
    sz=np.where(z<zcen,sb(y),sfz(y)); sz=1+(sz-1)*(1-leg*0.75)
    nx=x*sx(y); nz=zcen+(z-zcen)*sz
    head=np.clip((y-1.50)/0.06,0,1); 
    hc=np.array([0,1.58,0.08])
    out=np.stack([nx,y,nz],1)
    out=out*(1-head[:,None])+ (hc+(v-hc)*0.95)*head[:,None]
    return out
def arm_warp(v,sg):
    S,W=AX[sg]; S2=core_warp(S[None])[0]
    a=W-S; L=np.linalg.norm(a); a/=L
    rel=v-S; t=rel@a; radial=rel-np.outer(t,a)
    k=np.clip(t/L,0,1.3)
    out=S2+np.outer(t,a)+radial*(0.90+0.04*k)[:,None]
    return out
def warp(v, armw):
    c=core_warp(v)
    if armw is None: return c
    sg=np.sign(v[:,0]); sg[sg==0]=1
    a=np.zeros_like(v)
    for s in (-1,1):
        m=sg==s
        if m.any(): a[m]=arm_warp(v[m],s)
    return c*(1-armw[:,None])+a*armw[:,None]
# arm weight field: by lateral distance beyond torso width, only for arm parts / skin
def armw_field(v):
    hw=np.interp(v[:,1],yb,hwp)
    w=np.clip((np.abs(v[:,0])-hw+0.01)/0.03,0,1)
    w*= np.clip((1.47-v[:,1])/0.06,0,1)
    return w
BULK={'deltoid':0.0022,'pecMajor':0.0018,'trapezius':0.0012,'lat':0.002,'scm':0.0012,'biceps':0.002,'triceps':0.002,'gluteMax':-0.002,'tfl':-0.001}
for p in P:
    v=p['v']
    if p['key']=='skin': w=None
    elif is_arm(p): w=np.ones(len(v))
    elif p['key'] in ('deltoid','pecMajor','lat','teresMajor','coracobrachialis'): w=armw_field(v)*0.7
    else: w=None
    if p['key']=='skin':
        # per-vertex label from nearest structure
        lab=[]; pts=[]
        for q in P:
            if q['key']=='skin': continue
            s=q['v'][::3]; pts.append(s); lab.append(np.full(len(s),1.0 if is_arm(q) else 0.0))
        pts=np.concatenate(pts); lab=np.concatenate(lab); tr=cKDTree(pts)
        dd,ii=tr.query(v,k=24); w=lab[ii].mean(1)
        w=np.clip((w-0.25)/0.5,0,1)
    vf=warp(v,w)
    if p['key'] in BULK:
        vf=vf-p['n']*BULK[p['key']]
    p['vf']=vf*GS
# skin: bulk follow + bust
skin=B['skin']; sv=skin['v']; svf=skin['vf']/GS
for side,sg in ((-1,-1),(1,1)):
    pass
nip=np.array([0.095,1.215,0.0])
ys=svf[:,1]; front=skin['n'][:,2]
for sg in (-1,1):
    c=np.array([sg*0.088*0.905,1.205,0])
    m=(np.abs(svf[:,1]-1.2)<0.16)&(sg*svf[:,0]>0)
    # surface z at centre
    near=svf[m&(np.abs(svf[:,0]-c[0])<0.02)&(np.abs(svf[:,1]-c[1])<0.02)]
    c[2]=near[:,2].max()
    dx=(svf[:,0]-c[0])/0.068; dy=(svf[:,1]-c[1])/np.where(svf[:,1]>c[1],0.085,0.06)
    g=np.exp(-(dx*dx+dy*dy)*1.6)*np.clip(front*1.4,0,1)
    svf[:,2]+=0.034*g; svf[:,1]-=0.012*g; svf[:,0]+=sg*0.006*g
# shoulders/pec skin follow muscle bulk reduction a bit
skin['vf']=svf*GS
pickle.dump(P,open(C+'P2.pkl','wb'))
json.dump(dict(yb=yb.tolist()),open(C+'prof.json','w'))
print('saved')
