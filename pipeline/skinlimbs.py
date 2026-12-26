"""Hands and feet for skinclose.py: a cover over muscles and tendons alone leaves them bony, with the toes grown together. Here every finger and
toe gets a rounded body of its own around its bones, the palm, the back of the hand and the foot a smooth cover, and the sole its pads.
Also works out where the nails are; they are painted by the skin shader. The thickness of the padding is general, not measured. Metres."""
import numpy as np
from scipy import ndimage as nd
from skinface import curve,join,smoothstep
FINGERS=[('thumb',(10.2,9.7,9.0)),('index finger',(9.4,8.5,7.7,7.2)),('middle finger',(9.6,8.7,7.9,7.4)),('ring finger',(9.0,8.1,7.4,6.9)),('little finger',(8.1,7.3,6.6,6.1))]   # radius at the joints and at the tip, mm
TOES=[('big toe',(12.0,11.4,10.8)),('second toe',(8.6,7.8,7.4,7.6)),('third toe',(8.2,7.3,6.9,7.1)),('fourth toe',(8.0,7.1,6.7,6.8)),('little toe',(8.0,7.2,6.7,6.8))]
M=np.array([-1.0,1,1])
def digits(bones):
    """name, joints (base .. tip), radii, direction of the nail, middle and half size of the nail: of the left side, the mean of both"""
    out=[]
    for name,rad in FINGERS+TOES:
        foot='toe' in name; pts=[]; last=None
        for part in ('Proximal','Middle','Distal'):
            ends=[]
            for m,v,_,_ in bones:
                if m['n']!=f'{part} phalanx of {name}': continue
                v=v*(M if m['s']=='R' else 1); c=v.mean(0); u,s,w=np.linalg.svd(v-c,full_matrices=False); a=w[0]*np.sign(w[0]@([0,0,1] if foot else [0,-1,.6]))
                if part=='Middle' and name=='little toe': a=np.array([.3,0,.95]); a/=np.linalg.norm(a)
                t=(v-c)@a; ends.append((c+a*t.min(),c+a*t.max(),a,w[2]))
            if ends: pts.append([np.mean([e[k] for e in ends],0) for k in range(3)]+[ends[0][3]])
        J=[pts[0][0]]+[(a[1]+b[0])/2 for a,b in zip(pts[:-1],pts[1:])]+[pts[-1][1]]; a=pts[-1][2]/np.linalg.norm(pts[-1][2]); R=np.array(rad)/1000; J[-1]=J[-1]+a*(0.0035 if foot else 0.004)-a*R[-1]
        n=pts[-1][3]; n=np.array([0,1.0,0]) if foot else n*np.sign(n@([.9,0,-.4] if name=='thumb' else [0,.3,-1])); n=n-a*(n@a); n/=np.linalg.norm(n)
        big=name in ('big toe','thumb'); wide=R[-1]*(0.80 if foot else 0.82); long=wide*(0.95 if foot and not big else 0.85 if foot else 1.15)
        out.append(dict(name=name,J=np.array(J),R=R,n=n,a=a,foot=foot,at=J[-1]+a*((R[-1]*0.62-long*0.75) if foot else (R[-1]*0.60-long))+n*R[-1]*0.97,wide=wide,long=long))
    return out
def body(g,p,wrinkles=True):
    """distance to one finger or toe"""
    J,R=g['J'],g['R']; pts,rad=curve(J,R,4); u=0; out=None
    for a,b,ra,rb in zip(pts[:-1],pts[1:],rad[:-1],rad[1:]):
        a,b=np.array(a),np.array(b); d=b-a; q=[p[k]-a[k] for k in range(3)]; t=np.clip(sum(q[k]*d[k] for k in range(3))/(d@d),0,1); c=[q[k]-t*d[k] for k in range(3)]; r=ra+(rb-ra)*t
        s=np.sqrt(sum(v*v for v in c)+0.12*np.maximum(sum(c[k]*g['n'][k] for k in range(3)),0)**2)-r; out=s if out is None else np.minimum(out,s)   # flatter on the side of the nail
    if g['foot']: # pad below the bones, down to the floor
        low=[np.array([j[0],0.0010+r*0.88,j[2]]) for j,r in zip(J[1:],R[1:])]; low[0]=low[0]-(low[-1]-low[0])*0.15
        if len(low)>2: low=[low[0],low[-1]]
        d=low[1]-low[0]; q=[p[k]-low[0][k] for k in range(3)]; t=np.clip(sum(q[k]*d[k] for k in range(3))/(d@d),0,1); out=join(out,np.sqrt(sum((q[k]-t*d[k])**2 for k in range(3)))-R[-1]*(0.86+0.12*t),0.006)
    if wrinkles and not g['foot']:
        for i in range(1,len(J)-1): # creases on the side of the palm
            a=J[i+1]-J[i-1]; a/=np.linalg.norm(a); q=[p[k]-J[i][k] for k in range(3)]; t=sum(q[k]*a[k] for k in range(3)); up=sum(q[k]*g['n'][k] for k in range(3)); near=np.exp(-sum(v*v for v in q)/(2*0.009**2))
            out=out+near*(0.0006*np.exp(-(t/0.0009)**2)*smoothstep(0.002,-0.004,up)+0.00022*smoothstep(0.002,0.005,up)*np.cos(t*2*np.pi/0.0021)*np.exp(-(t/0.0035)**2))
    return out
