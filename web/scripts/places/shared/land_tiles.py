"""Close looks at real land, one square per kind, that can be laid side by side without a seam. Every dot of them comes out of
open drone photographs of land in and near Andhra Pradesh. Only lighter and darker, redder and greener than its own ten metres
is kept: how light and which colour the ground is at a place is always the satellite's own word."""
import sys,cv2,numpy as np,rasterio,time,os,pathlib
from rasterio.enums import Resampling
C=pathlib.Path(__file__).resolve().parents[3]/'.cache/places/shared'; D=str(C/'drone')+'/'; (C/'tiles').mkdir(exist_ok=True); os.chdir(C)      # get.py drone brings the photographs; the squares are kept beside them
N,GSD=1024,.25                      # 256 metres
B,O=192,64                          # one piece, and how far pieces lie over each other
KINDS={
 'dry':[('kadiri',[[(1103,62),(1150,62),(1192,90),(1192,125),(1172,238),(1103,240)],[(204,118),(292,120),(302,215),(205,205)],[(1500,60),(1592,60),(1592,102),(1500,137)],[(630,165),(692,168),(690,262),(655,330),(605,335),(600,300)],[(1288,376),(1350,376),(1350,470),(1288,470)],[(1440,305),(1560,292),(1700,300),(1738,380),(1690,475),(1560,470),(1440,385)],[(2060,380),(2110,330),(2150,420),(2150,470),(2070,470)]])],
 'scrub':[('kadiri',[[(1850,12),(2170,14),(2160,60),(2060,200),(1900,222),(1850,140)],[(2165,130),(2232,130),(2235,300),(2155,300)]])],
 'grass':[('sada',[[(430,1105),(600,1060),(780,1075),(785,1330),(640,1335),(450,1185)],[(30,170),(100,170),(170,420),(180,520),(120,440),(30,300)]])],
 'heath':[('raichur25',[[(560,785),(660,760),(780,765),(800,800),(745,880),(740,960),(795,1060),(560,1045)]])],
 'bare':[('sada',[[(512,606),(532,606),(534,735),(514,735)],[(552,560),(592,575),(596,700),(590,830),(574,880),(552,880)],[(522,330),(598,330),(592,470),(560,480),(528,470)],[(553,885),(578,890),(574,940),(553,940)]])],
 'spoil':[('sada',[[(653,626),(690,640),(694,664),(660,668),(655,650)],[(652,676),(666,684),(672,700),(664,714),(658,705)],[(652,716),(672,706),(686,714),(700,712),(706,730),(690,734),(664,730),(652,726)],[(650,806),(672,798),(713,798),(713,835),(700,838),(686,848),(678,836),(660,838)],[(700,840),(738,840),(738,822),(750,822),(758,836),(758,850),(744,856),(730,866),(724,874),(700,878),(672,868),(668,862),(686,848)]])],
 'wood':[('parigi',[[(70,30),(198,46),(196,138),(160,150),(150,208),(78,205),(76,112),(62,60)]])],
 'sand':[('kadiri',[[(1245,300),(1300,300),(1300,440),(1240,440)],[(1000,300),(1100,290),(1150,340),(1050,370),(980,360)]])],
}
# Sown land has rows, and in one field they all run one way. So each of these comes from single fields, turned until the rows lie level (roughly how far is said here; the rest is measured).
# The model turns the square to the direction of each plot (scripts/places/look.py, plots).
ROWS={
 'crop':[('raichur25',[(111,920),(166,909),(166,969),(111,973)],-7)],
 'stubble':[('raichur24',[(144,1234.5),(179,1234.5),(191,1255),(127,1255)],0),('raichur24',[(41,1143),(83,1141),(92,1161),(27,1164)],0)],
 'plough':[('raichur24',[(265,365),(309,364),(310,404),(277,405),(277,392),(265,388)],90)],
}
def level(n,poly,turn):
    """One field, turned so that its rows run from left to right."""
    from rasterio.windows import Window
    P=np.array(poly,float); c=(P.min(0)+P.max(0))/2; R=np.hypot(*(P.max(0)-P.min(0)))/2+3; fine=GSD/2 if GSD>.1 else GSD; k=int(2*R/fine)
    with rasterio.open(D+n+'.tif') as d:
        g=d.res[1]*110600 if d.crs.is_geographic else d.res[0]; a=d.read([1,2,3],window=Window(int((c[0]-R)/g),int((c[1]-R)/g),int(2*R/g),int(2*R/g)),out_shape=(3,k,k),resampling=Resampling.average,boundless=True,fill_value=0).transpose(1,2,0)
    m=np.zeros((k,k),np.uint8); cv2.fillPoly(m,[np.round((P-c+R)/fine).astype(np.int32)],1); m[a.max(2)<4]=0
    def at(deg,size,scale):
        M=cv2.getRotationMatrix2D((k/2-.5,k/2-.5),deg,scale); M[:,2]+=size/2-k/2; return cv2.warpAffine(a,M,(size,size),flags=cv2.INTER_AREA if scale<1 else cv2.INTER_LINEAR),cv2.warpAffine(m,M,(size,size),flags=cv2.INTER_NEAREST)
    def rows(deg):                     # how much the lines of the picture differ from each other: most, where the rows lie level
        b,q=at(deg,k//2,.5); v=b.mean(2).astype(np.float32); w=q.sum(1); u=(v*q).sum(1)/np.maximum(w,1); u=u[w>.45*w.max()]; return float((u-cv2.GaussianBlur(u[:,None],(0,0),4/fine/2)[:,0]).std())
    best=max(np.arange(turn-9,turn+9.01,.5),key=rows); best=max(np.arange(best-.5,best+.51,.1),key=rows); size=int(2*R/GSD); s=fine/GSD
    b,q=at(best,size,s); print('  ',n,poly[0],'turned by',round(float(best),1),flush=True); return b,cv2.erode(q,np.ones((3,3),np.uint8))
def photo(n,polys):
    with rasterio.open(D+n+'.tif') as d:
        r=d.res[1]*110600 if d.crs.is_geographic else d.res[0]; g=r if n!='raichur25' and n!='raichur24' else r
        # the size of one dot in metres, as grid.py works it out
        P=np.concatenate([np.array(p,float) for p in polys]); x0,y0=np.maximum(P.min(0)-4,0); x1,y1=P.max(0)+4
        from rasterio.windows import Window
        w,h=int((x1-x0)/GSD),int((y1-y0)/GSD); a=d.read([1,2,3],window=Window(int(x0/g),int(y0/g),int((x1-x0)/g),int((y1-y0)/g)),out_shape=(3,h,w),resampling=Resampling.average,boundless=True,fill_value=0).transpose(1,2,0)
    m=np.zeros((h,w),np.uint8)
    for p in polys: cv2.fillPoly(m,[np.round((np.array(p,float)-(x0,y0))/GSD).astype(np.int32)],1)
    m[(a.max(2)<4)]=0; return a,m
# the same land from closer by: 32 metres across, six centimetres to a dot
MID={
 'dry':[('kadiri',[[(1103,62),(1150,62),(1192,90),(1192,125),(1172,238),(1103,240)]])],
 'scrub':[('kadiri',[[(1850,12),(2170,14),(2160,60),(2060,200),(1900,222),(1850,140)]])],
 'grass':[('raichur25',[[(884,885),(962,885),(962,985),(884,985)]])],
 'heath':[('raichur25',[[(560,785),(660,760),(780,765),(745,880),(740,960),(700,1040),(560,1045)]])],
 'bare':[('parigi',[[(231,28),(256,33),(254,42),(238,43)],[(26,121),(46,121),(46,149),(30,150)]]),('kadiri',[[(1262,318),(1298,300),(1300,345),(1262,352)],[(1130,318),(1165,322),(1160,345),(1105,350)]])],
 'spoil':[('sada',[[(653,626),(690,640),(694,664),(660,668),(655,650)],[(652,716),(672,706),(686,714),(700,712),(706,730),(690,734),(664,730),(652,726)],[(650,806),(672,798),(713,798),(713,835),(700,838),(686,848),(678,836),(660,838)],[(700,840),(738,840),(738,822),(750,822),(758,836),(758,850),(744,856),(730,866),(724,874),(700,878),(672,868),(668,862),(686,848)]])],
 'wood':[('solar',[[(24,80),(68,80),(68,150),(24,150)]])],
 'sand':[('kadiri',[[(1245,300),(1300,300),(1300,440),(1240,440)]])],
}
MOST={'dry':30,'scrub':40,'grass':60,'heath':40,'stubble':12,'plough':12,'bare':25,'spoil':6,'crop':40}      # square metres
def lone(f,m,most):
    """Takes trees and large bushes out of what may be used: those grow on the land by themselves, with a height and a shadow."""
    g=cv2.GaussianBlur(f,(0,0),1.2); l=g@np.array([.3,.55,.15],np.float32); d=((l<.62)&(g[...,1]>g[...,0]*.98)).astype(np.uint8); n,lab,st,_=cv2.connectedComponentsWithStats(d,connectivity=8)
    big=np.isin(lab,np.nonzero(st[:,4]*GSD*GSD>most)[0][1:]) if n>1 else np.zeros_like(d,bool); return m*(cv2.dilate(big.astype(np.uint8),np.ones((9,9)))==0)
lin=lambda a: np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def flat(a,m,s):
    """Each dot against the average of its own surroundings, `s` metres to a side, colour by colour."""
    x=lin(a.astype(np.float32)/255).astype(np.float32); k=m.astype(np.float32); g=lambda z:cv2.GaussianBlur(z,(0,0),s/GSD)
    w=np.maximum(g(k),1e-3); return np.clip(x/np.maximum(np.dstack([g(x[...,i]*k)/w for i in range(3)]),.004),0,4)
def cut(e):
    """The path of least difference through an overlap, from top to bottom: where the seam goes."""
    c=e.copy()
    for i in range(1,len(c)): p=np.pad(c[i-1],1,constant_values=1e9); c[i]+=np.minimum(np.minimum(p[:-2],p[1:-1]),p[2:])
    j=int(c[-1].argmin()); out=np.zeros(len(c),int); out[-1]=j
    for i in range(len(c)-2,-1,-1): lo=max(0,j-1); j=lo+int(c[i,lo:j+2].argmin()); out[i]=j
    return out
def quilt(srcs,seed=3):
    rng=np.random.default_rng(seed); out=np.zeros((N,N,3),np.float32); have=np.zeros((N,N),np.float32); st=B-O; H=2
    small=[(cv2.resize(np.log(np.maximum(s,.05)),None,fx=1/H,fy=1/H,interpolation=cv2.INTER_AREA),cv2.erode(np.pad(m,((0,1),(0,1))),np.ones((B,B),np.uint8),anchor=(0,0),borderValue=0)[:-1,:-1]) for s,m in srcs]
    used=[np.zeros(m.shape,np.float32) for _,m in srcs]
    share=lambda u: (lambda c: ((c[B:,B:]-c[:-B,B:]-c[B:,:-B]+c[:-B,:-B])/B/B)[::H,::H])(cv2.integral(np.pad(u,((0,B-1),(0,B-1)))).astype(np.float32))
    cnt=[share(u) for u in used]
    idx=lambda y:np.arange(y,y+B)%N
    for y in range(0,N,st):
        for x in range(0,N,st):
            iy,ix=idx(y),idx(x); old=out[np.ix_(iy,ix)]; h=have[np.ix_(iy,ix)]; best=[]
            # every spot of the photograph is used as often as every other: the ones used least come first
            low=min(float(cnt[i][ok[::H,::H]>0].min()) for i,(s_,ok) in enumerate(small) if (ok>0).any())
            for i,((s,ok),(full,m)) in enumerate(zip(small,srcs)):
                ys,xs=np.nonzero((ok[::H,::H]>0)&(cnt[i]<=low+.22))
                if not len(ys): continue
                if h.max()>0:
                    t=cv2.resize(np.log(np.maximum(old,.05)),(B//H,B//H),interpolation=cv2.INTER_AREA); hm=cv2.resize(h,(B//H,B//H),interpolation=cv2.INTER_AREA); hm=np.repeat((hm>.5).astype(np.float32)[...,None],3,2)
                    r=cv2.matchTemplate(s,t,cv2.TM_SQDIFF,mask=hm); q=(ys<r.shape[0])&(xs<r.shape[1]); ys,xs=ys[q],xs[q]; v=r[ys,xs]/hm.sum()
                else: v=rng.random(len(ys))
                o=np.argsort(v)[:40]; best+=[(float(v[k]),i,int(ys[k])*H,int(xs[k])*H) for k in o]
            best.sort(); lim=best[0][0]+abs(best[0][0])*.05+1e-6; pick=[b for b in best if b[0]<=lim][:8]; _,i,sy,sx=pick[rng.integers(len(pick))]
            new=srcs[i][0][sy:sy+B,sx:sx+B]; used[i][sy+O//2:sy+B-O//2,sx+O//2:sx+B-O//2]+=1; cnt[i]=share(used[i])
            k=np.ones((B,B),np.float32); e=((np.log(np.maximum(new,.05))-np.log(np.maximum(old,.05)))**2).sum(2)
            lay=lambda side: h[:,:O].min()>.5 if side=='l' else h[:,-O:].min()>.5 if side=='r' else h[:O].min()>.5 if side=='t' else h[-O:].min()>.5
            if lay('l'): c=cut(e[:,:O]); k*=(np.arange(B)[None]>=c[:,None])
            if lay('r'): c=cut(e[:,-O:]); k*=(np.arange(B)[None]<=(B-O+c)[:,None])
            if lay('t'): c=cut(e[:O].T); k*=(np.arange(B)[:,None]>=c[None])
            if lay('b'): c=cut(e[-O:].T); k*=(np.arange(B)[:,None]<=(B-O+c)[None])
            k[h<.5]=1; k=cv2.GaussianBlur(k,(0,0),1.3); k[h<.5]=1
            out[np.ix_(iy,ix)]=old*(1-k[...,None])+new*k[...,None]; have[np.ix_(iy,ix)]=1
    return out
def even(t,s):
    """The square once more against its own surroundings, round the seam: laid out a hundred times it must show no pattern."""
    p=int(4*s/GSD); w=cv2.copyMakeBorder(t,p,p,p,p,cv2.BORDER_WRAP); return t/np.maximum(cv2.GaussianBlur(w,(0,0),s/GSD)[p:-p,p:-p],.05)
def main(names,mid):
    global N,GSD,B,O
    for name in names:
        t0=time.time(); srcs=[]; GSD=.0625 if mid else .25; N=512 if mid else 1024; wide=1.3 if mid else 13.0
        B,O=(60,28) if name=='spoil' and not mid else (128,64) if mid or name in('dry','spoil','wood','sand','bare') else (192,64)
        if name in ROWS: B,O=(128,64) if mid else (64,32); wide=1.3 if mid else 4.5      # tighter: rows stay, and what differs from one end of the field to the other goes
        for n,polys in [(n,[p]) for n,ps in (MID if mid else KINDS).get(name,[]) for p in ps] or [(n,(p,turn)) for n,p,turn in ROWS[name]]:
            a,m=level(n,*polys) if name in ROWS else photo(n,polys); f=flat(a,m,wide); srcs.append((f,lone(f,m,1.2 if mid else MOST[name]).astype(np.uint8) if name in MOST and name not in ROWS else m))
        srcs=[(f,m) for f,m in srcs if m.shape[0]>B and m.shape[1]>B]
        print(name,'free',[int(cv2.erode(np.pad(m,1),np.ones((B,B),np.uint8)).sum()) for _,m in srcs],flush=True); t=even(quilt(srcs),wide*1.2); np.save(f'tiles/{name}{"-m" if mid else ""}.npy',t.astype(np.float16)); mean=np.array([.30,.24,.17])*.62
        show=np.clip(t*mean,0,1); show=np.where(show<=.0031308,show*12.92,1.055*show**(1/2.4)-.055); cv2.imwrite(f'tiles/{name}{"-m" if mid else ""}.jpg',(show[...,::-1]*255).astype(np.uint8),[1,90])
        print(name,round(time.time()-t0),'s', 'spread',np.round(t.std((0,1)),3),flush=True)
if __name__=='__main__':
    mid=sys.argv[1]=='mid'; main(sys.argv[2:] or list(MID if mid else KINDS)+list(ROWS),mid)
