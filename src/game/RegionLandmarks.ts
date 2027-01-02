/**
 * Landmarks of the five later regions: a shipyard and drakkars, glowing mushrooms and dragon pillars, mines, legion camps,
 * the fire lord's gate. Cut from the game's own pictures (scripts/art/build-region-landmarks.py). Cosmetic only: placement
 * follows the road's address, movement follows the simulation clock, so a paused game is a still picture.
 * The approved first region keeps its scenery and never asks for a file here.
 */
import frames from '../data/region-landmarks.json';
import {sceneImage,sceneImageReady} from './sceneImages';
import {contactShadow} from './WorldArt';
import {light,type LifeEnv} from './WorldLife';

export type LandmarkRegion=keyof typeof frames;
/** What a sprite does. Real events drive it: the hero's steps, danger before a boss, the peace after his defeat. */
type Motion='sail'|'glow'|'roll'|'fire'|'cloth'|'lamp';
export interface LandmarkPart {sprite:string;dx:number;height:number;flip?:boolean;motion?:Motion}
const P=(sprite:string,dx:number,height:number,motion?:Motion,flip=false):LandmarkPart=>({sprite,dx,height,motion,flip});
/** Main sights by district (five per stage, as in the region's district names); `null` keeps the approved landmark. */
const SITES:Record<LandmarkRegion,(LandmarkPart[]|null)[]>={
 harbor:[[P('ship',-190,250,'sail'),P('yard',110,330,'lamp')],null,[P('ship',-150,300,'sail',true),P('ship',150,220,'sail')],[P('yard',0,410,'lamp')],[P('ship',-170,340,'sail'),P('ship',160,290,'sail',true)]],
 forest:[null,[P('pillar',-190,330),P('moss',-70,230,'glow'),P('moss',70,260,'glow',true),P('pillar',190,330,undefined,true)],[P('moss',-180,240,'glow'),P('fungi',60,300,'glow')],[P('pillar',-210,300),P('fungi',30,420,'glow')],[P('pillar',-240,360),P('fungi',0,500,'glow'),P('pillar',240,360,undefined,true)]],
 peaks:[[P('ore',-170,150),P('vein',-40,210,'glow'),P('ore',110,190,undefined,true)],[P('entrance',-60,250,'lamp'),P('cart',150,92,'roll')],null,[P('vein',-210,250,'glow'),P('entrance',0,280,'lamp'),P('cart',190,104,'roll')],null],
 limes:[[P('camp',0,300,'cloth')],[P('column',-240,250),P('camp',60,290,'cloth')],[P('column',-150,310),P('ruin',60,150),P('column',210,270,undefined,true)],[P('camp',0,350,'cloth')],[P('column',-260,340),P('camp',0,370,'cloth'),P('column',270,340,undefined,true)]],
 ember:[[P('crystal',-170,230,'glow'),P('pyre',0,280,'fire'),P('crystal',160,270,'glow',true)],[P('crystal',-90,260,'glow'),P('crystal',90,200,'glow',true)],[P('pyre',-170,290,'fire'),P('pyre',170,290,'fire',true)],[P('pyre',-280,270,'fire'),P('throne',0,400,'fire'),P('pyre',280,270,'fire',true)],[P('throne',0,520,'fire')]],
};
/** Smaller things along the road between two sights. */
const ROAD:Record<LandmarkRegion,LandmarkPart[][]>={
 harbor:[[P('ship',0,210,'sail')],[P('ship',0,180,'sail',true)]],
 forest:[[P('moss',0,220,'glow')],[P('fungi',0,210,'glow')],[P('pillar',0,260)]],
 peaks:[[P('ore',0,130)],[P('vein',0,190,'glow')],[P('cart',0,92,'roll')]],
 limes:[[P('ruin',0,140)],[P('column',0,240)]],
 ember:[[P('crystal',0,210,'glow')],[P('pyre',0,240,'fire')]],
};
const isRegion=(id:string):id is LandmarkRegion=>id in frames;
export const siteLandmark=(region:string,index:number):LandmarkPart[]|null=>isRegion(region)?SITES[region][((index%5)+5)%5]:null;
export const roadLandmark=(region:string,index:number):LandmarkPart[]|null=>isRegion(region)?ROAD[region][Math.abs(index)%ROAD[region].length]:null;