def beyond(g,q):
    """which points belong to a finger or toe, from a third of its first bone on"""
    J=g['J']; near=np.full(len(q),False)
    for i in range(len(J)-1):
        d=J[i+1]-J[i]; t=(q-J[i])@d/(d@d); c=q-J[i]-np.clip(t,0,1)[:,None]*d; near|=(np.linalg.norm(c,axis=1)<0.011)&((t>0.46) if i==0 else (t>-0.2))
    return near
PADS=[((.080,.0140,.034),(.0235,.0125,.029)),((.108,.0130,.085),(.0140,.0115,.050)),((.080,.0135,.163),(.0190,.0120,.020)),((.103,.0130,.160),(.020,.0115,.018)),((.124,.0125,.148),(.0130,.0105,.020))]  # heel, outer edge, ball
def limbs(H,points,bones):
    """distances on a grid of H/2 in a box around each hand and foot: the digits, and a list of (side, corner, field, weight)"""
    G=digits(bones); out=[]; h=H/2
    for foot,a,b in ((False,(.195,.645,.075),(.350,.860,.215)),(True,(.030,-.012,-.012),(.165,.115,.250))):
        for side in (1,-1):
            q=points*[side,1,1]; q=every=q[((q>a)&(q<b)).all(1)]; mine=[g for g in G if g['foot']==foot]; gone=np.zeros(len(q),bool)
            for g in mine: gone|=beyond(g,q)
            q=q[~gone]; n=np.ceil((np.array(b)-a)/h).astype(int)+1; pad=16; s=np.zeros(n+2*pad,bool); s[tuple(((q-a)/h+pad).round().astype(int).T)]=True
            r=0.014 if foot else 0.007; o=nd.distance_transform_edt(~s)*h; c=o<r; e=nd.distance_transform_edt(c)*h; c=e>r
            for k in range(c.shape[1]): c[:,k]=nd.binary_fill_holes(c[:,k])
            f=(nd.distance_transform_edt(~c)-nd.distance_transform_edt(c)).astype(np.float32)*h; f=nd.gaussian_filter(f,6.0 if foot else 3.4)[pad:-pad,pad:-pad,pad:-pad]
            x=[a[k]+np.arange(n[k])*h for k in range(3)]; P=[v.astype(np.float32) for v in np.meshgrid(*x,indexing='ij')]; f=f-(0.0030 if foot else 0.0026)
            if foot:
                from skinface import ball
                for c0,r0 in PADS: f=join(f,ball(P,c0,r0),0.012)
            else: # the lines of the palm
                for line in ([(.226,.774),(.245,.764),(.264,.757),(.283,.751)],[(.299,.776),(.280,.777),(.258,.781),(.236,.790)],[(.299,.779),(.284,.788),(.273,.802),(.268,.820)]):
                    e=np.full(f.shape,1.0,np.float32)
                    line=[c[:2] for c in curve([(*c,0) for c in line],[0]*4)[0]]
                    for u,v in zip(line[:-1],line[1:]): du,dv=v[0]-u[0],v[1]-u[1]; t=np.clip(((P[0]-u[0])*du+(P[1]-u[1])*dv)/(du*du+dv*dv),0,1); e=np.minimum(e,np.hypot(P[0]-u[0]-t*du,P[1]-u[1]-t*dv))
                    f=f+0.00055*np.exp(-(e/0.0012)**2)*smoothstep(.126,.134,P[2])
            all_=None
            for g in mine: d=body(g,P); all_=d if all_ is None else np.minimum(all_,d)
            f=join(f,all_,0.008 if foot else 0.007); 
            k=((every-a)/h).round().astype(int); k=k[((k>=0)&(k<n)).all(1)]; o=f[tuple(k.T)]; k=k[(o>0)&(o<0.0010)]; s=np.zeros(n,bool); s[tuple(k.T)]=True   # what of the model still sticks out a little: a thin cover
            if len(k): f=join(f,nd.gaussian_filter((nd.distance_transform_edt(~s)*h).astype(np.float32),1.5)-0.0016,0.005)
            if foot: f=-join(-f,P[1]-0.0008,0.003)   # stands on the floor
            w=(1-smoothstep(.066,.100,P[1])) if foot else (1-smoothstep(.800,.846,P[1]))*smoothstep(.195,.201,P[0])
            out.append((side,np.array(a),f.astype(np.float32),w.astype(np.float32)))
    return G,out
