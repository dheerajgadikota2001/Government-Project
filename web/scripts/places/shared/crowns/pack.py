"""Crowns, wood and palm into what the site loads: one file of shapes, a sheet of leafy twigs with a clear background, the way each leaf faces, and bark."""
import numpy as np,cv2,struct,json,io,os,pathlib
from PIL import Image
W=pathlib.Path(__file__).resolve().parents[4]; C=W/'.cache/places/shared/crowns'; C.mkdir(parents=True,exist_ok=True); os.chdir(C)
S='../shared/'; REF=np.array([.066,.082,.038],np.float32); srgb=lambda c: np.where(c<.0031308,c*12.92,1.055*np.maximum(c,1e-6)**(1/2.4)-.055)
cr=np.load('crowns.npy',allow_pickle=True).item(); wood=np.load('wood.npy',allow_pickle=True).item(); palm=np.load('palm.npy',allow_pickle=True).item(); K=['broad','airy','old','bush']; C=256
def bleed(q,al):
    w=(al>.4).astype(np.float32); out=q*w[...,None]; ww=w.copy()
    for s in (1.2,3,8,30):
        B=cv2.GaussianBlur(w,(0,0),s); ok=(ww<.5)&(B>.002); f=cv2.GaussianBlur(q*w[...,None],(0,0),s)/np.maximum(B,1e-5)[...,None]; out=np.where(ok[...,None],f,out); ww=np.where(ok,1,ww)
    return np.where(ww[...,None]>.5,out,q[w>.5].mean(0) if (w>.5).any() else 0)
col=np.zeros((1536,2048,4),np.float32); nor=np.zeros((1536,2048,3),np.float32); nor[...,2]=1
for r,k in enumerate(K):
    P=cr[k]['pics']; al=np.concatenate([a[a>.6] for _,_,a in P]); q=np.concatenate([(c/np.maximum(a,1e-3)[...,None])[a>.6] for c,_,a in P]); g=REF*1.45/q.mean(0); g=g[1]*np.clip(g/g[1],.75,1.3)*(np.array([.74,.84,1.0]) if k=='old' else 1); print(k,'gain',np.round(g,2))
    for i,(c,m,a) in enumerate(P):
        # a rim of nothing round each picture, so that none runs into the next
        e=np.minimum(np.minimum(np.arange(C)[None],np.arange(C)[:,None]),np.minimum(np.arange(C)[None,::-1],np.arange(C)[::-1,None])); a=a*np.clip((e-1.5)/2,0,1); y,x=np.s_[r*C:(r+1)*C],np.s_[i*C:(i+1)*C]; col[y,x,:3]=bleed(c/np.maximum(a,1e-3)[...,None]*g,a); col[y,x,3]=a; mm=bleed(m/np.maximum(a,1e-3)[...,None],a); nor[y,x]=mm/np.maximum(np.linalg.norm(mm,axis=2,keepdims=True),1e-3)
