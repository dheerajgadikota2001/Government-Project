"""Turns the scanned trees into crowns a chip can draw close by: some hundreds of leafy twigs, each where a bunch of the scan's own leaves is, and photographs of a few of
those bunches to show on them.   python3 bake.py"""
import sys,os,ctypes,subprocess,numpy as np,cv2,json,pathlib
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1])); import gl
HERE=pathlib.Path(__file__).resolve().parent; W=pathlib.Path(__file__).resolve().parents[4]; C=W/'.cache/places/shared/crowns'; C.mkdir(parents=True,exist_ok=True); os.chdir(C)
if not pathlib.Path('ras.so').exists(): subprocess.run(['gcc','-O3','-march=native','-ffast-math','-shared','-fPIC',str(HERE/'ras.c'),'-o','ras.so','-lm'],check=True)
from scipy.cluster.vq import kmeans2
L=ctypes.CDLL('./ras.so'); fp=ctypes.POINTER(ctypes.c_float); up=ctypes.POINTER(ctypes.c_ubyte); P=lambda a: a.ctypes.data_as(fp)
CELL,SS,PICS=256,4,8; REF=np.array([.066,.082,.038],np.float32)
KINDS=[('broad','jacaranda_tree','',640),('airy','tree_small_02','',520),('old','island_tree_01','',520),('bush','searsia_lucida','_a_',150)]
def ras(v,uv,n,tex,S,z,c,m,clear):
    v=np.ascontiguousarray(v,np.float32); uv=np.ascontiguousarray(uv,np.float32); n=np.ascontiguousarray(n,np.float32); L.ras(len(v),P(v),P(uv),P(n),tex.ctypes.data_as(up),tex.shape[1],tex.shape[0],S,P(z),P(c),P(m),clear)
