import math,os,sys
from multiprocessing import Pool
from PIL import Image,ImageFilter,ImageEnhance,ImageDraw
V=os.path.dirname(os.path.abspath(__file__));W,H=1080,1920
# name, first frame, frames, caption, caption start frame, crop keys (frame,cx,top,width), impacts
SEG=[('goose',2,60,'hook',-6,[(0,560,250,1040),(8,560,250,1040),(34,900,250,1000),(60,860,280,1060)],[33]),
('crowd',0,60,'crowd',3,[(0,800,300,1160),(60,830,330,1040)],[10,35]),
('loot',0,60,'loot',3,[(0,720,0,1440),(22,720,0,1440),(60,720,40,1370)],[24]),
('capy',0,75,'capy',3,[(0,840,260,1180),(30,860,330,1040),(75,850,290,1130)],[30,37]),
('dragon1',0,60,'thor',3,[(0,800,300,1200),(26,880,320,1040),(60,850,300,1120)],[25]),
('dragon2',0,75,'lord',3,[(0,860,320,1040),(20,900,330,1000),(75,760,230,1300)],[10,20])]
END=90
F=[]
for si,s in enumerate(SEG):
  for n in range(s[2]):F.append((si,n))
for n in range(END):F.append((-1,n))
OV={}
def ov(k):
  if k not in OV:OV[k]=Image.open(f'{V}/ov/{k}.png').convert('RGBA')
  return OV[k]
def ease(t):return t*t*(3-2*t)
def cam(keys,n):
  for a,b in zip(keys,keys[1:]):
    if n<=b[0]:
      t=ease((n-a[0])/max(1,b[0]-a[0]));return [a[i]+(b[i]-a[i])*t for i in (1,2,3)]
  return keys[-1][1:]
def shade():
  if 'sh' not in OV:
    g=Image.new('L',(1,H));g.putdata([int(150*max(0,1-y/620)) for y in range(H)]);im=Image.new('RGBA',(W,H),(6,12,30,0));im.putalpha(g.resize((W,H)));OV['sh']=im
  return OV['sh']
def pop(im,k,n):
  o=ov(k)
  if n<0:return
  sc=1 if n>=6 else [1.55,1.3,1.1,.95,.98,1.01][n];al=1 if n>=2 else .6
  if sc!=1:
    w,h=int(W*sc),int(H*sc);r=o.resize((w,h),Image.BILINEAR);cx,cy=540,350;x=int(cx*sc-cx);y=int(cy*sc-cy)
    o=Image.new('RGBA',(W,H));o.paste(r,(-x,-y))
  if al<1:o=o.copy();o.putalpha(o.getchannel('A').point(lambda v:int(v*al)))
  im.alpha_composite(o)
def frame(i):
  si,n=F[i]
  if si>=0:
    name,first,cnt,cap,cs,keys,hits=SEG[si]
    src=Image.open(f'{V}/cut/{name}/{first+n:04d}.jpg').convert('RGB')
    cx,top,w=cam(keys,n);h=w*16/9;amp=0;fl=0
    for k in hits:
      if 0<=n-k<9:amp=max(amp,16*(1-(n-k)/9))
      if 0<=n-k<3:fl=max(fl,[.34,.18,.08][n-k])
    w2=w*(1-amp/600);h2=w2*16/9
    x=cx-w2/2+amp*math.sin(n*2.7);y=top+(h-h2)/2+amp*math.cos(n*3.1)
    x=min(max(x,0),1440-w2);y=min(max(y,0),2560-h2)
    im=src.resize((W,H),Image.LANCZOS,box=(x,y,x+w2,y+h2)).filter(ImageFilter.UnsharpMask(1.2,45,2)).convert('RGBA')
    if n<2 and i>0:fl=max(fl,[.55,.25][n])
    if fl:im.alpha_composite(Image.new('RGBA',(W,H),(255,250,235,int(255*fl))))
    if name=='loot' and 14<=n<34:  # the finger tap
      d=Image.new('RGBA',(W,H));dr=ImageDraw.Draw(d);s=W/w2;bx,by=(720-x)*s,(1412-y)*s
      if n<24:r=70-(n-14)*3;dr.ellipse((bx-r,by-r,bx+r,by+r),fill=(255,255,255,120),outline=(255,255,255,230),width=6)
      else:r=40+(n-24)*16;a=int(230*(1-(n-24)/10));dr.ellipse((bx-r,by-r,bx+r,by+r),outline=(255,240,180,a),width=9)
      im.alpha_composite(d)
    im.alpha_composite(shade());pop(im,cap,n-cs)
    if name!='goose':im.alpha_composite(ov('bug2'))
  else:
    src=Image.open(f'{V}/cut/dragon2/0074.jpg').convert('RGB').resize((W,H),Image.LANCZOS,box=(110-n*.6,230,1410+n*.6*0,230+1300*16/9))
    im=ImageEnhance.Brightness(src.filter(ImageFilter.GaussianBlur(16))).enhance(.48).convert('RGBA')
    o=ov('end')
    if n<7:
      sc=[1.4,1.22,1.08,.97,.98,1,1.01][n];r=o.resize((int(W*sc),int(H*sc)),Image.BILINEAR);t=Image.new('RGBA',(W,H));t.paste(r,(int(540-540*sc),int(800-800*sc)));o=t
    im.alpha_composite(o)
    if n<3:im.alpha_composite(Image.new('RGBA',(W,H),(255,250,235,int(255*[.8,.45,.18][n]))))
  im.convert('RGB').save(f'{V}/seq/{i:04d}.png',compress_level=1)
if __name__=='__main__':
  with Pool(4) as p:p.map(frame,range(*map(int,sys.argv[1:3])) if len(sys.argv)>2 else range(len(F)),chunksize=6)
  print(len(F),len(F)/30)
