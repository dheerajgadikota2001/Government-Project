"""The wood of the scanned trees, thinned out for a chip (run with Blender's python): trunk and the thicker boughs of each, with their own bark."""
import sys,os,json,pathlib,numpy as np,bpy
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1])); import gl
W=pathlib.Path(__file__).resolve().parents[4]; C=W/'.cache/places/shared/crowns'; C.mkdir(parents=True,exist_ok=True); os.chdir(C)
JOBS=[('broad','jacaranda_tree','',[('trunk',900),('branches',1500)]),('airy','tree_small_02','',[('trunk',700),('branches',900)]),('old','island_tree_01','',[('island_tree_01',1000),('branches',700)]),('bush','searsia_lucida','_a_',[('searsia_lucida',420)])]
res={}
for name,model,pick,want in JOBS:
    parts=[o for o in gl.load(model) if pick in o['node']]; allv=np.concatenate([o['v'] for o in parts]); lo,hi=allv.min(0),allv.max(0); foot=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]) if name=='bush' else np.array([0,max(lo[1],0),0]); H=hi[1]-max(lo[1],0) if name!='bush' else hi[1]-lo[1]; out=[]
    for layer,(mat,tris) in enumerate(want):
        o=[p for p in parts if p['material'].endswith(mat)][0]; v=((o['v']-foot)/H).astype(np.float64); t=o['t']
        key,inv=np.unique(np.round(v*4e5).astype(np.int64),axis=0,return_inverse=True); inv=inv.reshape(-1); lab=gl.pieces(inv[t],len(key))[inv[t[:,0]]]; u,lab=np.unique(lab,return_inverse=True)
        if len(u)>1:
            # boughs only: by how long and thick each piece is
            tri=v[t]; a=np.bincount(lab,np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)/2); mx=np.full((len(u),3),-9.); mn=np.full((len(u),3),9.)
            for j in range(3): np.maximum.at(mx[:,j],lab,tri.max(1)[:,j]); np.minimum.at(mn[:,j],lab,tri.min(1)[:,j])
            long=np.linalg.norm(mx-mn,axis=1); thick=a/np.maximum(long,1e-6)/3.14; score=long*thick**1.3; keep=np.argsort(-score)[:max(12,min(len(u),tris//22))]; t=t[np.isin(lab,keep)]; print(name,mat,'pieces kept',len(keep),'of',len(u),'length',np.round(np.percentile(long[keep],[10,50,90]),3),'thick',np.round(np.percentile(thick[keep],[10,50,90]),4))
        used,ix=np.unique(t,return_inverse=True); t2=ix.reshape(-1,3); vv=v[used]; uvs=o['uv'][used]
        # welded, so that thinning does not tear it along its seams
        k2,inv2=np.unique(np.round(vv*4e5).astype(np.int64),axis=0,return_inverse=True); inv2=inv2.reshape(-1); first=np.zeros(len(k2),int); first[inv2]=np.arange(len(inv2)); me=bpy.data.meshes.new('w'); tt=inv2[t2]; good=(tt[:,0]!=tt[:,1])&(tt[:,1]!=tt[:,2])&(tt[:,0]!=tt[:,2]); tt=tt[good]; t2=t2[good]
        me.from_pydata(vv[first].tolist(),[],tt.tolist()); uvl=me.uv_layers.new(name='u'); uvl.data.foreach_set('uv',uvs[t2].reshape(-1).astype(np.float32)); me.validate(); ob=bpy.data.objects.new('w',me); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active=ob
        for r in range(4):
            n=len(me.polygons)
            if n<=tris*1.05: break
            m=ob.modifiers.new('d','DECIMATE'); m.ratio=max(tris/n,.02) if r<3 else tris/n; m.use_collapse_triangulate=True; bpy.ops.object.modifier_apply(modifier=m.name)
        n=len(me.polygons); me.calc_loop_triangles(); L=np.zeros(n*3,int); me.loop_triangles.foreach_get('loops',L); V=np.zeros(n*3,int); me.loop_triangles.foreach_get('vertices',V); co=np.zeros(len(me.vertices)*3); me.vertices.foreach_get('co',co); no=np.zeros(len(me.vertices)*3); me.vertices.foreach_get('normal',no); U=np.zeros(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',U)
        out.append(dict(layer=layer,v=co.reshape(-1,3)[V].astype(np.float32),n=no.reshape(-1,3)[V].astype(np.float32),uv=U.reshape(-1,2)[L].astype(np.float32),pic=o['pic'])); print(name,mat,'triangles',n,'uv',U.min().round(2),U.max().round(2),flush=True)
    res[name]=out
np.save('wood.npy',res,allow_pickle=True)