def kind(name,model,pick,N,rng):
    parts=[o for o in gl.load(model) if pick in o['node']]; allv=np.concatenate([o['v'] for o in parts]); lo,hi=allv.min(0),allv.max(0)
    foot=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]) if name=='bush' else np.array([0,max(lo[1],0),0]); H=hi[1]-max(lo[1],0) if name!='bush' else hi[1]-lo[1]
    for o in parts: o['v']=((o['v']-foot)/H).astype(np.float32); o['tex']=np.ascontiguousarray(cv2.imread(o['pic'])[...,::-1]); o['leaf']='leaves' in o['material'] or 'twigs' in o['material']
    leaf=[]                                                                   # every leaf of the scan: where its middle is, and how large it is
    for k,o in enumerate(parts):
        if not o['leaf']: continue
        key=np.unique(np.round(o['v']*4e5).astype(np.int64),axis=0,return_inverse=True)[1].reshape(-1); lab=gl.pieces(key[o['t']],key.max()+1)[key[o['t'][:,0]]]; u,lab=np.unique(lab,return_inverse=True)
        tri=o['v'][o['t']]; a=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)/2; A=np.bincount(lab,a); C=np.stack([np.bincount(lab,a*tri.mean(1)[:,j]) for j in range(3)],1)/np.maximum(A,1e-12)[:,None]; o['lab']=lab; o['cen']=C; leaf.append((C,A))
    C=np.concatenate([c for c,_ in leaf]); A=np.concatenate([a for _,a in leaf])
    sub=rng.choice(len(C),min(len(C),40000),replace=False,p=A/A.sum()); cen,_=kmeans2(C[sub],N,iter=25,minit='++',seed=3)
    from scipy.spatial import cKDTree; T=cKDTree(cen); near=T.query(C)[1]; n=np.bincount(near,A,minlength=N); ok=n>np.percentile(n,4)
    rad=np.zeros(N); 
    for i in range(N):
        q=near==i
        if q.sum(): d=np.linalg.norm(C[q]-cen[i],axis=1); rad[i]=np.percentile(d,88)+np.sqrt(np.median(A[q]))*.9
    # how much of the sky a bunch still sees through the rest of the crown
    G=40; ext=max(abs(C[:,0]).max(),abs(C[:,2]).max())*1.02; vol=np.histogramdd(np.stack([C[:,0],C[:,1],C[:,2]],1),bins=(G,G,G),range=[(-ext,ext),(0,1.02),(-ext,ext)],weights=A)[0]; cell=np.array([2*ext/G,1.02/G,2*ext/G]); dens=vol/cell.prod()*.5
    D=[]; 
    for i in range(48): y=1-(i+.5)/48*1.35; a=i*2.399963; s=np.sqrt(max(0,1-y*y)); D.append([np.cos(a)*s,y,np.sin(a)*s])
    D=np.array(D); see=np.zeros(N)
    for d in D:
        t=np.linspace(.02,1.0,40); q=cen[:,None]+d[None,None]*t[None,:,None]; ix=np.stack([(q[...,0]+ext)/cell[0],q[...,1]/cell[1],(q[...,2]+ext)/cell[2]],-1).astype(int); inn=((ix>=0)&(ix<G)).all(-1); ix=np.clip(ix,0,G-1); dd=np.where(inn,dens[ix[...,0],ix[...,1],ix[...,2]],0); see+=np.exp(-dd.sum(1)*(t[1]-t[0]))*(1+.6*d[1])
    see/=(1+.6*D[:,1]).sum()
    mid=np.array([0,(C[:,1]*A).sum()/A.sum(),0]); out=cen-mid; out/=np.maximum(np.linalg.norm(out/np.array([ext,.5,ext]),axis=1,keepdims=True),.05)*np.array([ext,.5,ext]); out/=np.maximum(np.linalg.norm(out,axis=1,keepdims=True),1e-6)
    # photographs: bunches near the outside, full ones, each from the side it faces
    score=np.abs(rad-np.median(rad[ok]))/np.median(rad[ok])-see*1.2-(n/np.median(n)).clip(0,2)*.5; score[~ok]=9; score[np.abs(out[:,1])>.75]+=.6; order=np.argsort(score); pick2=[]
    for i in order:
        if all(np.linalg.norm(cen[i]-cen[j])>.12 for j in pick2): pick2.append(i)
        if len(pick2)==PICS: break
    S=CELL*SS; pics=[]; TR=[[(o['v'][o['t']],o['uv'][o['t']],o['n'][o['t']],o['v'][o['t']].mean(1)) for o in parts],parts]
    for i in pick2:
        f=out[i].copy(); f[1]*=.4; f/=np.linalg.norm(f); r=np.cross([0,1,0],f); r/=np.linalg.norm(r); u=np.cross(f,r); B=np.stack([r,u,f]); half=rad[i]*1.18; z=np.full(S*S,-1e9,np.float32); c=np.zeros((S*S,3),np.float32); m=np.zeros((S*S,3),np.float32); tone=1
        for (v,uv,nn,mm),o in zip(*TR):
            if o['leaf']: q=np.isin(o['lab'],np.nonzero(np.linalg.norm(o['cen']-cen[i],axis=1)<rad[i]*1.02)[0])
            else: q=np.linalg.norm(mm-cen[i],axis=1)<rad[i]*.72
            if not q.any(): continue
            w=(v[q]-cen[i])@B.T; w=np.stack([(w[...,0]/half*.5+.5)*S,(.5-w[...,1]/half*.5)*S,w[...,2]/half],-1); ras(w,uv[q],(nn[q]@B.T),o['tex'],S,z,c,m,54 if o['leaf'] else 0)
        a=(z>-1e8).astype(np.float32); depth=np.where(a>0,z,0); deep=(1.0+.42*np.clip(depth,-1,1))                 # what lies further in is a little darker
        c=(c*(a*deep)[:,None]).reshape(S,S,3); m=(m*a[:,None]).reshape(S,S,3); a=a.reshape(S,S); d=lambda x: cv2.resize(x,(CELL,CELL),interpolation=cv2.INTER_AREA)
        c,m,a=d(c),d(m),d(a); pics.append((c,m,a))
    print(name,'leaves',len(C),'bunches',int(ok.sum()),'radius',round(float(np.median(rad[ok])),4),'of height; sees sky',np.round(np.percentile(see,[5,50,95]),2),'cover',np.round([float(p[2].mean()) for p in pics],2),flush=True)
    k=np.nonzero(ok)[0]; k=k[np.argsort(-see[k])]
    return dict(cen=cen[k].astype(np.float32),rad=(rad[k]*1.18).astype(np.float32),see=see[k].astype(np.float32),out=out[k].astype(np.float32),pics=pics,H=float(H))
srgb=lambda c: np.where(c<.0031308,c*12.92,1.055*np.maximum(c,1e-6)**(1/2.4)-.055)
if __name__=='__main__':
    rng=np.random.default_rng(5); res={}
    for name,model,pick,N in KINDS: res[name]=kind(name,model,pick,N,rng)
    np.save('crowns.npy',res,allow_pickle=True)
    rows=[]
    for name,*_ in KINDS:
        cells=[]
        for c,m,a in res[name]['pics']: q=c/np.maximum(a,1e-3)[...,None]; bg=np.array([.45,.5,.55]); cells.append(srgb(np.clip(q*a[...,None]+bg*(1-a[...,None]),0,1)))
        rows.append(np.hstack(cells))
    cv2.imwrite('look-bunches.jpg',(np.vstack(rows)*255).clip(0,255).astype(np.uint8)[...,::-1],[1,90])
