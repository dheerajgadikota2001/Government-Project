"""Lays the four strips of grass out on one sheet, with their colour brought to one common shade that the satellite's colour can tint."""
import os, pathlib
WORK = pathlib.Path(__file__).resolve().parents[3] / '.cache' / 'places' / 'shared'; WORK.mkdir(parents=True, exist_ok=True); os.chdir(WORK)      # everything below is kept there
import OpenEXR,numpy as np,cv2,io
from PIL import Image
cells=[]
for k in range(8):
    a=OpenEXR.File(f'trees/b_grass/clump_{k:04d}.exr').channels()['RGBA'].pixels.astype(np.float32); al=np.clip(a[...,3],0,1); rgb=a[...,:3]/np.maximum(al,1e-3)[...,None]
    # the scan's blades go nearly black at their tips; dry grass goes pale there
    y=np.linspace(1,0,a.shape[0],dtype=np.float32)[:,None,None]; lum=(rgb@np.array([.3,.55,.15],np.float32))[...,None]; straw=np.array([1.28,1.06,.62],np.float32)*np.maximum(lum,.05)*1.25; t=np.clip((y-.18)/.5,0,1)*.85; rgb=rgb*(1-t)+straw*t
    w=(al>.3).astype(np.float32); m=(rgb*w[...,None]).sum((0,1))/w.sum(); rgb*=(np.array([.105,.105,.050],np.float32)/m)**np.float32(.75)*.98
    q=rgb*w[...,None]; ww=w.copy()
    for s in (1.5,5,20,60):
        B=cv2.GaussianBlur(w,(0,0),s); ok=(ww<.5)&(B>.002); q=np.where(ok[...,None],cv2.GaussianBlur(rgb*w[...,None],(0,0),s)/np.maximum(B,1e-5)[...,None],q); ww=np.where(ok,1,ww)
    cells.append(np.dstack([q,al]))
S=np.vstack([np.hstack(cells[:4]),np.hstack(cells[4:])]); s=np.clip(S[...,:3],0,1); s=np.where(s<.0031308,s*12.92,1.055*np.maximum(s,1e-6)**(1/2.4)-.055); im=(np.dstack([s,S[...,3]])*255+.5).astype(np.uint8)
for tag,size in (('l',(1536,768)),('s',(768,384))):
    o=io.BytesIO(); Image.fromarray(cv2.resize(im,size,interpolation=cv2.INTER_AREA)).save(o,'WEBP',quality=48,alpha_quality=30,method=6,exact=True); open(f'shared/grass-{tag}.webp','wb').write(o.getvalue()); print('grass',tag,len(o.getvalue())//1024,'KB')
a=im[...,3:]/255; cv2.imwrite('look-grass.jpg',cv2.resize((im[...,:3]*a+np.array([170,145,110])*(1-a)).astype(np.uint8)[...,::-1],(1400,700),interpolation=cv2.INTER_AREA))
