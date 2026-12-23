"""Lays the tree photographs (trees/bake.py) out on sheets: colour with a clear background, and the way each leaf faces.
Every tree is cut out round its own foot, scaled to a height of one, and its colour is brought to one common green, so the
satellite's colour of the spot can tint it."""
import os, pathlib
WORK = pathlib.Path(__file__).resolve().parents[3] / '.cache' / 'places' / 'shared'; WORK.mkdir(parents=True, exist_ok=True); os.chdir(WORK); pathlib.Path('shared').mkdir(exist_ok=True)      # everything below is kept there
import cv2, numpy as np, OpenEXR, hashlib, json, pathlib
T=pathlib.Path('trees'); KINDS=[('broad','jac'),('palm','palm'),('airy','small'),('old','isl'),('bush','shr')]
import os
KINDS=[(n,d if len(list((T/f'b_{d}_hi').glob('rgb_*')))>=16 else 'jac') for n,d in KINDS]; REF=np.array([.066,.082,.038],np.float32); PAD=.02
def rd(f):
    c=OpenEXR.File(str(f)).channels()
    if 'RGBA' in c: return c['RGBA'].pixels.astype(np.float32)
    return np.dstack([c[k].pixels for k in (('X','Y','Z') if 'X' in c else ('R','G','B'))]).astype(np.float32)
def frames(d,idx):
    L=open(T/d/'meta.txt').read().split('\n'); R,sx,sy,sz,up=map(float,L[0].split()); out=[]
    b=[l for l in open(T/f"log_{d.split('_')[1]}").read().split('\n') if l.startswith('bounds')][0]; v=[float(x) for x in b.replace('bounds','').replace('<Vector (','').replace(')>','').replace(',',' ').split()]; lo,hi=np.array(v[:3]),np.array(v[3:]); mid=(lo+hi)/2
    for i in idx:
        m=np.array([float(x) for x in L[1+i].split()[3:]]).reshape(3,3); rt,u,bk=m[:,0],m[:,1],m[:,2]; foot=np.array([0,0,max(lo[2],0)])-mid
        if d.split('_')[1]=='shr': foot=np.array([mid[0],mid[1],lo[2]])-mid
        c=rd(T/d/f'rgb_{i:04d}.exr'); n=np.nan_to_num(rd(T/d/f'nor_{i:04d}.exr')); cam=np.dstack([n@rt,n@u,n@bk]).astype(np.float32); cam*=np.where(cam[...,2:]<0,-1,1)
        out.append(dict(rgb=c,nor=cam,R=R,H=hi[2]-max(lo[2],0),x=float(foot@rt),y=float(foot@u)))
    return out
def cut(F,cell):
    """All eight sides of one height, cut to one common frame round the foot."""
    S=F[0]['rgb'].shape[0]; hw=y0=y1=0
    for f in F:
        a=f['rgb'][...,3]>.25; ys,xs=np.nonzero(a); px=2*f['R']/S; X=(xs+.5)*px-f['R']-f['x']; Y=f['R']-(ys+.5)*px-f['y']; hw=max(hw,abs(X).max()); y0=min(y0,Y.min()); y1=max(y1,Y.max())
    cells=[]
    for f in F:
        px=2*f['R']/S; g=np.linspace(-.5,.5,cell,endpoint=False)+.5/cell; sx=g/(1-2*PAD)*2*hw+f['x']; sy=-g/(1-2*PAD)*(y1-y0)+(y0+y1)/2+f['y']
        MX,MY=np.meshgrid((sx+f['R'])/px-.5,(f['R']-sy)/px-.5); step=max(2*hw,(y1-y0))/cell/px; b=max(.01,(step-1)*.45)
        k=lambda im: cv2.remap(cv2.GaussianBlur(im,(0,0),b) if b>.3 else im,MX.astype(np.float32),MY.astype(np.float32),cv2.INTER_LINEAR,borderValue=0)
        c=k(f['rgb']); n=k(f['nor']); al=np.clip(c[...,3],0,1); rgb=c[...,:3]/np.maximum(al,1e-3)[...,None]
        # colour and direction run on past the leaf's edge, so no dark rim shows when the sheet is made smaller
        w=(al>.35).astype(np.float32); q=rgb*w[...,None]; qn=n*w[...,None]; ww=w.copy()
        for s in (1.2,3,8,24): 
            B=cv2.GaussianBlur(w,(0,0),s); fill=ww<.5; add=np.maximum(B,1e-5)[...,None]; ok=fill&(B>.002)
            q=np.where(ok[...,None],cv2.GaussianBlur(rgb*w[...,None],(0,0),s)/add,q); qn=np.where(ok[...,None],cv2.GaussianBlur(n*w[...,None],(0,0),s)/add,qn); ww=np.where(ok,1,ww)
        nn=qn/np.maximum(np.linalg.norm(qn,axis=2,keepdims=True),1e-4); cells.append((q,nn,al))
    H=F[0]['H']; return cells,[round(float(v/H),4) for v in (hw,(y1-y0)/2,0,(y0+y1)/2)]
