"""CrazyGames portrait cover 800x1200 from the approved Playgama portrait (1080x1920).
Heroes stay pixel for pixel in proportion; only the title is smaller and moved into the sky."""
# Run: python3 scripts/crazygames_cover_portrait.py assets/portal-covers assets/portal-covers/crazygames/cover-portrait-800x1200.jpg (needs opencv-python-headless)
import cv2,numpy as np,sys
A=sys.argv[1];OUT=sys.argv[2]
im=cv2.imread(A+'/cover-portrait.jpg').astype(np.float32);land=cv2.imread(A+'/cover-landscape.jpg').astype(np.float32)
TOP=235;H=1620
# --- cut the title out by its dark outline
box=im[10:462,110:955];g=box.max(2)
dark=(g<78).astype(np.uint8);dark=cv2.morphologyEx(dark,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
n,lab,st,_=cv2.connectedComponentsWithStats(dark);keep=np.zeros_like(dark)
for i in range(1,n):
    if st[i,4]>400: keep[lab==i]=1
ff=keep.copy();ff=cv2.copyMakeBorder(ff,1,1,1,1,cv2.BORDER_CONSTANT,value=0);m=np.zeros((ff.shape[0]+2,ff.shape[1]+2),np.uint8);cv2.floodFill(ff,m,(0,0),2)
solid=(ff[1:-1,1:-1]!=2).astype(np.uint8)
hsv=cv2.cvtColor(box.astype(np.uint8),cv2.COLOR_BGR2HSV)
sky=((hsv[...,0]>95)&(hsv[...,0]<135)&(hsv[...,1]>90)&(hsv[...,2]>110)).astype(np.uint8);sky=cv2.morphologyEx(sky,cv2.MORPH_OPEN,np.ones((5,5),np.uint8));solid[sky==1]=0
alpha=cv2.GaussianBlur(solid.astype(np.float32),(0,0),1.0)
# --- clean sky where the old title was (borrowed from the approved landscape cover)
hole=np.zeros(im.shape[:2],np.uint8);hole[10:462,110:955]=cv2.dilate(solid,np.ones((13,13),np.uint8));hole[10:462,110:955]=cv2.morphologyEx(hole[10:462,110:955],cv2.MORPH_CLOSE,np.ones((61,61),np.uint8))
hole[430:478,150:318]=cv2.dilate(hole[430:478,150:318],np.ones((21,9),np.uint8))
small=cv2.resize(im,None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA).astype(np.uint8);hs=cv2.resize(hole,(small.shape[1],small.shape[0]),interpolation=cv2.INTER_NEAREST)
fill=cv2.inpaint(small,hs,9,cv2.INPAINT_TELEA);fill=cv2.GaussianBlur(fill,(0,0),6);fill=cv2.resize(fill,(im.shape[1],im.shape[0]),interpolation=cv2.INTER_CUBIC).astype(np.float32)
# real painted sky with clouds: the right edge of the same portrait, mirrored
src=im[28:318,962:1080][:,::-1];ph,pw=300,400;sk=cv2.resize(src,(pw,int(290*pw/118)),interpolation=cv2.INTER_CUBIC)[90:90+ph]
sx,sy=175,TOP-15;w=np.zeros(im.shape[:2],np.float32);w[sy:sy+ph,sx+24:sx+pw-40]=1;w[sy:sy+ph,sx:sx+24]=1
ramp=np.clip((478-np.arange(im.shape[0]))/90,0,1).astype(np.float32)[:,None];w*=ramp;w=cv2.GaussianBlur(w,(0,0),12)[...,None]
layer=fill.copy();layer[sy:sy+ph,sx:sx+pw]=sk;fill=fill*(1-w)+layer*w
f=cv2.GaussianBlur(hole.astype(np.float32),(0,0),4)[...,None];bg=im*(1-f)+fill*f
c=bg[TOP:TOP+H].copy()
# --- smaller title
k=.72;t=cv2.resize(box,None,fx=k,fy=k,interpolation=cv2.INTER_AREA);a=cv2.resize(alpha,None,fx=k,fy=k,interpolation=cv2.INTER_AREA)[...,None]
x,y=1080-t.shape[1]-18,8
c[y:y+t.shape[0],x:x+t.shape[1]]=c[y:y+t.shape[0],x:x+t.shape[1]]*(1-a)+t*a
cv2.imwrite(OUT,cv2.resize(c,(800,1200),interpolation=cv2.INTER_AREA).clip(0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,95])
