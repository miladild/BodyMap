import json, numpy as np, base64, gzip, re, sys
sys.path.insert(0,'.')
from groups import group, SUPERFICIAL
OUT='../dist/'
def side_of(name):
    if re.search(r'\bright\b',name): return 'R'
    if re.search(r'\bleft\b',name): return 'L'
    return 'C'
def pretty(base):
    b=base.replace('set of ','').replace(' muscle','')
    m=re.match(r'(.*) (part|head|belly) of (.*)',b)
    if m: b=f'{m.group(3)} ({m.group(1)} {m.group(2)})'
    return b[0].upper()+b[1:]
def pack_parts(parts, fname):
    """parts: list of dict(name, key, side, layer, kind, v, vf, f, t, axis)"""
    buf=bytearray(); meta=[]
    def pad():
        while len(buf)%4: buf.append(0)
    for p in parts:
        v=p['v'];vf=p['vf'];f=p['f']
        mn=v.min(0);mx=v.max(0);mnf=vf.min(0);mxf=vf.max(0)
        q=lambda a,lo,hi:np.round((a-lo)/np.maximum(hi-lo,1e-6)*65535).astype(np.uint16)
        buf+=q(v,mn,mx).tobytes(); buf+=q(vf,mnf,mxf).tobytes(); pad()
        buf+=np.round(np.clip(p['t'],0,1)*255).astype(np.uint8).tobytes(); pad()
        buf+=np.round(np.clip(p.get('ao',np.ones(len(v))),0,1)*255).astype(np.uint8).tobytes(); pad()
        i32=len(v)>65535
        buf+=f.astype(np.uint32 if i32 else np.uint16).tobytes(); pad()
        meta.append(dict(n=p['name'],k=p['key'],s=p['side'],l=p['layer'],d=p['kind'],nv=int(len(v)),nf=int(len(f)),i32=i32,
            b=[round(float(x),6) for x in list(mn)+list(mx)],bf=[round(float(x),6) for x in list(mnf)+list(mxf)],
            ax=[round(float(x),4) for x in p['axis']]))
    raw=bytes(buf); gz=gzip.compress(raw,9)
    js=json.dumps(dict(meta=meta,bytes=len(raw),gz=base64.b64encode(gz).decode()),separators=(',',':'))
    open(OUT+fname,'w').write(js)
    print(fname,len(parts),'raw',len(raw),'gz',len(gz),'json',len(js))