const sheets=new Map<string,HTMLImageElement>();
/** One small picture for the region being walked. */
export function regionSheet(region:string):HTMLImageElement|undefined{
 if(!isRegion(region)||typeof Image==='undefined')return undefined;
 let sheet=sheets.get(region);
 if(!sheet){for(const key of [...sheets.keys()])if(sheets.size>1)sheets.delete(key);sheet=sceneImage('regions/'+region);sheets.set(region,sheet)}
 return sceneImageReady(sheet)?sheet:undefined;
}
const GLOW:Record<LandmarkRegion,string>={harbor:'#ffc569',forest:'#7dffd2',peaks:'#ffc27a',limes:'#ffc569',ember:'#ff8a3a'};

export function paintLandmark(c:CanvasRenderingContext2D,region:string,parts:LandmarkPart[],x:number,y:number,seed:number,e:LifeEnv,sheet:HTMLImageElement){
 if(!isRegion(region))return;
 const t=e.reduced?0:e.time,list=frames[region] as unknown as Record<string,number[]>;
 for(const [n,part] of parts.entries()){
  const [sx,sy,sw,sh]=list[part.sprite],h=part.height,w=h*sw/sh,phase=t+seed*9+n*2.3;let px=x+part.dx,py=y,tilt=0;
  if(px+w/2<-30||px-w/2>894)continue;
  const near=Math.max(0,1-Math.abs(e.heroX-e.cameraX-px)/320);
  // Rough water before a boss, a calm bay after him.
  if(part.motion==='sail'){const sea=1+e.danger*1.4-e.relief*.5;py+=Math.sin(phase*1.25)*5*sea+4;tilt=Math.sin(phase*.9)*.022*sea}
  else if(part.motion==='roll')px+=Math.sin(phase*.35)*58;
  if(part.motion!=='sail')contactShadow(c,px,py,w*.36);
  if(part.motion==='glow'){
   const color=GLOW[region],breath=.5+.5*Math.sin(phase*1.3);
   light(c,color,px,py-h*.5,h*.62,.1+breath*.1+near*.18+e.relief*.12);
  }
  c.save();c.translate(px,py);if(part.flip)c.scale(-1,1);if(tilt)c.rotate(tilt);
  c.drawImage(sheet,sx,sy,sw,sh,-w/2,-h,w,h);c.restore();
  if(part.motion==='lamp'){const flicker=.24+.05*Math.sin(phase*7)+.03*Math.sin(phase*13);light(c,'#ffb457',px-w*.08,py-h*.42,h*.34,flicker)}
  else if(part.motion==='fire'){
   const flare=.32+.08*Math.sin(phase*8)+.05*Math.sin(phase*13.7)+e.danger*.2+near*.1;
   if(part.sprite==='throne'){for(const side of [-.36,.34])light(c,'#ff9a3c',px+w*side*(part.flip?-1:1),py-h*.24,h*.22,flare);light(c,'#ffcf5a',px-w*.02,py-h*.72,h*.1,e.danger*.9)}
   else light(c,'#ff9a3c',px,py-h*.84,h*.36,flare);
  }else if(part.motion==='glow'&&!e.reduced){
   // Spores, dust or sparks rise; more of them when the hero walks past.
   const count=Math.round((2+near*4)*e.quality);
   for(let k=0;k<count;k++){const age=(t*.16+k*.29+seed)%1;light(c,GLOW[region],px+Math.sin(age*6+k*2.1)*w*.34,py-h*(.25+age*.75),4+k%3,Math.sin(age*Math.PI)*.8)}
  }else if(part.motion==='cloth'&&e.bossFree>.05){
   // Once the boss of the stage has fallen, the Viking banner comes down over the legion's sign.
   const [bx,by,bw,bh]=list.ours,drop=Math.min(1,e.bossFree),oh=h*.66,ow=oh*bw/bh;
   c.save();c.globalAlpha*=drop;c.drawImage(sheet,bx,by,bw,bh,px-ow/2,py-h*.74-(1-drop)*h*.25,ow,oh);c.restore();
  }
 }
}
