// A plain way to photograph a leafy twig: every triangle seen straight on, the nearest wins. gcc -O3 -march=native -ffast-math -shared -fPIC ras.c -o ras.so -lm
#include <math.h>
void ras(int nt,const float*v,const float*uv,const float*nn,const unsigned char*tex,int tw,int th,int S,float*z,float*col,float*nor,int clear){
  for(int t=0;t<nt;t++){ const float*a=v+t*9,*b=a+3,*c=a+6; float d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]); if(fabsf(d)<1e-9f)continue; float i=1/d;
    int x0=floorf(fminf(a[0],fminf(b[0],c[0]))),x1=ceilf(fmaxf(a[0],fmaxf(b[0],c[0]))),y0=floorf(fminf(a[1],fminf(b[1],c[1]))),y1=ceilf(fmaxf(a[1],fmaxf(b[1],c[1])));
    if(x0<0)x0=0; if(y0<0)y0=0; if(x1>S-1)x1=S-1; if(y1>S-1)y1=S-1; const float*u=uv+t*6,*m=nn+t*9;
    for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){ float px=x+.5f,py=y+.5f,w1=((px-a[0])*(c[1]-a[1])-(py-a[1])*(c[0]-a[0]))*i,w2=((b[0]-a[0])*(py-a[1])-(b[1]-a[1])*(px-a[0]))*i,w0=1-w1-w2;
      if(w0<0||w1<0||w2<0)continue; float q=w0*a[2]+w1*b[2]+w2*c[2]; int k=y*S+x; if(q<=z[k])continue;
      float uu=w0*u[0]+w1*u[2]+w2*u[4],vv=w0*u[1]+w1*u[3]+w2*u[5]; uu-=floorf(uu); vv-=floorf(vv); int tx=(int)(uu*tw)%tw,ty=(int)(vv*th)%th; const unsigned char*p=tex+(ty*tw+tx)*3; if(p[0]+p[1]+p[2]<clear)continue; z[k]=q;
      for(int j=0;j<3;j++){ float s=p[j]/255.f; col[k*3+j]=s<=.04045f?s/12.92f:powf((s+.055f)/1.055f,2.4f); }
      float n0=w0*m[0]+w1*m[3]+w2*m[6],n1=w0*m[1]+w1*m[4]+w2*m[7],n2=w0*m[2]+w1*m[5]+w2*m[8]; float s=n2<0?-1:1; nor[k*3]=n0*s; nor[k*3+1]=n1*s; nor[k*3+2]=n2*s; } } }
