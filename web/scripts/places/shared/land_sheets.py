"""Puts the squares of land_tiles.py on their sheets, twelve kinds to a sheet: tidied of what lay about on that land when it was photographed, and with most of the
camera's own colour taken out."""
import numpy as np,cv2,os,pathlib
C=pathlib.Path(__file__).resolve().parents[3]/'.cache/places/shared'; os.chdir(C)
N=['dry','scrub','grass','heath','crop','stubble','plough','bare','spoil','wood','sand','dry']
enc=lambda x: np.where(x<=.0031308,x*12.92,1.055*np.power(np.maximum(x,1e-9),1/2.4)-.055)
# what does not belong on open land: a blue sheet, pipes, a ring of concrete. Each is covered with ground from right beside it: x, y, half width, half height, where the ground comes from
FOREIGN={'bare-m':[(109,325,11,11,-30,14),(194,293,30,18,-70,40),(439,423,30,20,-80,-10),(44,446,16,16,40,30),(180,322,24,26,60,40),(436,446,28,18,-90,20)],'sand-m':[(246,161,18,18,50,-30)]}
KEEP={'scrub':.42,'grass':.42,'heath':.42,'crop':.45,'stubble':.6,'plough':.6,'wood':.45}
def tidy(t,n,mid):
    H,W=t.shape[:2]
    def cover(t,x,y,w,h,dx,dy):
        yy,xx=np.mgrid[0:H,0:W]; d=lambda a,b: np.minimum(np.abs(a-b),W-np.abs(a-b)); f=3.0
        m=np.clip((w+f-d(xx,x))/f,0,1)*np.clip((h+f-d(yy,y))/f,0,1); m=(m*m*(3-2*m))[...,None]; return t*(1-m)+np.roll(np.roll(t,-dy,0),-dx,1)*m
    for a in FOREIGN.get(n+mid,[]): t=cover(t,*a)
    # paint and plastic are far bluer than any soil round them
    if n=='bare' and not mid: t=1+(t-1)*.6            # graded ground: its strips are there, but faint
    b=t[...,2]/np.maximum(t[...,0],1e-3); m=((b>1.45)&(t.mean(2)>.35)).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((2,2),np.uint8)); m=cv2.dilate(m,np.ones((5,5),np.uint8))
    if n in('dry','bare','spoil','sand','plough','stubble') and m.any(): e=(enc(np.clip(t/3,0,1))*255+.5).astype(np.uint8); e=cv2.inpaint(e,m,4,cv2.INPAINT_TELEA).astype(np.float32)/255; q=np.where(e<=.04045,e/12.92,((e+.055)/1.055)**2.4)*3; t=np.where(m[...,None]>0,q,t)
    # a drone's small camera makes leaves violet and stones pink: the light and dark is kept, most of that colour is not
    L=t@np.array([.3,.55,.15],np.float32); k=KEEP.get(n,.7)*np.where(t[...,1]<(t[...,0]+t[...,2])/2,.45,1.); return (L[...,None]+(t-L[...,None])*k[...,None]).astype(np.float32)
def sheet(size,mid=''):
    out=np.zeros((3*size,4*size,3),np.uint8)
    for i,n in enumerate(N):
        t=tidy(np.load(f'tiles/{n}{mid}.npy').astype(np.float32),n,mid); t=np.clip(t/3,0,1)
        if size!=len(t): t=cv2.resize(t,(size,size),interpolation=cv2.INTER_AREA)
        y,x=divmod(i,4); out[y*size:(y+1)*size,x*size:(x+1)*size]=(enc(t)*255+.5).astype(np.uint8)
    return out
# half a metre to a dot is enough for the wide squares: what is finer comes from the near ones, and at 25 cm nobody could tell the difference for four times the bytes
for f,s,m,q in (('land',512,'',68),('land-s',256,'',68),('near-l',512,'-m',72),('near-s',256,'-m',72)):
    im=sheet(s,m); b=cv2.imencode('.webp',im[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,q])[1]; open(f'shared/{f}.webp','wb').write(b); print(f,q,len(b)//1024,'KB')
