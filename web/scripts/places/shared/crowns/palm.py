"""A coconut palm for close by: the same palm as scripts/places/shared/palm.py, each frond a bent strip in two halves with its leaflets on a picture."""
import numpy as np,cv2,random,math,os,pathlib
W=pathlib.Path(__file__).resolve().parents[4]; C=W/'.cache/places/shared/crowns'; C.mkdir(parents=True,exist_ok=True); os.chdir(C)
def palm(seed=3):
    rnd=random.Random(seed); H=11.5; path=lambda f: np.array([1.5*f**1.8,.35*math.sin(f*2.1),H*f]); top=path(1); F=[]            # Blender's axes: z up; turned to y up at the end
    for n in range(32):
        az=n*2.39996+rnd.uniform(-.2,.2); young=n/32; rise=math.radians(-38+112*young+rnd.uniform(-7,7)); L=rnd.uniform(4.2,5.2)*(1-.25*max(0,young-.75)*4*.5); droop=rnd.uniform(1.0,1.5)*(1.15-.5*young)
        d0=np.array([math.cos(az),math.sin(az),0]); side=np.array([-math.sin(az),math.cos(az),0]); p=top+[0,0,.1]; ang=rise; S=46; tone=rnd.random()*.5+(.5 if young<.12 else 0); rows=[]
        for i in range(S+1):
            f=i/S; dirn=d0*math.cos(ang)+np.array([0,0,1])*math.sin(ang); up=-np.cross(dirn,side); up/=np.linalg.norm(up); ll=(.95*math.sin(min(1,max(0,f-.06)*1.35)*math.pi*.92+.12)+.12)*L/4.8
            if i%6==0 or i==S: rows.append((p.copy(),dirn.copy(),side.copy(),up.copy(),f))
            p=p+dirn*(L/S); ang-=droop/S*(.5+1.3*f)
        F.append((rows,tone,rnd.random(),L))
        for i in range(S):
            if i/S>.10:
                for _ in (0,1,2,3): [rnd.uniform(0,1) for _ in range(2)]; [rnd.uniform(0,.25) for _ in range(3)]
    V,N,U,T,M=[],[],[],[],[]
    def tri(a,b,c,na,nb,nc,ua,ub,uc,t,m): V.extend([a,b,c]); N.extend([na,nb,nc]); U.extend([ua,ub,uc]); T.extend([t]*3); M.extend([m]*3)
    for rows,tone,pickr,L in F:
        k=int(pickr*2)
        for sgn in (-1,1):
            q=[]
            for p,d,s,u,f in rows:
                # the two halves of a frond hang from its rib like a roof, more so towards the tip
                fall=.45+.45*f; w=.98*L/4.8; o=s*sgn*math.cos(fall)*w-u*math.sin(fall)*w+d*(.30*w); n=(u*math.cos(fall)+s*sgn*math.sin(fall)); q.append((p,p+o,n,f))
            for a,b in zip(q[:-1],q[1:]):
                v0,v1=(k*.5+.25,k*.5+(.02 if sgn<0 else .48)); tri(a[0],a[1],b[1],a[2],a[2],b[2],(a[3],v0),(a[3],v1),(b[3],v1),tone,0); tri(a[0],b[1],b[0],a[2],b[2],b[2],(a[3],v0),(b[3],v1),(b[3],v0),tone,0)
    R,Mn=14,10
    for i in range(R):
        f0,f1=i/R,(i+1)/R; r=lambda f: .17-.05*f+.16*math.exp(-f*22)
        for j in range(Mn):
            a0,a1=2*math.pi*j/Mn,2*math.pi*(j+1)/Mn; e=lambda f,a: path(f)+np.array([math.cos(a)*r(f),math.sin(a)*r(f),0]); n=lambda a: np.array([math.cos(a),math.sin(a),0.])
            A,B,C,D=e(f0,a0),e(f0,a1),e(f1,a1),e(f1,a0); u0,u1,w0,w1=j/Mn,(j+1)/Mn,f0*H/1.2,f1*H/1.2
            tri(A,B,C,n(a0),n(a1),n(a1),(u0,w0),(u1,w0),(u1,w1),0,1); tri(A,C,D,n(a0),n(a1),n(a0),(u0,w0),(u1,w1),(u0,w1),0,1)
    y=lambda a: np.stack([a[:,0],a[:,2],-a[:,1]],1); V,N=y(np.array(V)),y(np.array(N)); Hh=V[:,1].max(); return dict(v=(V/Hh).astype(np.float32),n=(N/np.linalg.norm(N,axis=1,keepdims=True)).astype(np.float32),uv=np.array(U,np.float32),tone=np.array(T,np.float32),made=np.array(M,np.float32),H=Hh)
