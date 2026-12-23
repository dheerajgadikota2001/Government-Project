"""Real map layers for one window of land: buildings and roads (Overture), tree heights (Meta/WRI), building heights (Google 2.5D)."""
import os,sys,json,math,time,pickle,urllib.error,urllib.request,pathlib
HERE=pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0,str(HERE))
import make_space_views as v   # first: it points the map reader at this machine's certificates
import numpy as np, rasterio
from rasterio.warp import reproject,Resampling,transform
from rasterio.transform import from_bounds,Affine
from rasterio.crs import CRS
WEB=HERE.parent
C=WEB/'.cache'/'places'; C.mkdir(parents=True,exist_ok=True)
SITES={s['slug']:dict(slug=s['slug'],centre=tuple(s['centre']),width_m=s['width_m'],project=s['project']) for s in json.loads((WEB/'data-inputs'/'space_sites.json').read_text(encoding='utf-8'))['sites']}
def qk(lon,lat,z):
    x=int((lon+180)/360*2**z); s=math.sin(math.radians(lat)); y=int((0.5-math.log((1+s)/(1-s))/(4*math.pi))*2**z); q=''
    for i in range(z,0,-1): m=1<<(i-1); q+=str((1 if x&m else 0)+(2 if y&m else 0))
    return q
def corners(crs,b):
    lo,la=transform(crs,'EPSG:4326',[b[0],b[2],b[2],b[0]],[b[1],b[1],b[3],b[3]]); return min(lo),min(la),max(lo),max(la)
def chm(crs,b,w,h,how=Resampling.average):
    """Tree height in metres."""
    x0,y0,x1,y1=corners(crs,b); T=sorted({qk(x,y,10) for x in np.linspace(x0,x1,4) for y in np.linspace(y0,y1,4)})
    out=np.zeros((h,w),np.float32); dst=from_bounds(*b,w,h)
    for q in T:
        u=f'/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/{q}.tif'
        part=np.zeros((h,w),np.float32)
        with rasterio.open(u) as s: reproject(rasterio.band(s,1),part,dst_transform=dst,dst_crs=crs,resampling=how,dst_nodata=0,src_nodata=s.nodata)
        out=np.maximum(out,part)
    return out
def manifest(zone,year=2023):
    for tok in ('39','3b'):
        f=C/f'{tok}_{zone}_{year}.json'
        if not f.exists():
            try: f.write_bytes(urllib.request.urlopen(f'https://storage.googleapis.com/open-buildings-temporal-data/v1/manifests/{tok}_EPSG_{zone}_{year}_06_30.json',timeout=60).read())
            except urllib.error.HTTPError as e:
                if e.code!=404: raise                # no answer is not the same as no buildings
                f.write_text('{}')
        d=json.loads(f.read_text())
        if d: yield d
def bheight(crs,b,w,h,year=2023):
    """(height m, presence 0..1) of buildings, from Google Open Buildings 2.5D Temporal."""
    dst=from_bounds(*b,w,h); H=np.zeros((h,w),np.float32); P=np.zeros((h,w),np.float32)
    x0,y0,x1,y1=corners(crs,b)
    for zone in sorted({32600+int((x+180)//6)+1 for x in (x0,x1)}):
        X,Y=transform('EPSG:4326',f'EPSG:{zone}',[x0,x1,x1,x0],[y0,y0,y1,y1]); bx=(min(X),min(Y),max(X),max(Y))
        for d in manifest(zone,year):
            pre=d['uriPrefix'].replace('gs://','/vsicurl/https://storage.googleapis.com/')
            for t in d['tilesets']:
                for s in t['sources']:
                    a=s['affineTransform'];n=s['dimensions']; sx0,sy1=a['translateX'],a['translateY']; sx1,sy0=sx0+n['width']*a['scaleX'],sy1+n['height']*a['scaleY']
                    if sx1<bx[0] or sx0>bx[2] or sy1<bx[1] or sy0>bx[3]: continue
                    with rasterio.open(pre+s['uris'][0]) as r:
                        names=list(r.descriptions)
                        for name,acc in (('building_height',H),('building_presence',P)):
                            k=names.index(name)+1 if name in names else {'building_height':2,'building_presence':3}[name]
                            part=np.zeros((h,w),np.float32); reproject(rasterio.band(r,k),part,dst_transform=dst,dst_crs=crs,resampling=Resampling.average,dst_nodata=0,src_nodata=r.nodata); np.maximum(acc,np.nan_to_num(part),out=acc)
    return H,P
REL='2026-12-16.0'                  # the Overture release the site's maps come from; a new one appears every month
_con=None
def overture(theme,typ,box,cols,where=''):
    """Overture Maps features inside a box, read straight from its open bucket."""
    global _con
    if _con is None:
        import duckdb
        _con=duckdb.connect()
        for q in ("INSTALL httpfs","LOAD httpfs","SET s3_region='us-west-2'","SET threads=3","SET memory_limit='2500MB'","SET preserve_insertion_order=false","SET http_timeout=120000"): _con.execute(q)
    q=f"SELECT {cols} FROM read_parquet('s3://overturemaps-us-west-2/release/{REL}/theme={theme}/type={typ}/*',hive_partitioning=1) WHERE bbox.xmax>={box[0]} AND bbox.xmin<={box[2]} AND bbox.ymax>={box[1]} AND bbox.ymin<={box[3]} {where}"
    return _con.execute(q).fetchall()
LAYERS=[('transportation','segment','geometry, subtype, class, names.primary, routes[1].ref, road_flags[1].values, connectors[1].at, subclass'),
   ('base','infrastructure','geometry, subtype, class, names.primary, height, surface'),('base','water','geometry, subtype, class, names.primary, is_intermittent, NULL'),('base','land_use','geometry, subtype, class, names.primary, surface, NULL'),
   ('buildings','building','geometry, height, num_floors, sources[1].dataset, class, names.primary, sources[1].confidence, sources[1].update_time')]
layer_file=lambda slug,typ: C/f'{slug}_{typ}.pkl'
def layers(slug,again=False):
    """The map of one window, kept on this computer; `again` fetches it anew."""
    s=SITES[slug]; crs,b=v.frame(s)
    for th,ty,cols in LAYERS:
        f=layer_file(slug,ty)
        if f.exists() and not again: continue
        for k in range(3):
            try: r=overture(th,ty,corners(crs,b),cols); break
            except Exception as e: err=str(e)[:160]; r=None; time.sleep(3)
        if r is None: raise SystemExit(f'{slug}: the map layer {ty} did not come: {err}')
        pickle.dump(r,open(f,'wb')); print('  map:',ty,len(r),flush=True)
