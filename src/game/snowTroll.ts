import type {Player} from '../core/types';
import {damage,stats} from '../core/formulas';
import {regionOf,type EncounterPlan} from '../saga/regions';

/** The fight with the Snow Troll: a separate mode that is never written into the save (see Battle.startTroll). */
export const TROLL_MODE='yule',TROLL_ID='snow_troll';
/**
 * He is as strong as the hero who came: the same fair fight for a newcomer and a veteran, and a purchase cannot make
 * it easier. `blows` — how many ordinary hits of the hero he takes, `bite` — share of the hero's health in one hit.
 */
export const trollRules={blows:105,bite:.13,seconds:90} as const;
export function trollPlan(p:Player):EncounterPlan{
 const s=stats(p),pierced=damage(1000,s.defense,p.stage,1)/1000,def=0;
 const blow=damage(s.attack,def,p.stage,1)*(1+Math.min(1,s.crit)*(s.critDamage-1))*s.aspd;
 return {
  units:[{id:TROLL_ID,hp:Math.max(60,Math.round(blow*trollRules.blows)),atk:Math.max(1,s.hp*trollRules.bite/Math.max(.02,pierced)),def,title:'Снежный Тролль'}],
  boss:true,finale:false,timer:trollRules.seconds,title:'Снежный Тролль',hint:'Он украл праздник! Срывайте броски ударом меча.',role:'Полночь 2027',
  region:regionOf(p.stage),bossName:'Снежный Тролль',
 };
}
export const trollShout:Record<number,string|undefined>={2:'МЕШОК ПОДАРКОВ!',3:'ПОСЛЕДНИЙ БРОСОК!'};
export const trollShot=(phase:number)=>phase===1?'snow':'gift';

const wraps=[['#2f9e58','#ffd23f'],['#7a48e0','#ffe27a'],['#d92b2b','#fff3d6'],['#2380dd','#ffd23f']] as const;
/** A flying present, or a snowball in the first phase. The canvas is already moved to its place. */
export function drawThrown(c:CanvasRenderingContext2D,kind:string,age:number,key:number){
 if(kind==='snow'){
  c.fillStyle='#d9f3ff';c.strokeStyle='#3d6f9f';c.lineWidth=3;c.beginPath();c.arc(0,0,19,0,Math.PI*2);c.fill();c.stroke();
  c.fillStyle='#fff';c.beginPath();c.arc(-5,-6,8,0,Math.PI*2);c.fill();return;
 }
 const [paper,ribbon]=wraps[Math.abs(key)%wraps.length];
 c.rotate(-age*9);c.lineWidth=3.5;c.lineJoin='round';c.strokeStyle='#26120a';
 c.fillStyle=paper;c.fillRect(-20,-18,40,36);c.strokeRect(-20,-18,40,36);
 c.fillStyle='#ffffff40';c.fillRect(-18,-16,12,32);
 c.fillStyle=ribbon;c.fillRect(-5,-18,10,36);c.fillRect(-20,-5,40,10);
 for(const side of [-1,1]){c.beginPath();c.ellipse(side*8,-24,9,6,side*.5,0,Math.PI*2);c.fill();c.stroke()}
}
/** The blizzard he brings along: thick at first, thin and red-lit at the end. */
export function paintBlizzard(c:CanvasRenderingContext2D,clock:number,phase:number,quality:number,reduced:boolean){
 if(phase===3){
  const glow=c.createRadialGradient(560,520,40,560,520,520);glow.addColorStop(0,'#ff5a3c33');glow.addColorStop(1,'#ff5a3c00');
  c.fillStyle=glow;c.fillRect(0,0,864,940);
 }
 if(reduced)return;
 c.save();c.fillStyle='#fff';
 const flakes=Math.round((phase===1?64:phase===2?40:26)*Math.max(.4,quality));
 for(let i=0;i<flakes;i++){
  const near=(i%4)/3,speed=170+190*near,drift=(clock*speed+i*173.7)%1000,fall=(clock*(70+80*near)+i*97.3)%900;
  c.globalAlpha=.4+.5*near;c.beginPath();c.arc(930-drift,20+(fall+30*Math.sin(clock*1.7+i))%900,1.8+3.6*near,0,Math.PI*2);c.fill();
 }
 c.restore();
}
/** Midnight over the village: painted on the scenery, under the fighters, so they stay bright. */
export function paintMidnight(c:CanvasRenderingContext2D,clock:number,reduced:boolean){
 c.save();c.globalCompositeOperation='multiply';
 const night=c.createLinearGradient(0,60,0,940);night.addColorStop(0,'#24317c');night.addColorStop(.45,'#5c6cc0');night.addColorStop(1,'#a9b7ec');
 c.fillStyle=night;c.fillRect(0,0,864,940);c.restore();
 c.save();c.fillStyle='#fff8d8';
 for(let i=0;i<34;i++){const x=(i*241.3)%864,y=66+(i*97.7)%190;c.globalAlpha=reduced?.6:.35+.45*Math.abs(Math.sin(clock*1.3+i*1.9));c.beginPath();c.arc(x,y,1.2+(i%3)*.7,0,Math.PI*2);c.fill()}
 c.restore();
}
export interface TrollWord {text:string;life:number;max:number;color:string}
/** One big comic word over the scene: the new phase, the victory or the escape. */
export function paintTrollWord(c:CanvasRenderingContext2D,word:TrollWord|undefined,reduced:boolean){
 if(!word||word.life<=0)return;
 const age=word.max-word.life,pop=reduced?1:age<.22?.55+age/.22*.6:age<.34?1.15-(age-.22)/.12*.15:1;
 c.save();c.globalAlpha=Math.min(1,word.life*3);c.translate(410,350);c.rotate(-.045);c.scale(pop,pop);
 c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';let size=58;c.font=`900 ${size}px system-ui`;
 const width=c.measureText(word.text).width;if(width>440){size=Math.floor(size*440/width);c.font=`900 ${size}px system-ui`}
 c.lineWidth=16;c.strokeStyle='#1c0f2e';c.strokeText(word.text,0,0);c.lineWidth=7;c.strokeStyle='#ffffff';c.strokeText(word.text,0,0);
 c.fillStyle=word.color;c.fillText(word.text,0,0);c.restore();
}