g=REF*1.35/palm['pic'][palm['al']>.6].mean(0); col[1024:1536,:1024,:3]=bleed(palm['pic']*g,palm['al']); col[1024:1536,:1024,3]=palm['al']
im=np.dstack([srgb(np.clip(col[...,:3],0,1)),col[...,3]]); im=(im.clip(0,1)*255+.5).astype(np.uint8); o=io.BytesIO(); Image.fromarray(im).save(o,'WEBP',quality=62,alpha_quality=50,method=6,exact=True); open(S+'crowns-l.webp','wb').write(o.getvalue()); print('leaves',len(o.getvalue())//1024,'KB')
e=((cv2.resize(nor,(1024,768),interpolation=cv2.INTER_AREA)*.5+.5)*255+.5).clip(0,255).astype(np.uint8); b=cv2.imencode('.webp',e[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,60])[1]; open(S+'crowns-l-n.webp','wb').write(b); print('directions',len(b)//1024,'KB')
# bark: eight squares, the palm's own drawn with its rings
layers=[]; at={}
for k in K:
    for o in wood[k]:
        if k=='bush': continue
        t=cv2.imread(o['pic'])[...,::-1]; at[(k,o['layer'])]=len(layers); layers.append(cv2.resize(t,(512,512),interpolation=cv2.INTER_AREA))
at[('bush',0)]=at[('airy',1)]
base=cv2.imread('../ph/models/island_tree_01/textures/island_tree_01_diff_1k.jpg')[...,::-1].astype(np.float32); gr=cv2.resize(base[200:712,200:712],(512,512)).mean(2); gr/=gr.mean(); y=np.arange(512)/512*14; ring=.72+.28*np.minimum(1,np.abs((y+.12*np.sin(np.arange(512)*.05))%1-.5)*7)[:,None]; layers.append((np.array([150,138,118])*(gr*ring)[...,None]*.92).clip(0,255).astype(np.uint8)); at[('palm',1)]=len(layers)-1
while len(layers)<8: layers.append(layers[-1])
sh=np.vstack([np.hstack(layers[:4]),np.hstack(layers[4:8])]); b=cv2.imencode('.webp',sh[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,62])[1]; open(S+'bark-l.webp','wb').write(b); print('bark',len(layers),len(b)//1024,'KB')
# shapes
rng=np.random.default_rng(2); head={'kinds':{}}; blob=b''
def add(a):
    global blob; blob+=b'\0'*(-len(blob)%4); at0=len(blob); blob+=a.tobytes(); return at0
def packw(parts,name):
    V=np.concatenate([o['v'] for o in parts]); N=np.concatenate([o['n'] for o in parts]); U=np.concatenate([o['uv'] for o in parts]); La=np.concatenate([np.full(len(o['v']),at[(name,o['layer'])]) for o in parts])
    # every triangle's place on the bark is brought near nought, so that small numbers are enough
    T=U.reshape(-1,3,2); T=T-np.floor(T.min(1,keepdims=True)); U=T.reshape(-1,2)
    row=np.zeros(len(V),dtype=[('p','<i2',3),('l','<u2'),('n','i1',4),('u','<u2',2)]); row['p']=np.round(V*20000).clip(-32767,32767); row['l']=La; row['n'][:,:3]=np.round(N*127).clip(-127,127); row['u']=np.round(U*4096).clip(0,65535); u,ix=np.unique(row,return_inverse=True); ix=ix.reshape(-1).astype('<u2'); assert len(u)<65536; return dict(corners=len(u),faces=len(ix)//3,at=add(u),ix=add(ix))
for r,k in enumerate(K):
    c=cr[k]; n=len(c['cen']); row=np.zeros(n,dtype=[('c','<i2',3),('r','<u2'),('o','i1',3),('s','u1'),('p','u1',4)]); row['c']=np.round(c['cen']*20000); row['r']=np.round(c['rad']*40000).clip(0,65535); row['o']=np.round(c['out']*127); row['s']=np.round((c['see']/np.percentile(c['see'],97)).clip(0,1)*255); row['p'][:,0]=rng.integers(0,8,n)+r*8; row['p'][:,1]=rng.integers(0,256,n); row['p'][:,2]=rng.integers(0,2,n)*255; row['p'][:,3]=rng.integers(0,256,n)
    # in an order that thins evenly: any first share of them is a sparser crown of the same shape
    row=row[rng.permutation(n)]; head['kinds'][k]=dict(n=n,at=add(row),wood=packw(wood[k],k))
fr=palm['made']<.5; V=palm['v'][fr]; N=palm['n'][fr]; U=palm['uv'][fr].copy(); U[:,0]=U[:,0]*.5; U[:,1]=(1024+U[:,1]*512)/1536; row=np.zeros(len(V),dtype=[('p','<i2',3),('l','<u2'),('n','i1',4),('u','<u2',2)]); row['p']=np.round(V*20000).clip(-32767,32767); row['l']=np.round(palm['tone'][fr]*255); row['n'][:,:3]=np.round(N*127).clip(-127,127); row['u']=np.round(U*65535).clip(0,65535); u,ix=np.unique(row,return_inverse=True); ix=ix.reshape(-1).astype('<u2'); t=~fr; uvt=palm['uv'][t].copy()
head['kinds']['palm']=dict(n=0,at=0,fronds=dict(corners=len(u),faces=len(ix)//3,at=add(u),ix=add(ix)),wood=packw([dict(v=palm['v'][t],n=palm['n'][t],uv=uvt,layer=1)],'palm'))
h=json.dumps(head,separators=(',',':')).encode(); h+=b' '*(-len(h)%4); out=struct.pack('<I',len(h))+h+blob; open(S+'crowns.bin','wb').write(out); import gzip; print('shapes',len(out)//1024,'KB, packed',len(gzip.compress(out,9))//1024,'KB'); print({k:(v['n'],v['wood']['faces'],v['wood']['corners']) for k,v in head['kinds'].items()})
pv=srgb(col[...,:3]*col[...,3:]+np.array([.45,.5,.55])*(1-col[...,3:])); cv2.imwrite('look-crowns.jpg',cv2.resize((pv*255).clip(0,255).astype(np.uint8)[...,::-1],(1400,1050),interpolation=cv2.INTER_AREA),[1,85])