def fronds(W=1024,Hh=512,SS=4):
    """Two fronds laid flat, root to tip along the picture: leaflet by leaflet."""
    im=np.zeros((Hh*SS//2,W*SS//2,4),np.float32); k=SS//2; w,h=W*k,Hh*k; rnd=random.Random(8); col=np.zeros((h,w,3),np.float32); al=np.zeros((h,w),np.float32); nor=np.zeros((h,w),np.float32)
    for fr in range(2):
        cy=(fr*.5+.25)*h; half=.23*h
        for sgn in (-1,1):
            n=118
            for i in range(n):
                f=.07+.925*i/n; tt=(f-.06)/.945; ll=.10+.95*max(0,math.sin(math.pi*(tt**.78)*.90+.16))**.85; x0=f*w; tw=rnd.uniform(-.06,.06); lean=.30+.5*f+tw; x1=x0+ll*lean*half*1.6; y1=cy+sgn*ll*half; bend=rnd.uniform(-.05,.05)*w*.2; wd=rnd.uniform(.8,1.15)*w*.0042*(1.05-.45*f); t=rnd.random()
                P=[]
                for q in np.linspace(0,1,9): x=x0+(x1-x0)*q+bend*math.sin(q*math.pi)*.25+q*q*ll*half*.18; yy=cy+(y1-cy)*q; ww=wd*(1-q**2.2)*(.55+1.4*min(q,.35)); P.append((x,yy,ww))
                poly=np.array([(x-ww,yy) for x,yy,ww in P]+[(x+ww,yy) for x,yy,ww in P[::-1]]); c0=np.array([.052,.098,.022])*(1-t*.35)+np.array([.11,.145,.045])*t*.35; dry=1 if rnd.random()<.05 else 0
                if dry: c0=np.array([.19,.14,.07])
                for part,sh in ((slice(None),1.),):
                    cv2.fillPoly(col,[np.round(poly*16).astype(np.int32)],[float(v) for v in c0*sh],cv2.LINE_8,4); cv2.fillPoly(al,[np.round(poly*16).astype(np.int32)],1.,cv2.LINE_8,4)
                rib=np.array([(x,yy) for x,yy,_ in P[:-1]]); cv2.polylines(col,[np.round(rib*16).astype(np.int32)],False,[float(v) for v in c0*1.7+.01],max(1,k//2),cv2.LINE_AA,4)
        rw=lambda f: h*.0075*(1-f)+h*.0012; stem=np.array([(0,cy-rw(0)*1.6),(w*.5,cy-rw(.5)),(w*.995,cy-1),(w*.995,cy+1),(w*.5,cy+rw(.5)),(0,cy+rw(0)*1.6)]); cv2.fillPoly(col,[np.round(stem*16).astype(np.int32)],[.17,.17,.055],cv2.LINE_AA,4); cv2.fillPoly(al,[np.round(stem*16).astype(np.int32)],1.,cv2.LINE_AA,4)
    d=lambda x: cv2.resize(x,(W,Hh),interpolation=cv2.INTER_AREA); a=d(al); return d(col*al[...,None])/np.maximum(a,1e-3)[...,None],a
if __name__=='__main__':
    p=palm(); print('palm triangles',len(p['v'])//3,p['H']); c,a=fronds(); print(c.shape,a.mean()); s=lambda c: np.where(c<.0031308,c*12.92,1.055*np.maximum(c,1e-6)**(1/2.4)-.055); cv2.imwrite('look-palm.jpg',(s(c*a[...,None]+np.array([.45,.5,.55])*(1-a[...,None]))*255).clip(0,255).astype(np.uint8)[...,::-1]); np.save('palm.npy',dict(p,pic=c,al=a),allow_pickle=True)
