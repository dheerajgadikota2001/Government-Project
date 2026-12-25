"""Turns scanned stones into maps: for every direction from a stone's middle, how far its face lies, which way it looks and how light it is there. A ball whose points are
drawn out by the first map is then that stone, at any number of points.   bvenv/bin/python bake.py"""
import bpy,glob,os,pathlib,numpy as np
from PIL import Image
from mathutils import Vector
from mathutils.bvhtree import BVHTree
W=pathlib.Path(__file__).resolve().parents[4]; C=W/'.cache/places/shared/stones'; C.mkdir(parents=True,exist_ok=True); os.chdir(C)
M='../ph/models'; NAMES=['namaqualand_boulders_01','namaqualand_rocks_01','namaqualand_stones_01','rock_07','rock_09','stone_01']
S=256; res={}
def dirs(S):
    # the way up lies in the middle of the square, the way down along its rim
    p=(np.stack(np.meshgrid(np.arange(S),np.arange(S)),-1)+.5)/S*2-1; x,y=p[...,0],p[...,1]; z=1-abs(x)-abs(y); t=np.maximum(-z,0); x=x-np.sign(x)*t; y=y-np.sign(y)*t; d=np.stack([x,y,z],-1); return d/np.linalg.norm(d,axis=-1,keepdims=True)
D=dirs(S)
for f in [f'{M}/{n}/{n}.gltf' for n in NAMES]:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f); n=pathlib.Path(f).parent.name
    pic=np.asarray(Image.open(glob.glob(f"{M}/{n}/textures/*diff*")[0]).convert("RGB")).astype(np.float32)/255; pic=np.where(pic<.04045,pic/12.92,((pic+.055)/1.055)**2.4)
    for o in bpy.data.objects:
        if o.type!='MESH': continue
        me=o.data; me.calc_loop_triangles(); M=np.array(o.matrix_world); v=np.array([p.co for p in me.vertices])@M[:3,:3].T; tri=np.array([t.vertices for t in me.loop_triangles]); lo=np.array([t.loops for t in me.loop_triangles]); uv=np.array([u.uv for u in me.uv_layers.active.data]); 
        # lying on its broad side, the longest way along x
        c=(v.min(0)+v.max(0))/2; w=v-c; e=np.linalg.svd(w-w.mean(0),full_matrices=False)[2]; w=w@e.T; w[:,1]*=np.sign(np.linalg.det(e)); c=(w.min(0)+w.max(0))/2; w-=c; r0=abs(w[:,0]).max(); w/=r0
        fn=np.cross(w[tri[:,1]]-w[tri[:,0]],w[tri[:,2]]-w[tri[:,0]]); vn=np.zeros_like(w); [np.add.at(vn,tri[:,k],fn) for k in range(3)]; vn/=np.maximum(np.linalg.norm(vn,axis=1,keepdims=True),1e-9)
        T=BVHTree.FromPolygons([Vector(p) for p in w],[tuple(map(int,t)) for t in tri]); R=np.ones((S,S),np.float32)*.4; N=D.copy().astype(np.float32); A=np.ones((S,S,3),np.float32)*.3; miss=0
        for y in range(S):
            for x in range(S):
                d=Vector(D[y,x]); h,nn,i,_=T.ray_cast(d*3,-d,3.2)
                if h is None: miss+=1; continue
                t=tri[i]; a,b,q=w[t]; p=np.array(h); v0,v1,v2=b-a,q-a,p-a; d00,d01,d11,d20,d21=v0@v0,v0@v1,v1@v1,v2@v0,v2@v1; den=d00*d11-d01*d01 or 1e-12; k1=(d11*d20-d01*d21)/den; k2=(d00*d21-d01*d20)/den; k0=1-k1-k2
                R[y,x]=np.linalg.norm(p); m=k0*vn[t[0]]+k1*vn[t[1]]+k2*vn[t[2]]; N[y,x]=m/max(np.linalg.norm(m),1e-9); u=k0*uv[lo[i,0]]+k1*uv[lo[i,1]]+k2*uv[lo[i,2]]; A[y,x]=pic[int((1-u[1])%1*pic.shape[0])%pic.shape[0],int(u[0]%1*pic.shape[1])%pic.shape[1]]
        res[o.name]=dict(R=R,N=N,A=A); up=D[...,2]>-.2
        print(o.name,'miss',miss,'reach',np.round(np.percentile(R[up],[1,50,99]),2),'outward',round(float((N*D).sum(-1)[up].min()),2),'colour',np.round(np.median(A[up],0),3),flush=True)
np.save('stones.npy',res,allow_pickle=True)
