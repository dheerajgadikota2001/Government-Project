import json,numpy as np,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[3]/'.cache/places/shared/ph/models'
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def load(name,root=ROOT):
    """Every part of a scanned model: its material, corners, directions, places on the picture, triangles."""
    d=root/name; g=json.loads((d/f'{name}.gltf').read_text()); B=[np.fromfile(d/b['uri'],np.uint8) for b in g['buffers']]
    def acc(i):
        a=g['accessors'][i]; v=g['bufferViews'][a['bufferView']]; t=CT[a['componentType']]; n=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',0); w=np.dtype(t).itemsize*n
        if st and st!=w: raw=np.lib.stride_tricks.as_strided(B[v['buffer']][o:],(a['count'],w),(st,1)).copy(); return raw.reshape(-1).view(t).reshape(a['count'],n)
        return B[v['buffer']][o:o+a['count']*w].view(t).reshape(a['count'],n)
    def mat(n):
        if 'matrix' in n: return np.array(n['matrix'],float).reshape(4,4).T
        M=np.eye(4); q=n.get('rotation',[0,0,0,1]); x,y,z,w=q; R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]); M[:3,:3]=R*np.array(n.get('scale',[1,1,1])); M[:3,3]=n.get('translation',[0,0,0]); return M
    out=[]
    def walk(i,P):
        n=g['nodes'][i]; M=P@mat(n)
        if 'mesh' in n:
            for p in g['meshes'][n['mesh']]['primitives']:
                A=p['attributes']; v=acc(A['POSITION'])@M[:3,:3].T+M[:3,3]; nn=acc(A['NORMAL'])@np.linalg.inv(M[:3,:3]); nn=nn/np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9)
                m=g['materials'][p['material']]; out.append(dict(node=n.get('name'),material=m['name'],mat=m,v=v.astype(np.float32),n=nn.astype(np.float32),uv=acc(A['TEXCOORD_0']).astype(np.float32),t=acc(p['indices']).reshape(-1,3).astype(np.int64)))
        for c in n.get('children',[]): walk(c,M)
    for r in g['scenes'][g.get('scene',0)]['nodes']: walk(r,np.eye(4))
    pic=lambda m,k: (lambda x: str(d/g['images'][g['textures'][x['index']]['source']]['uri']) if x else None)(m.get('pbrMetallicRoughness',{}).get(k) if k!='normalTexture' else m.get(k))
    for o in out: o['pic']=pic(o['mat'],'baseColorTexture'); o['nor']=pic(o['mat'],'normalTexture')
    return out
def pieces(t,n):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    e=np.concatenate([t[:,[0,1]],t[:,[1,2]]]); return connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),directed=False)[1]
if __name__=='__main__':
    import sys
    for name in sys.argv[1:]:
        for o in load(name):
            # corners at one place are one corner
            key=np.unique(np.round(o['v']*2e4).astype(np.int64),axis=0,return_inverse=True)[1].reshape(-1); lab=pieces(key[o['t']],key.max()+1)[key[o['t'][:,0]]]; u,c=np.unique(lab,return_counts=True)
            lo,hi=o['v'].min(0),o['v'].max(0); print(name,o['node'],o['material'],'tris',len(o['t']),'pieces',len(u),'tris a piece',int(np.median(c)),int(c.max()),'size',np.round(hi-lo,2),'uv',np.round(o['uv'].min(0),2),np.round(o['uv'].max(0),2),str(o['pic']).split('/')[-1],o['mat'].get('alphaMode'))
