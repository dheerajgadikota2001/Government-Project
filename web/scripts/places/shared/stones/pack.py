"""Eight of the baked stones on three sheets: how light each is, which way its face looks, and how far off that face lies."""
import numpy as np,cv2,os,pathlib
W=pathlib.Path(__file__).resolve().parents[4]; C=W/'.cache/places/shared/stones'; C.mkdir(parents=True,exist_ok=True); os.chdir(C)
r=np.load('stones.npy',allow_pickle=True).item(); P='../shared'
pick=['namaqualand_stones_01_e','namaqualand_stones_01_c','namaqualand_stones_01_b','namaqualand_rocks_02_b','namaqualand_rocks_02_d','namaqualand_rocks_02_c','namaqualand_rocks_01_b','namaqualand_stones_01_a']
S=256; pic=np.zeros((2*S,4*S,3),np.uint8); way=pic.copy(); far=np.zeros((2*64,4*64),np.uint8); x=(np.arange(S)+.5)/S*2-1; X,Y=np.meshgrid(x,x); up=(1-abs(X)-abs(Y))>-.35
for i,n in enumerate(pick):
    q=r[n]; a=q['A']; l=a@np.array([.3,.55,.15]); m=np.median(l[up]); g=l[...,None]/m; c=a/np.maximum(l[...,None],1e-4); mean=np.median(c[up],0); c=c/mean                       # only where it is lighter or darker than itself, and a trace of its own colours
    v=np.clip(g*(1+(c-1)*.45),0,2.6); y,xx=i//4*S,i%4*S; pic[y:y+S,xx:xx+S]=np.clip((v/2.6)**(1/2.2)*255,0,255); way[y:y+S,xx:xx+S]=np.clip((q['N']*.5+.5)*255+.5,0,255)
    y,xx=i//4*64,i%4*64; far[y:y+64,xx:xx+64]=np.clip(cv2.resize(q['R'],(64,64),interpolation=cv2.INTER_AREA)/1.1*255,0,255)
import os
cv2.imwrite(f'{P}/stones-l.webp',pic[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,84]); cv2.imwrite(f'{P}/stones-l-n.webp',way[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,88]); cv2.imwrite(f'{P}/stones-r.png',far,[cv2.IMWRITE_PNG_COMPRESSION,9])
for f in ('stones-l.webp','stones-l-n.webp','stones-r.png'): print(f,os.path.getsize(f'{P}/{f}')//1024,'KB')