srgb=lambda c: np.where(c<.0031308,c*12.92,1.055*np.maximum(c,1e-6)**(1/2.4)-.055)
def sheet(rows,cols,cell):
    n=sum(len(r) for r in rows); h=-(-n//cols); col=np.zeros((h*cell,cols*cell,4),np.float32); nor=np.zeros((h*cell,cols*cell,3),np.float32); i=0
    for r in rows:
        for q,nn,al in r: y,x=divmod(i,cols); s=np.s_[y*cell:(y+1)*cell,x*cell:(x+1)*cell]; col[s]=np.dstack([q,al]); nor[s]=nn; i+=1
    return col,nor
def even(cells):
    """One common green for all kinds; light and dark, bark and leaf stay as photographed."""
    p=np.concatenate([q[al>.6] for q,_,al in cells]); g=REF/np.maximum(p.mean(0),1e-4); return g
OUT=pathlib.Path('shared'); far,near,meta=[],[],[]
for name,d in KINDS:
    lowF=frames(f'b_{d}_low',range(8)); hiF=frames(f'b_{d}_hi',range(16)); rects=[]; allc=[]
    big,r0=cut(lowF,384); g=even(big)
    for F in (lowF,hiF[:8],hiF[8:]): c,r=cut(F,256); rects.append(r); allc.append(c)
    fix=lambda c: [(np.clip(q*g/1.0,0,1),n,al) for q,n,al in c]
    far+= [fix(c) for c in allc]; near.append(fix(big)); meta.append(dict(name=name,wide=round(2*r0[0],3),rects=rects)); print(name,'width to height',round(2*r0[0],2),rects,'gain',np.round(g,2))
def pil(im,q):
    import io; from PIL import Image; o=io.BytesIO(); Image.fromarray(np.dstack([im[...,2],im[...,1],im[...,0],im[...,3]])).save(o,'WEBP',quality=q,alpha_quality=28,method=6,exact=True); return o.getvalue()
def save(tag,col,nor,cs,ns,qc,qn):
    im=np.dstack([srgb(np.clip(col[...,:3]*1.0,0,1))[...,::-1],col[...,3]]); im=(np.clip(im,0,1)*255+.5).astype(np.uint8); im=cv2.resize(im,cs,interpolation=cv2.INTER_AREA); b=pil(im,qc); (OUT/f'{tag}.webp').write_bytes(b)
    e=((nor*.5+.5)[...,::-1]*255+.5).clip(0,255).astype(np.uint8); e=cv2.resize(e,ns,interpolation=cv2.INTER_AREA); b2=cv2.imencode('.webp',e,[cv2.IMWRITE_WEBP_QUALITY,qn])[1]; (OUT/f'{tag}-n.webp').write_bytes(b2); print(tag,cs,len(b)//1024,'KB, directions',ns,len(b2)//1024,'KB')
fc,fn=sheet(far,16,256); h=fc.shape[0]
save('trees-x',fc,fn,(4096,h),(2048,h//2),40,42); save('trees-l',fc,fn,(2048,h//2),(1024,h//4),48,50); save('trees-m',fc,fn,(2560,h*2560//4096),(1280,h*1280//4096),40,42); save('trees-s',fc,fn,(1024,h//4),(512,h//8),60,50)
nc,nn=sheet(near,8,384)
json.dump(meta,open('shared/trees.json','w'))
pv=srgb(nc[...,:3]); a=nc[...,3:]; pv=pv*a+np.array([.72,.75,.70])*(1-a); cv2.imwrite('look-trees.jpg',cv2.resize((np.clip(pv,0,1)*255).astype(np.uint8)[...,::-1],(1600,1000),interpolation=cv2.INTER_AREA),[1,85])
