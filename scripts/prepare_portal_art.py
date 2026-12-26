"""New heroes of the public Playgama package only: 4x2 sheets -> atlases, portrait and registration.
Sources assets/portal-art-source/{warrior,strongman,mage}-{battle,run}.png, output assets/portal-art. The live atlases are read, never written.
Dependencies: Pillow, numpy (asset build only)."""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageFilter
ROOT=Path(__file__).resolve().parents[1]
SRC,OUT=ROOT/'assets/portal-art-source',ROOT/'assets/portal-art'
# Sheet coordinates measured on the approved drawings.
# size: body height against the usual hero. runBody: the same standing body, in pixels of the run sheet.
# tip: end of the sword. blade: a point of the weapon, with a radius where the whole head of the hammer glows. back: wing root and angle.
# head: the unchanging part of run frame 1; its shift in the other frames carries every run point and keeps the torso steady.
HEROES={
 'winged_helmet_warrior':{'file':'warrior','size':.88,'runBody':330,'head':(165,85,325,250),'runBlade':(235,287),'runBack':(195,235,.1),
  'tip':[(291,266),(742,264),(1194,264),(1542,22),(391,842),(742,711),(924,578),(1650,834)],
  'blade':[(225,284),(675,280),(1125,280),(1492,82),(325,800),(675,728),(938,630),(1580,820)],
  'back':[(192,232,0),(632,232,.04),(1076,232,-.02),(1512,240,.1),(152,680,.3),(618,678,.05),(1040,672,-.25),(1470,782,-1.3)]},
 'strongman_boulder':{'file':'strongman','size':1.06,'runBody':362,'head':(175,100,305,235),'runBlade':(296,75,66),'runBack':(175,200,.1),
  'blade':[(327,257,56),(768,257,56),(1212,257,56),(1575,97,56),(318,742,54),(768,680,56),(1018,630,54),(1460,737,46)],
  'back':[(185,225,0),(630,225,.04),(1078,225,-.02),(1560,230,.05),(175,640,.25),(635,650,.05),(1090,640,-.25),(1540,700,-1.3)]},
 'whitebeard_mage':{'file':'mage','size':.98,'runBody':340,'head':(180,55,310,240),'runBlade':(142,92),'runBack':(195,200,.1),
  'blade':[(160,95),(603,93),(1043,90),(1482,120),(140,545),(597,535),(995,535),(1392,722)],
  'back':[(195,205,0),(640,205,.04),(1080,205,-.02),(1495,240,.05),(175,655,.15),(625,650,.03),(1040,635,-.25),(1530,690,-1.3)],
  # Flat green leftovers of the removed glow: the game draws the spell and the hit itself.
  'erase':[(4,(325,575,440,700)),(6,(1180,525,1250,595))]},
}
def cells(path,erase=()):
 a=np.asarray(Image.open(path).convert('RGBA')).copy()
 for _,(x0,y0,x1,y1) in erase:
  spot=a[y0:y1,x0:x1].astype(int);a[y0:y1,x0:x1][spot[:,:,1]>np.maximum(spot[:,:,0],spot[:,:,2])*1.08]=0
 a[a[:,:,3]<24,3]=0;h,w=a.shape[:2];out=[]
 for i in range(8):
  x0,x1=round(i%4*w/4),round((i%4+1)*w/4);y0,y1=round(i//4*h/2),round((i//4+1)*h/2);cell=a[y0:y1,x0:x1];edge=cell[:,:,3]
  assert not (edge[0].any() or edge[-1].any() or edge[:,0].any() or edge[:,-1].any()),(path.name,i+1,'drawing crosses its cell')
  ys,xs=np.where(edge>0);assert len(xs)>1000,(path.name,i+1,'empty cell')
  box=[int(xs.min()),int(ys.min()),int(xs.max())+1,int(ys.max())+1]
  out.append({'image':Image.fromarray(cell).crop(box),'ground':y0+int(np.where(edge>200)[0].max())+1,'source':[x0+box[0],y0+box[1],box[2]-box[0],box[3]-box[1]]})
 return out
def shifts(path,head):
 """Offset of the head in every run frame against frame 1, by matching the drawing itself."""
 im=Image.open(path).convert('RGBA');flat=Image.new('RGBA',im.size,(128,128,128,255));flat.alpha_composite(im);g=np.asarray(flat.convert('L').filter(ImageFilter.GaussianBlur(6))).astype(float);h,w=g.shape
 x0,y0,x1,y1=head;ref=g[y0:y1,x0:x1];out=[]
 for i in range(8):
  cx,cy=round(i%4*w/4),round(i//4*h/2);best=None
  for step,span in ((4,60),(1,4)):
   mx,my=(best[1],best[2]) if best else (0,0);found=None
   for dy in range(my-span,my+span+1,step):
    for dx in range(mx-span,mx+span+1,step):
     x,y=x0+cx+dx,y0+cy+dy
     if x<0 or y<0 or x+x1-x0>w or y+y1-y0>h:continue
     e=float(np.abs(g[y:y+y1-y0:2,x:x+x1-x0:2]-ref[::2,::2]).mean())
     if found is None or e<found[0]:found=(e,dx,dy)
   best=found
  assert best[0]<40,(path.name,i+1,'head not found',best);out.append((cx+best[1],cy+best[2]))
 return out
def registration(image,down=False):
 core=np.asarray(image)[:,:,3]>200;ys,xs=np.where(core);top,bottom=int(ys.min()),int(ys.max())+1
 fx=np.where(core[max(top,bottom-max(6,int((bottom-top)*.18))):])[1]
 return [round(float(np.median(xs))+.5 if down else (float(fx.min())+float(fx.max())+1)/2,3),float(bottom)],bottom-top
def bands(image,pivot,ref):
 a=np.asarray(image)[:,:,3];step=max(1,int(ref/48));out=[]
 for y in range(0,image.height,step):
  xs=np.where(a[y:y+step]>24)[1]
  if len(xs):out.append([round((int(xs.min())-pivot[0])/ref,5),round((y-pivot[1])/ref,5),round((int(xs.max())+1-pivot[0])/ref,5),round((min(image.height,y+step)-pivot[1])/ref,5)])
 return out
def glow(points,scale):return [[*p[:2],*(round(v*scale,1) for v in p[2:])] for p in points]
def bounds(image,pivot,ref):return [-pivot[0]/ref,-pivot[1]/ref,(image.width-pivot[0])/ref,(image.height-pivot[1])/ref]
def envelope(frames):return [f(b[i] for b in frames) for i,f in enumerate((min,min,max,max))]
def pack(name,frames,scale,ref,down=(),pivots=None):
 """One shelf-packed atlas with a transparent 8px guard; ref is the standing body height after scaling."""
 x=y=8;row=0;records=[];placed=[]
 for i,f in enumerate(frames):
  im=f['image'].resize((max(1,round(f['image'].width*scale)),max(1,round(f['image'].height*scale))),Image.Resampling.LANCZOS)
  if x+im.width+8>2048:x=8;y+=row+16;row=0
  pivot=[round(v*scale,3) for v in pivots[i]] if pivots else registration(im,i in down)[0];records.append({'rect':[x,y,im.width,im.height],'pivot':pivot,'bounds':bounds(im,pivot,ref),'bands':bands(im,pivot,ref),'source':f['source']})
  placed.append((im,x,y));x+=im.width+16;row=max(row,im.height)
 atlas=Image.new('RGBA',(2048,y+row+8))
 for im,px,py in placed:atlas.alpha_composite(im,(px,py))
 atlas.save(OUT/(name+'.webp'),quality=92,method=6);return records
OUT.mkdir(exist_ok=True);result={'clips':{},'tips':{},'blades':{},'sockets':{}}
for hero,spec in HEROES.items():
 battle=cells(SRC/(spec['file']+'-battle.png'),spec.get('erase',()));stand=registration(battle[0]['image'])[1];scale=min(1,240/stand);ref=stand*scale
 frames=pack('portal-battle-'+hero,battle,scale,ref,(7,))
 portrait=battle[0]['image'];k=420/portrait.height;portrait=portrait.resize((round(portrait.width*k),420),Image.Resampling.LANCZOS);portrait.save(OUT/(hero+'.webp'),quality=92,method=6)
 pivot,pref=registration(portrait);fallback={'width':portrait.width,'height':portrait.height,'pivot':pivot,'referenceHeight':pref,'bounds':bounds(portrait,pivot,pref),'bands':bands(portrait,pivot,pref)}
 cell=ref/spec['size']*177.4/166
 result['clips'][hero]={'atlas':'portal-battle-'+hero,'referenceHeight':ref,'legacyCellHeight':cell,'frames':frames,'fallback':fallback,'envelope':envelope([f['bounds'] for f in frames]+[fallback['bounds']])}
 def local(points,frames=frames,scale=scale):return [[round((p[0]-f['source'][0])*scale,1),round((p[1]-f['source'][1])*scale,1),*p[2:]] for p,f in zip(points,frames)]
 if 'tip' in spec:result['tips'][hero]=[[round((q[0]-f['pivot'][0])/ref,3),round((q[1]-f['pivot'][1])/ref,3)] for q,f in zip(local(spec['tip']),frames)]
 result['blades'][hero]=glow(local(spec['blade']),scale);result['sockets'][hero]=local(spec['back'])
 source=SRC/(spec['file']+'-run.png');run=cells(source);moved=shifts(source,spec['head']);runScale=min(1,240/spec['runBody']);runRef=spec['runBody']*runScale
 # One ground line for each row, so the leaps leave the ground; the torso stays over the same point.
 ground=[max(f['ground'] for f in run[i//4*4:i//4*4+4]) for i in range(8)]
 middle=(run[0]['source'][0]+registration(run[0]['image'])[0][0]+spec['head'][0]*.5+spec['head'][2]*.5)/2
 pivots=[(middle+moved[i][0]-f['source'][0],ground[i]-f['source'][1]) for i,f in enumerate(run)]
 runFrames=pack('run-'+hero,run,runScale,runRef,pivots=pivots);atlas='run-'+hero
 carried=lambda p:local([(p[0]+dx,p[1]+dy,*p[2:]) for dx,dy in moved],runFrames,runScale)
 result['blades'][hero+':run']=glow(carried(spec['runBlade']),runScale);result['sockets'][hero+':run']=carried(spec['runBack']);print(hero,'run shifts',moved)
 result['clips'][hero+':run']={'atlas':atlas,'referenceHeight':runRef,'legacyCellHeight':runRef/spec['size'],'frames':runFrames,'fallback':fallback,'envelope':envelope([f['bounds'] for f in runFrames])}
# The shared live atlas keeps every goose and dog pixel; only the drawings replaced above are cleared.
live=json.loads((ROOT/'src/data/animation-frames.json').read_text());shared=np.asarray(Image.open(ROOT/'assets/animation-source/allies-packed.png').convert('RGBA')).copy();before=shared.copy()
for hero in HEROES:
 for f in live[hero]['frames']:
  x,y,w,h=f['rect'];shared[y:y+h,x:x+w]=0
for keep in ('goose_aviator','brown_white_dog'):
 for f in live[keep]['frames']:
  x,y,w,h=f['rect'];assert np.array_equal(shared[y:y+h,x:x+w],before[y:y+h,x:x+w]),(keep,'changed')
Image.fromarray(shared).save(OUT/'animation-allies.webp',quality=92,method=6)
(OUT/'portal-art.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
print('heroes',list(HEROES),{k:v for k,v in result['tips'].items()})
