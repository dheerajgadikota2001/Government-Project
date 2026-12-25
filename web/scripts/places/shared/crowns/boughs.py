"""The boughs of the large tree, drawn anew along the scan: from every bunch of leaves the shortest way through the scanned wood back to the trunk; where ways meet, the bough is thicker."""
import sys,os,pathlib,numpy as np
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1])); import gl
W=pathlib.Path(__file__).resolve().parents[4]; C=W/'.cache/places/shared/crowns'; C.mkdir(parents=True,exist_ok=True); os.chdir(C)
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import dijkstra; from scipy.spatial import cKDTree
res=np.load('wood.npy',allow_pickle=True).item(); cr=np.load('crowns.npy',allow_pickle=True).item()['broad']; parts=gl.load('jacaranda_tree'); g=np.concatenate([o['v'] for o in parts]); fy=max(g[:,1].min(),0); H=g[:,1].max()-fy; nrm=lambda o: (o['v']-np.array([0,fy,0]))/H
b=[p for p in parts if p['material'].endswith('branches')][0]; tr=[p for p in parts if p['material'].endswith('trunk')][0]; V=nrm(b).astype(np.float64); T=nrm(tr)
key,inv=np.unique(np.round(V*4e5).astype(np.int64),axis=0,return_inverse=True); inv=inv.reshape(-1); first=np.zeros(len(key),int); first[inv]=np.arange(len(inv)); tt=inv[b['t']]; lab=gl.pieces(tt,len(key))[tt[:,0]]; u,c=np.unique(lab,return_counts=True); tt=tt[np.isin(lab,u[c>200])]; w,ix=np.unique(tt,return_inverse=True); P=V[first[w]]; F=ix.reshape(-1,3)
cell=np.floor(P/.005).astype(np.int64); k2,i2=np.unique(cell,axis=0,return_inverse=True); i2=i2.reshape(-1); cnt=np.bincount(i2); N=np.stack([np.bincount(i2,P[:,j]) for j in range(3)],1)/cnt[:,None]; E=np.concatenate([i2[F[:,[0,1]]],i2[F[:,[1,2]]],i2[F[:,[0,2]]]]); E=E[E[:,0]!=E[:,1]]; n=len(N)
lb=gl.pieces(np.concatenate([E,E[:,:1]],1),n); tk=cKDTree(T); d,_=tk.query(N); root=n; link=[]
for p in np.unique(lb): q=np.nonzero(lb==p)[0]; link.append(q[np.argmin(d[q])])
link=np.array(link); print('nodes',n,'pieces',len(link),'far from the trunk',np.round(np.percentile(d[link],[50,90,100]),3))
rows=np.concatenate([E[:,0],np.full(len(link),root)]); cols=np.concatenate([E[:,1],link]); w8=np.concatenate([np.linalg.norm(N[E[:,0]]-N[E[:,1]],axis=1),d[link]*3+.001]); G=coo_matrix((w8,(rows,cols)),(n+1,n+1)).tocsr(); G=G.minimum(G.T)+(G-G.minimum(G.T))+(G.T-G.minimum(G.T)); dist,pre=dijkstra(G,directed=False,indices=root,return_predecessors=True)
ok=np.isfinite(dist[:n]); ids=np.nonzero(ok)[0]; tn=cKDTree(N[ids]); dd,near=tn.query(cr['cen']); near=ids[near[dd<.05]]; flow=np.zeros(n+1)
for t in near:
    while t!=root and t>=0: flow[t]+=1; t=pre[t]
use=np.nonzero(flow[:n]>=2)[0]; kids={}
for t in use: kids.setdefault(pre[t],[]).append(t)
Q=np.vstack([N,[0,0,0]]); rad=lambda f: .00125*np.sqrt(f)+.0012; chains=[]
def walk(a,start):
    pts=[start,a]
    while True:
        ks=sorted(kids.get(pts[-1],[]),key=lambda t:-flow[t])
        if not ks: break
        for o in ks[1:]: walk(o,pts[-1])
        pts.append(ks[0])
    chains.append(pts)
sys.setrecursionlimit(99999)
for r in kids.get(root,[]): walk(r,r)
def simple(p,r,tol):
    keep=[0,len(p)-1]; st=[(0,len(p)-1)]
    while st:
        a,z=st.pop()
        if z-a<2: continue
        ab=p[z]-p[a]; t=np.clip(((p[a+1:z]-p[a])@ab)/max(ab@ab,1e-12),0,1); e=np.linalg.norm(p[a+1:z]-p[a]-t[:,None]*ab,axis=1); k=e.argmax()
        if e[k]>tol: k+=a+1; keep.append(k); st+=[(a,k),(k,z)]
    return np.array(sorted(keep))
vs,ns,uv=[],[],[]
for ch in sorted(chains,key=lambda c:-flow[c[1]]):
    p=Q[ch]; 
    if len(p)<4: continue
    s=p.copy(); 
    for _ in range(4): s[1:-1]=(s[:-2]+s[1:-1]*2+s[2:])/4
    long=np.linalg.norm(np.diff(s,axis=0),axis=1).sum()
    if long<.035: continue
    f=flow[ch]; k=simple(s,None,.006); q=s[k]; r=rad(f[k]); r[-1]*=.4; m=5 if f[1]>25 else 4 if f[1]>8 else 3; ring=[]; far=0; up=None
    for i in range(len(q)):
        l=q[min(i+1,len(q)-1)]-q[max(i-1,0)]; l/=np.linalg.norm(l); a=np.cross(l,[0,1,0] if up is None else up); a=a if np.linalg.norm(a)>.1 else np.cross(l,[1,0,0]); a/=np.linalg.norm(a); up=np.cross(a,l); far+=np.linalg.norm(q[i]-q[i-1]) if i else 0; ring.append([(q[i]+(np.cos(2*np.pi*j/m)*a+np.sin(2*np.pi*j/m)*up)*r[i],np.cos(2*np.pi*j/m)*a+np.sin(2*np.pi*j/m)*up,(j/m*.5,far*7)) for j in range(m+1)])
    for a,z in zip(ring[:-1],ring[1:]):
        for j in range(m):
            for x in (a[j],z[j+1],a[j+1],a[j],z[j],z[j+1]): vs.append(x[0]); ns.append(x[1]); uv.append(x[2])
print('chains',len(chains),'triangles',len(vs)//3,'thickest',rad(flow[:n].max())); res['broad'][1]=dict(layer=1,v=np.array(vs,np.float32),n=np.array(ns,np.float32),uv=np.array(uv,np.float32),pic=b['pic']); np.save('wood.npy',res,allow_pickle=True)
