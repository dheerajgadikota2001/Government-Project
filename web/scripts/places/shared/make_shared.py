"""The photographs every place shares: the grain of the ground (12 kinds), and the sky. All CC0 from Poly Haven.
Each ground photograph is turned into "how much lighter or darker than its surroundings": the colour itself always comes
from the satellite picture of the place, the photograph only lends its grain."""
import os, pathlib
WORK = pathlib.Path(__file__).resolve().parents[3] / '.cache' / 'places' / 'shared'; WORK.mkdir(parents=True, exist_ok=True); os.chdir(WORK); pathlib.Path('shared').mkdir(exist_ok=True)      # everything below is kept there
import cv2, numpy as np
T='ph/tex/'; S=512
# name, photograph, how much of its colour variation is kept, how strong its light and dark is made, metres across in the model
L=[('soil far','dirt_aerial_03',.4,.17,22),('scrub far','aerial_ground_rock',.3,.23,20),('green far','aerial_grass_rock',.16,.21,16),('rock far','rocky_terrain_03',.2,.30,70),
   ('soil near','dry_ground_rocks',.6,.26,4),('green near','forrest_ground_01',.3,.28,2.4),('rock near','rocks_ground_02',.4,.34,4),('sand near','gravelly_sand',.6,.20,2.5),
   ('concrete','concrete_layers_02',.6,.16,3.4),('rubble','rocky_trail',.6,.32,9),('tar','worn_asphalt',.3,.15,2.6),('plaster','grey_plaster_02',.4,.105,4.4)]
import glob
def lin(a): a=a.astype(np.float32)/255; return np.where(a<.04045,a/12.92,((a+.055)/1.055)**2.4)
def one(n,keep,want):
    f=[x for x in glob.glob(T+n+'_Diffuse.*')][0]; a=lin(cv2.imread(f)); ao=[x for x in glob.glob(T+n+'_AO.*')]
    if ao: a=a*(.35+.65*(cv2.imread(ao[0],0).astype(np.float32)/255))[...,None]
    a=cv2.resize(a,(S,S),interpolation=cv2.INTER_AREA); w=np.tile(a,(3,3,1)); base=cv2.GaussianBlur(w,(0,0),S/11)[S:2*S,S:2*S]; r=np.maximum(a/np.maximum(base,1e-4),1e-3)
    y=(r@np.array([.15,.55,.30],np.float32))[...,None]; c=(r/y)**keep; ly=np.log(y); ly-=np.median(ly); ly*=want/ly.std(); y=np.exp(np.clip(ly,-1.6,.75)); q=y*c; q/=q.mean((0,1),keepdims=True)
    return np.clip(q*.5,0,1)
cells=[one(n,k,w) for _,n,k,w,_ in L]
sheet=np.vstack([np.hstack(cells[i:i+4]) for i in (0,4,8)]); im=(sheet*255+.5).astype(np.uint8)
for tag,size,q in (('l',(2048,1536),38),('s',(1024,768),44)):
    b=cv2.imencode('.webp',cv2.resize(im,size,interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,q])[1]; open(f'shared/ground-{tag}.webp','wb').write(b); print('ground',tag,len(b)//1024,'KB')
cv2.imwrite('look-ground.jpg',cv2.resize(im,(1200,900),interpolation=cv2.INTER_AREA),[1,85])
up=cv2.imread('ph/sky/tm.jpg'); up=up[:up.shape[0]//2]
for tag,w,q in (('l',3072,52),('s',1536,52),('x',6144,50),('m',4096,50)):   # x and m: for a reader who has come down to the ground
    b=cv2.imencode('.webp',cv2.resize(up,(w,w//4),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,q])[1]; open(f'shared/sky-{tag}.webp','wb').write(b); print('sky',tag,len(b)//1024,'KB')
