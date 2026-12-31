from PIL import Image, ImageDraw, ImageFilter
from pathlib import Path
import numpy as np
"""Step 1 of the Snow Troll: our own Moss Eater, moss turned into snow, stone into ice, vines into a fir garland."""
HERE=Path(__file__).parent;ROOT=HERE.parents[2]
im=Image.open(ROOT/'public/art/bosses/moss_eater.webp').convert('RGBA')
# wipe the big mushrooms on the back (their feet are covered by the hat and by snow)
d=np.array(im).astype(float)
W,H=im.size
m=Image.new('L',im.size,0);dr=ImageDraw.Draw(m)
dr.polygon([(240,0),(405,0),(402,68),(352,72),(346,78),(318,78),(312,72),(240,70)],fill=255)
dr.polygon([(404,45),(475,45),(476,84),(450,86),(446,100),(424,100),(420,84),(404,82)],fill=255)
dr.polygon([(195,40),(255,40),(252,84),(232,82),(200,78)],fill=255)       # twig
dr.polygon([(128,82),(190,82),(188,122),(165,130),(130,122)],fill=255)     # leaf on the brow
d[...,3]*=1-np.array(m)/255
rgb=d[...,:3]/255;mx=rgb.max(-1);mn=rgb.min(-1);c=mx-mn+1e-6
r,g,b=rgb[...,0],rgb[...,1],rgb[...,2]
h=np.where(mx==r,((g-b)/c)%6,np.where(mx==g,(b-r)/c+2,(r-g)/c+4))*60
s=c/(mx+1e-6);l=mx
yy,xx=np.mgrid[0:H,0:W]
mouth=Image.new('L',im.size,0);ImageDraw.Draw(mouth).polygon([(133,185),(150,166),(200,166),(224,190),(242,240),(236,272),(140,286),(136,262),(150,250),(146,222)],fill=255)
mouth=np.array(mouth.filter(ImageFilter.GaussianBlur(1.2)))/255
green=np.clip((s-.28)/.2,0,1)*np.clip(1-np.abs(h-72)/46,0,1)**.4
green=np.where((h>40)&(h<170),green,0)
red=((h<22)|(h>345))&(s>.55)&(l>.35)
def ramp(v,stops):
    v=np.clip(v,0,1);xs=[a for a,_ in stops]
    return np.stack([np.interp(v,xs,[q[i] for _,q in stops]) for i in range(3)],-1)
lum=.5*l+.5*(.3*r+.59*g+.11*b)
snow=ramp(lum,[(0,(.03,.08,.2)),(.15,(.11,.23,.45)),(.32,(.36,.56,.82)),(.5,(.70,.86,.98)),(.68,(.95,.985,1)),(1,(1,1,1))])
ice=ramp(lum,[(0,(.015,.04,.13)),(.18,(.09,.2,.42)),(.38,(.22,.46,.72)),(.58,(.42,.72,.92)),(.78,(.75,.93,1)),(1,(1,1,1))])
sm=np.array(Image.fromarray((s*255).astype('uint8')).filter(ImageFilter.GaussianBlur(3)))/255
hs=np.array(Image.fromarray((np.clip(h,0,120)*2).astype('uint8')).filter(ImageFilter.MedianFilter(7)))/2
v0=np.where((hs>12)&(hs<40)&(sm>.47)&(~red),255,0).astype('uint8')
v0=Image.fromarray(v0).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.GaussianBlur(1))
paths=[[(368,104),(342,122),(355,155),(330,192)],[(350,102),(392,110)],[(476,192),(512,186),(538,206),(556,240),(604,278)],[(500,168),(542,192)],[(360,272),(340,300),(298,322)],[(238,314),(302,300)],[(272,182),(314,210)],[(238,452),(262,434),(292,438),(328,470),(352,468)],[(334,488),(340,530),(382,574)],[(494,394),(530,388),(566,404),(590,440),(560,482)],[(128,360),(172,372),(202,408),(196,448)],[(102,668),(130,644),(186,644),(240,680),(272,698)],[(428,640),(460,604),(508,568)]]
pm=Image.new('L',im.size,0);pd=ImageDraw.Draw(pm)
for q in paths: pd.line(q,fill=255,width=30,joint='curve')
near=np.array(pm.filter(ImageFilter.GaussianBlur(3)))/255
ls=np.array(Image.fromarray((l*255).astype('uint8')).filter(ImageFilter.GaussianBlur(2.5)))/255
vine=np.array(v0)/255*(1-green)*np.clip(near*1.6,0,1)*np.clip((ls-.2)/.12,0,1)
out=ice*(1-green[...,None])+snow*green[...,None]
gold=ramp(lum,[(0,(.05,.12,.08)),(.3,(.08,.36,.2)),(.6,(.2,.62,.3)),(1,(.7,.95,.6))])   # rope -> fir garland
out=out*(1-vine[...,None])+gold*vine[...,None]
keep=np.maximum(mouth,0)[...,None]
out=out*(1-keep)+rgb*keep
# eyes: burning ice
eye=((xx-207)**2/22**2+(yy-147)**2/12**2<1)|((xx-137)**2/12**2+(yy-170)**2/10**2<1)
bright=eye&(g>.5)&(g>r*1.25)
out[bright]=np.stack([np.clip(g*1.1-.25,0,1),np.clip(g*1.05,0,1),np.ones_like(g)],-1)[bright]
d[...,:3]=np.clip(out,0,1)*255
Image.fromarray(d.astype('uint8'),'RGBA').save(HERE/'body.png')
