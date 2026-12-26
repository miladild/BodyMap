"""The outside of the head for skinclose.py. The scanned skin has no eyes, ears, lips or nostrils, and the model gives none: these are sculpted from
simple rounded bodies, put where the bones and the ring muscles of the eyes and the mouth are. Stylised, nobody's face; surface only.
sculpt() takes signed distances (metres, negative inside) on a grid and returns them with the features added. Lengths below are millimetres,
x from the middle (both sides alike), y from 1.5 m upwards, z towards the front."""
import numpy as np
smoothstep=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
EYE=np.array([30.5,41.0,159.5]); BALL=np.array([14.6,12.4,12.4])      # eyeball: only its front is ever seen
IN,OUT=17.0,44.0                                                      # corners of the eye
def lids(x):
    """height of the edges of the upper and the lower lid over the eye"""
    t=np.clip((x-IN)/(OUT-IN),0,1); mid=39.6+2.2*t; arc=np.clip(4*t*(1-t),0,1)
    return mid+3.9*arc**0.72*(1.06-0.12*t),mid-3.6*arc**0.85*(0.9+0.2*t)   # the same as lids() in ../src/materials.ts
def join(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*0.25
def cut(a,b,k): return -join(-a,b,k)
def ball(p,c,r):
    q=[(p[i]-c[i])/r[i] for i in range(3)]; l=np.sqrt(sum(v*v for v in q)); g=np.sqrt(sum((v/r[i])**2 for i,v in enumerate(q))); return l*(l-1)/np.maximum(g,1e-6)
def tube(p,pts,rad):
    out=None
    for a,b,ra,rb in zip(pts[:-1],pts[1:],rad[:-1],rad[1:]):
        a,b=np.array(a,float),np.array(b,float); d=b-a; t=np.clip(sum((p[i]-a[i])*d[i] for i in range(3))/(d@d),0,1); s=np.sqrt(sum((p[i]-a[i]-t*d[i])**2 for i in range(3)))-(ra+(rb-ra)*t); out=s if out is None else np.minimum(out,s)
    return out
def curve(pts,rad,n=5):
    """the same tube along a smooth curve through the points"""
    P=np.array(pts,float); R=np.array(rad,float); Q=np.column_stack([P,R]); Q=np.vstack([2*Q[0]-Q[1],Q,2*Q[-1]-Q[-2]]); o=[]
    for i in range(1,len(Q)-2):
        for s in np.arange(n)/n: a,b,c,d=Q[i-1:i+3]; o.append(0.5*(2*b+(c-a)*s+(2*a-5*b+4*c-d)*s*s+(3*b-a-3*c+d)*s**3))
    o.append(Q[-2]); o=np.array(o); return [tuple(v) for v in o[:,:3]],list(o[:,3])

# ---- ear: a frame of its own, u to the front, v up, w away from the head ----
EAR=np.array([70.5,30.0,82.0]); LEAN,FLARE,DROP=np.radians(12),np.radians(23),np.radians(17)  # leans back, stands off at the back, follows the narrowing head downwards
def _turn(a,t): c,s=np.cos(t),np.sin(t); return {0:np.array([[1,0,0],[0,c,-s],[0,s,c]]),1:np.array([[c,0,s],[0,1,0],[-s,0,c]]),2:np.array([[c,-s,0],[s,c,0],[0,0,1]])}[a]
FRAME=(_turn(2,-DROP)@_turn(0,-LEAN)@_turn(1,FLARE)@np.array([[0,0,1.0],[0,1,0],[1,0,0]]).T).T
def ear(p):
    q=[p[i]-EAR[i] for i in range(3)]; u,v,w=[sum(FRAME[k][i]*q[i] for i in range(3)) for k in range(3)]; e=(u,v,w)
    # outline: an egg, wide above
    wide=15.5+0.12*np.clip(v,-30,30)-0.0045*np.clip(-v,0,40)**2; mid=-3.5+0.05*v; out=(np.sqrt(((u-mid)/wide)**2+((v-1)/31.0)**2)-1)*13
    bowl=5.5*np.exp(-(((u-1)/8.5)**2+((v+1)/10.5)**2)); dish=1.6*np.exp(-(((u+1)/11)**2+((v-17)/7.0)**2))
    d=cut(np.abs(w-1.5+bowl+dish)-1.35,-out,1.5)
    P,R=curve([(5,1,-3),(9,7,1.5),(10.5,17,2.6),(6.5,27,3.2),(-3,31,3.6),(-13,27.5,4),(-18.5,17,4.2),(-18.5,5,4),(-15,-7,3.4),(-10,-17,2.6)],[1.5,2.0,2.3,2.4,2.5,2.6,2.6,2.4,2.0,1.5]); d=join(d,tube(e,P,R),1.8)     # rim
    P,R=curve([(-1,-13,2.6),(-8,-8,3.4),(-10.5,1,4.0),(-9,11,4.0),(-4,18,3.2),(2,22,2.4)],[2.0,2.4,2.6,2.5,1.9,1.2]); d=join(d,tube(e,P,R),2.5)
    d=join(d,tube(e,*curve([(-9,11,3.8),(-1,13.5,2.2),(6,13.5,1)],[2.0,1.4,1.0])),2.0)
    d=join(d,ball(e,(9.8,-3.5,0.4),(4.0,6.0,3.4)),4.0); d=join(d,ball(e,(1.0,-14.5,2.2),(4.0,3.0,3.0)),2.5)                       # the two knobs at the opening
    d=join(d,ball(e,(-2.0,-23.0,1.6),(8.0,8.0,3.1)),4.0)                                                                               # lobe
    d=join(d,ball(e,(2.0,1.0,-9.0),(9.0,14.0,8.5)),4.0)                                                                                # its foot on the head
    return cut(d,ball(e,(3.0,-3.0,-1.0),(5.2,6.0,6.5)),2.0)                                                                           # opening

def face(d,p):
    x,y,z=p
    # soft tissue: cheeks, brow, chin
    d=join(d,ball(p,(36,6,150),(18,26,20)),14); d=join(d,ball(p,(38,21,158),(15,10,12)),10); d=join(d,ball(p,(22,61,172),(20,6.5,8.5)),8); d=join(d,ball(p,(0,-41,175),(17,11,13.5)),10)
    d=join(d,ball(p,(20,-8,165),(14,16,16)),10); d=join(d,ball(p,(52,48,140),(13,24,22)),14); d=join(d,ball(p,(42,-8,118),(13,24,24)),14)
    # nose
    n=tube(p,[(0,56,178.5),(0,38,189),(0,22,196.5)],[6.0,5.2,6.4]); n=join(n,tube(p,[(7,47,171),(8.5,33,177),(9.5,21,184)],[6,6.5,6.5]),7)
    n=join(n,ball(p,(0,18.5,198),(8.4,7.8,8.8)),5); n=join(n,ball(p,(4.0,16.5,199.0),(5.6,5.4,6.2)),3); n=join(n,ball(p,(10.4,15.4,190.0),(5.8,5.6,11.0)),6.5); d=join(d,n,5)
    d=join(d,tube(p,[(0,14.5,201),(0,11.0,196.5),(0,9.0,190)],[3.4,3.0,3.8]),4.0)
    d=cut(d,tube(p,[(6.3,7.5,195),(5.8,13.5,195),(5.0,18,193)],[2.6,2.5,1.4]),1.8)
    # mouth
    d=cut(d,tube(p,[(0,5,197.5),(0,-5,199.5)],[3.0,3.4]),3.0)
    up,ru=curve([(0,-12.4,190.2),(4.5,-11.4,190.4),(11,-13.0,187.6),(18,-15.2,182.4),(24,-16.4,176.0)],[4.9,5.0,4.2,2.9,1.4]); lo,rl=curve([(0,-21.6,189.6),(6,-21.6,189.2),(13,-20.6,186.0),(19,-18.8,181.2),(24,-17.0,176.0)],[5.4,5.3,4.4,2.9,1.4])
    d=join(d,tube(p,up,ru),3.2); d=join(d,tube(p,lo,rl),3.6); d=cut(d,tube(p,[(0,-32,194),(12,-30,190.5)],[2.0,1.6]),8)
    part=curve([(0,-17.3,195.6),(4,-16.6,195.4),(10,-17.0,192.6),(17,-17.0,186.6),(22,-16.6,181.6),(25.5,-16.8,178.5)],[0.8,0.8,0.8,0.7,0.5,0.1]); d=cut(d,tube(p,*part),1.8)
    # eyes: the socket is hollowed out, lids lie over the ball, the slit between them is cut open
    a,b=lids(x); d=cut(d,ball(p,(30,44,181),(19,12.5,14.5)),8); d=cut(d,ball(p,(15.0,41,177),(5.0,8,8.5)),6)
    lid=ball(p,EYE,BALL+1.35); fold=np.exp(-((y-a-5.8)/1.5)**2)*smoothstep(IN-1,IN+7,x)*(1-smoothstep(OUT-7,OUT+2,x)); d=join(d,lid,4.5)+1.0*fold
    d=d-0.55*np.exp(-((y-a-0.9)/0.9)**2)*(x>IN)*(x<OUT)*(np.abs(lid)<4)-0.45*np.exp(-((y-b+0.9)/0.9)**2)*(x>IN)*(x<OUT)*(np.abs(lid)<4)
    slit=np.maximum(np.maximum(np.maximum(y-a,b-y)*0.85,np.maximum(IN-x,x-OUT)),EYE[2]-z); d=cut(d,slit,0.5)
    return np.minimum(d,ball(p,EYE,BALL))

def seat(d,p):
    """the padding over the buttocks, which the cover over the muscles alone leaves flat and grown together"""
    d=join(d,ball(p,(46,-622,24),(41,50,40)),22); return cut(d,tube(p,[(0,-578,1),(0,-600,-5),(0,-632,-6),(0,-668,-4)],[2.0,4.5,5.5,5.0]),9)
def navel(d,p): return cut(d,tube(p,[(0,-503,200),(0,-500,192.5)],[4.2,2.0]),4.5)
def sculpt(phi,X,Y,Z):
    """phi: distances in metres on the grid of the coordinates X, Y, Z (1-D, metres)"""
    out=phi*1000; x=np.abs(X)*1000; y=(Y-1.5)*1000; z=Z*1000
    def on(lo,hi,f,soft):
        i=[np.flatnonzero((v>=a)&(v<=b)) for v,a,b in zip((x,y,z),lo,hi)]
        if any(len(k)==0 for k in i): return
        s=np.ix_(*i); p=[v.astype(np.float32) for v in np.meshgrid(x[i[0]],y[i[1]],z[i[2]],indexing='ij',sparse=False)]; out[s]=f(out[s].astype(np.float32),p)
    on((0,-66,70),(86,92,225),face,0); on((55,-12,40),(110,75,115),lambda d,p:join(d,ear(p),2.5),0)
    on((0,-535,165),(30,-465,215),navel,0); on((0,-720,-60),(130,-540,90),seat,0)
    return (out/1000).astype(np.float32)

def marks():
    """places for the shader, metres"""
    m=lambda c:[round(c[0]/1000,5),round(c[1]/1000+1.5,5),round(c[2]/1000,5)]
    return dict(eye=m(EYE),ball=[round(float(r)/1000,5) for r in BALL],corners=[IN/1000,OUT/1000])
