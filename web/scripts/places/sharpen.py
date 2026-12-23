"""Sharper ground from several real passes. Shift-and-add on a finer grid, then undo the camera's known blur. No learned model, nothing invented."""
from .maps import *
import cv2, datetime as dt, concurrent.futures as cf
from numpy.fft import fft2,ifft2,fftfreq
B=('red','green','blue')
def load(site,days,d,crs,b,w,h):
    return np.stack([v.read(days[d],k,crs,b,w,h,Resampling.nearest) for k in B])/10000
def shift_of(a,bm):
    """Sub-dot shift between two pictures, from their edges."""
    g=lambda x:cv2.Sobel(x,cv2.CV_32F,1,0)+1j*cv2.Sobel(x,cv2.CV_32F,0,1)
    A,Bm=g(cv2.GaussianBlur(a,(0,0),.8)),g(cv2.GaussianBlur(bm,(0,0),.8)); win=np.outer(np.hanning(a.shape[0]),np.hanning(a.shape[1]))
    F=fft2(A*win)*np.conj(fft2(Bm*win)); F/=np.abs(F)+1e-9
    H,W=a.shape; up=16; fy,fx=np.meshgrid(fftfreq(H),fftfreq(W),indexing='ij'); lp=np.exp(-((fx**2+fy**2)/(2*.18**2))); F=F*lp
    best=None
    for step,rng in ((.25,1.5),(.05,.3)):
        c=best[1:] if best else (0,0); best=None
        for dy in np.arange(c[0]-rng,c[0]+rng+1e-6,step):
            for dx in np.arange(c[1]-rng,c[1]+rng+1e-6,step):
                val=np.real((F*np.exp(2j*np.pi*(fy*dy+fx*dx))).sum())
                if best is None or val>best[0]: best=(val,dy,dx)
    return best[1],best[2]   # move bm by (dy,dx) to lie on a
def mtf(f,nyq=.27):
    """The camera's blur at f cycles per 10 m dot, a Gaussian through ESA's published figure at half a cycle."""
    s=-np.log(nyq)/.25; return np.exp(-s*f**2)
def fuse(stack,shifts,scale,wts,lam=.012):
    """All passes explained by one sharper picture: solved in frequency space, dot area and blur included."""
    n,H,W=len(stack),stack[0].shape[1],stack[0].shape[2]; HH,WW=H*scale,W*scale
    out=[]
    fy=fftfreq(HH)*scale; fx=fftfreq(WW)*scale     # cycles per 10 m dot
    FY,FX=np.meshgrid(fy,fx,indexing='ij'); R=np.hypot(FX,FY); K=mtf(R)
    reg=lam*(1+ (R/.5)**2*3)
    for c in range(3):
        # put each pass on the fine grid at its own shift (its dots as impulses), least squares by iteration
        x=np.mean([cv2.warpAffine(s[c],np.float32([[scale,0,(sh[1]+.5)*scale-.5],[0,scale,(sh[0]+.5)*scale-.5]]),(WW,HH),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT) for s,sh in zip(stack,shifts)],0).astype(np.float64)
        ph=[np.exp(-2j*np.pi*(FY*sh[0]+FX*sh[1])) for sh in shifts]
        ref=x.copy()
        for it in range(28):
            X=fft2(x); G=np.zeros_like(X)
            for s,p,w in zip(stack,ph,wts):
                y=np.real(ifft2(X*K*np.conj(p)))                     # as this pass would see it
                lo=y.reshape(H,scale,W,scale).mean((1,3))            # its own dots
                e=np.repeat(np.repeat(s[c]-lo,scale,0),scale,1)
                G+=w*fft2(e)*K*p
            x=x+1.7*np.real(ifft2((G/sum(wts)-reg*0.10*(R**2)*X)))
            x=np.clip(x,0,None)
        out.append(x)
    return np.stack(out)
def tone(a,veils=None):
    o=[]
    for i,x in enumerate(a):
        veil=np.percentile(x[x>0],.5) if veils is None else veils[i]; o.append((np.clip((x-veil+.012)/.27,0,1)**(1/1.85)*255+.5).astype(np.uint8))
    return np.dstack(o)
def passes(site,newest,back=90,most=8,maxbad=.02):
    crs,b=v.frame(site); end=dt.date.fromisoformat(newest); days=v.find(site,end-dt.timedelta(days=back),end)
    def sc(d):
        try: return v.bad_share(days[d],crs,b),d
        except Exception: return 9,d
    with cf.ThreadPoolExecutor(6) as ex: r=sorted(ex.map(sc,days),key=lambda t:t[1],reverse=True)
    return crs,b,days,[d for q,d in r if q<=maxbad][:most]
