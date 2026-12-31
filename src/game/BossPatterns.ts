/**
 * BossPatterns — attack scripts and ground telegraphs for boss fights.
 * Rules of the house (same as EnemyTactics): no hidden damage, no random choice, every blow is announced.
 *  - A script only redistributes the boss's ordinary attack: beat shares add up to 1 and a longer wind-up
 *    starts earlier and a series is paid back from the pause after it, so damage per cycle and cycle length stay as they were.
 *  - The next attack depends only on the phase and the number of finished attacks, and the running one is
 *    identified by its name. Both are already saved, so a reload continues the same series and saves need no new field.
 *  - Scripts run for the player in the Lair, the Dark Realm and the campaign from stage 2. The first campaign boss is
 *    only marked on the ground: his fight is confirmed by the server from the recorded taps and has no second chance.
 *  - The server confirms campaign waves by its own fight of a proof hero, not by the player's one. That fight keeps the
 *    ordinary rhythm (Battle.plainBosses), so scripts need no Edge deploy and cannot change what the server confirms.
 */
import type {Fighter} from '../core/types';
import type {Sfx} from './AudioDirector';
export type PatternKind='smash'|'flurry'|'wave'|'crush'|'drill'|'roots'|'drain'|'web'|'spores'|'breath';
/** `left` — seconds of the action still to run when the blow lands; `share` — part of the ordinary damage. */
export interface Beat {left:number;share:number}
export interface BossPattern {kind:PatternKind;ability:string;windup:number;action:number;beats:readonly Beat[];cue?:Sfx;tone?:string;/** Phase I of the Moss Eater: the blow heals him, so a stream towards him is shown. */drains?:boolean}
/** Timing of an ordinary boss attack in Battle.enemyStep. */
export const ordinary={windup:1.15,action:.28} as const;
/**
 * Rewards for playing by hand. Auto-battle breaks attacks as before but earns none of this, so its odds do not move.
 * A break adds one mark, a precise one (in the last `window` real seconds before the blow) two; three marks stagger
 * the boss: he stands open and cannot attack. Mutable only so that the simulation can compare «with» and «without».
 */
/** `blows`: one attack of each phase, in shares of the boss's attack. `safe`: the hero must be able to take them all for
 * this share of health. `before`/`after`: health the boss keeps until / once the attack of the phase has been seen. */
export const pace={blows:1+1.25+1.6*1.55,safe:.25,before:[.65,.35,.02],after:[.5,.15,0]};
export const mastery={window:.5,marks:3,precise:2,refund:1.5,/** Named blows of a realm lord come about 5 s apart, the sword recharges in 6: breaking one leaves time for the other. */named:3,stagger:2.5,/** Campaign: marks for precise answers only and no earlier sword, so that ordinary taps do not speed up the road through the stages. */campaign:1};
/** The action clock value below which Battle.counterSkill no longer breaks a blow. */
const TOO_LATE=.08;
export type Answer='none'|'break'|'precise';
/** What the sword does if it reaches the boss `lead` seconds from now. */
export function answerAt(u:Fighter,p:BossPattern|undefined,lead:number,speed=1):Answer{
 if(!p||u.hp<=0||u.windup<=0&&u.actionTime<=0)return 'none';
 const left=(u.windup>0?u.windup+p.action:u.actionTime)-lead,toBlow=left-(p.action-ordinary.action);
 if(left<=TOO_LATE||left-p.action>COUNTER_WINDOW)return 'none';
 return toBlow>TOO_LATE&&toBlow<=TOO_LATE+mastery.window*speed?'precise':'break';
}
/** The interrupt window that Battle.counterSkill has always used. */
export const COUNTER_WINDOW=.85;
const single:readonly Beat[]=[{left:0,share:1}];
const capybara={
 smash:{kind:'smash',ability:'Удар булавой',windup:1.15,action:.28,beats:single},
 flurry:{kind:'flurry',ability:'Дробь булавой',windup:1.15,action:.92,beats:[{left:.64,share:.4},{left:.32,share:.3},{left:0,share:.3}],cue:'whoosh'},
 wave:{kind:'wave',ability:'Двойной раскол',windup:1.15,action:.28,beats:single,cue:'whoosh'},
 crush:{kind:'crush',ability:'Сокрушительный замах',windup:1.6,action:.28,beats:single,cue:'growl'},
} as const satisfies Record<string,BossPattern>;
const driller={
 drill:{kind:'drill',ability:'Буровой прорыв',windup:1.15,action:.28,beats:single},
 grind:{kind:'flurry',ability:'Дробящий бур',windup:1.15,action:1,beats:[{left:.72,share:.64},{left:.48,share:.12},{left:.24,share:.12},{left:0,share:.12}],cue:'dig',tone:'#ff9a2e'},
 overheat:{kind:'crush',ability:'Перегрев бура',windup:1.6,action:.28,beats:single,cue:'growl'},
} as const satisfies Record<string,BossPattern>;
const moss={
 drain:{kind:'drain',ability:'Поглощение мха',windup:1.15,action:.28,beats:single,drains:true},
 greedy:{kind:'roots',ability:'Жадные корни',windup:1.15,action:.6,beats:[{left:.32,share:.7},{left:0,share:.3}],cue:'dig',drains:true},
 spikes:{kind:'roots',ability:'Шипы корней',windup:1.15,action:.28,beats:single,cue:'dig'},
 lash:{kind:'roots',ability:'Хлёст корней',windup:1.15,action:.92,beats:[{left:.64,share:.6},{left:.32,share:.2},{left:0,share:.2}],cue:'whoosh'},
 wrath:{kind:'crush',ability:'Гнев чащи',windup:1.6,action:.28,beats:single,cue:'growl',tone:'#5fae2c'},
} as const satisfies Record<string,BossPattern>;
// Lords of the Dark Realm. All but the Minotaur strike from afar: a beat is a shot, and the blow is its arrival.
const spider={
 net:{kind:'web',ability:'Ловчая сеть',windup:1.15,action:.28,beats:single},
 volley:{kind:'flurry',ability:'Залп паутины',windup:1.15,action:.92,beats:[{left:.64,share:.6},{left:.32,share:.2},{left:0,share:.2}],cue:'whoosh',tone:'#e6e9ff'},
 venom:{kind:'web',ability:'Паутина и яд',windup:1.15,action:.28,beats:single,tone:'#8fe04b'},
 cocoon:{kind:'crush',ability:'Кокон матриарха',windup:1.6,action:.28,beats:single,cue:'growl',tone:'#c9a8ff'},
} as const satisfies Record<string,BossPattern>;
const fungal={
 cloud:{kind:'spores',ability:'Споровое облако',windup:1.15,action:.28,beats:single},
 drip:{kind:'flurry',ability:'Споровая капель',windup:1.15,action:.92,beats:[{left:.64,share:.6},{left:.32,share:.2},{left:0,share:.2}],cue:'dig',tone:'#a6d930'},
 burst:{kind:'spores',ability:'Взрыв спор',windup:1.15,action:.28,beats:single,tone:'#ff8ad1',drains:true},
 bloom:{kind:'crush',ability:'Великое цветение',windup:1.6,action:.28,beats:single,cue:'growl',tone:'#ff8ad1',drains:true},
} as const satisfies Record<string,BossPattern>;
const minotaur={
 stomp:{kind:'smash',ability:'Топот минотавра',windup:1.15,action:.28,beats:single},
 triple:{kind:'flurry',ability:'Тройной топот',windup:1.15,action:.92,beats:[{left:.64,share:.6},{left:.32,share:.2},{left:0,share:.2}],cue:'dig'},
 charge:{kind:'drill',ability:'Бросок быка',windup:1.15,action:.28,beats:single,cue:'whoosh',tone:'#e0563a'},
 avalanche:{kind:'wave',ability:'Грохот лавины',windup:1.15,action:.28,beats:single,tone:'#6fc4ff'},
 horns:{kind:'crush',ability:'Рога лабиринта',windup:1.6,action:.28,beats:single,cue:'growl'},
} as const satisfies Record<string,BossPattern>;
const abyss={
 breath:{kind:'breath',ability:'Дыхание Бездны',windup:1.15,action:.28,beats:single},
 meteors:{kind:'flurry',ability:'Град метеоров',windup:1.15,action:.92,beats:[{left:.64,share:.6},{left:.32,share:.2},{left:0,share:.2}],cue:'whoosh',tone:'#ff6a1f'},
 storm:{kind:'breath',ability:'Огненный шторм',windup:1.15,action:.28,beats:single,cue:'growl',tone:'#ff3d28'},
 cinder:{kind:'crush',ability:'Испепеление',windup:1.6,action:.28,beats:single,cue:'growl'},
} as const satisfies Record<string,BossPattern>;
// «Полночь 2027»: the Snow Troll throws whatever he has stolen. His fight is free and gives no loot.
const troll={
 snowball:{kind:'breath',ability:'Снежок',windup:1.15,action:.28,beats:single,tone:'#bdf3ff'},
 whirl:{kind:'wave',ability:'Снежный вихрь',windup:1.15,action:.28,beats:single,cue:'whoosh',tone:'#bdf3ff'},
 gifts:{kind:'flurry',ability:'Мешок подарков',windup:1.15,action:.92,beats:[{left:.64,share:.4},{left:.32,share:.3},{left:0,share:.3}],cue:'whoosh',tone:'#ffd84d'},
 stomp:{kind:'smash',ability:'Топот тролля',windup:1.15,action:.28,beats:single,tone:'#ffffff'},
 last:{kind:'crush',ability:'Последний бросок',windup:1.6,action:.28,beats:single,cue:'growl',tone:'#ff5d4d'},
} as const satisfies Record<string,BossPattern>;
/** Boss → attack order for phases I, II and III. */
export const bossPatterns:Record<string,readonly (readonly BossPattern[])[]>={
 capybara_bruiser:[
  [capybara.smash,capybara.smash,capybara.flurry],
  [capybara.wave,capybara.flurry,capybara.wave,capybara.crush],
  [capybara.crush,capybara.flurry,capybara.wave],
 ],
 senior_driller:[
  [driller.drill,driller.drill,driller.grind],
  [driller.overheat,driller.grind,driller.drill],
  [driller.drill,driller.grind,driller.overheat],
 ],
 moss_eater:[
  [moss.drain,moss.drain,moss.greedy],
  [moss.spikes,moss.lash,moss.spikes,moss.wrath],
  [moss.lash,moss.wrath,moss.spikes],
 ],
 spider_queen:[
  [spider.net,spider.volley,spider.net],
  [spider.venom,spider.volley,spider.venom,spider.cocoon],
  [spider.cocoon,spider.volley,spider.venom],
 ],
 fungal_king:[
  [fungal.cloud,fungal.drip,fungal.cloud],
  [fungal.burst,fungal.drip,fungal.bloom],
  [fungal.bloom,fungal.burst,fungal.drip],
 ],
 minotaur_echo:[
  [minotaur.stomp,minotaur.charge,minotaur.triple],
  [minotaur.avalanche,minotaur.triple,minotaur.charge,minotaur.horns],
  [minotaur.horns,minotaur.triple,minotaur.avalanche],
 ],
 fire_abyss_lord:[
  [abyss.breath,abyss.meteors,abyss.breath],
  [abyss.storm,abyss.meteors,abyss.cinder],
  [abyss.cinder,abyss.meteors,abyss.storm],
 ],
 snow_troll:[
  [troll.snowball,troll.whirl,troll.snowball],
  [troll.gifts,troll.whirl,troll.gifts,troll.stomp],
  [troll.last,troll.gifts,troll.whirl],
 ],
};
const scripts=(id:string)=>Object.hasOwn(bossPatterns,id)?bossPatterns[id]:undefined;
/** `named`: in some regions an ordinary blow of the boss is also one of his named ones, and then he uses it at every
 * attack of phases II and III. The script keeps that. */
export function nextPattern(u:Fighter,named?:readonly string[]):BossPattern|undefined{
 if(named&&u.bossPhase>1)for(const o of scripts(u.id)??[])for(const p of o)if(named.includes(p.ability))return p;
 const order=scripts(u.id)?.[Math.max(0,Math.min(2,u.bossPhase-1))];
 return order?.[(u.strikes??0)%order.length];
}
/** The script being performed now; undefined for a boss without scripts or an attack from an older save. */
export function currentPattern(u:Fighter):BossPattern|undefined{
 if(!u.ability)return;
 for(const order of scripts(u.id)??[])for(const p of order)if(p.ability===u.ability)return p;
}
/** The named blow of a realm lord at a new phase. Battle keeps its own rules for it; this only shows it on the ground. */
export const ultimatePattern=(u:Fighter):BossPattern=>({kind:'crush',ability:u.ability,windup:u.castTotal||ordinary.windup,action:ordinary.action,beats:single,tone:'#b06bff'});
/** What to show for the first boss of the campaign: the marks alone, every number stays with Battle. */
export const chapterPattern=(u:Fighter):BossPattern=>({...(u.bossPhase===3?spider.venom:u.bossPhase===2?spider.cocoon:spider.net),ability:u.ability,windup:u.castTotal||1.25});
/** A longer wind-up starts this much earlier, so its blow lands exactly when an ordinary one would. */
export const earlyStart=(p:BossPattern|undefined,haste=1)=>p?Math.max(0,p.windup-ordinary.windup)*haste:0;
/** The pause after a series is shorter by the time the series took beyond an ordinary blow. */
export const pauseShift=(p:BossPattern)=>ordinary.action-p.action;
/** Auto-battle answers a series only before its first blow, in the same window as an ordinary attack.
 * Breaking it between blows is left to the player's own sword: otherwise long series make auto-battle easier. */
export const autoAnswers=(u:Fighter,p:BossPattern|undefined)=>u.actionTime-(p?p.action-ordinary.action:0)>.12;
/** Time a running series still takes beyond an ordinary blow. A phase change in the middle must not wait for it. */
export const seriesRest=(u:Fighter,p:BossPattern|undefined)=>p&&u.actionTime>0?Math.min(u.actionTime,Math.max(0,p.action-ordinary.action)):0;
/** Blows that land while the action clock runs from `before` down to `after`: independent of the frame rate. */
export const landed=(p:BossPattern,before:number,after:number)=>p.beats.filter(b=>b.left<before&&b.left>=after);

export interface Telegraph {pattern:BossPattern;/** 0…1 */progress:number;/** What pressing the sword right now would do. */answer:Answer;/** Beats already landed. */done:number}
export function telegraphOf(u:Fighter,answer:Answer='none',pattern=currentPattern(u)):Telegraph|undefined{
 if(!pattern||u.hp<=0)return;
 if(u.windup>0)return {pattern,progress:1-Math.min(1,u.windup/(u.castTotal||pattern.windup)),answer,done:0};
 if(u.actionTime>0)return {pattern,progress:1,answer,done:pattern.beats.filter(b=>b.left>=u.actionTime).length};
}
/** Body language of the announced attack, in screen pixels. Cosmetic. */
export function bossMotion(t:Telegraph|undefined,clock:number){
 if(!t)return {dx:0,dy:0};
 const p=t.progress;
 if(t.pattern.kind==='crush')return p<1?{dx:14*p,dy:-10*Math.sin(p*Math.PI/2)}:{dx:-10,dy:0};
 if(t.pattern.kind==='flurry')return p<1?{dx:4*p,dy:-Math.abs(Math.sin(clock*11))*5*p}:{dx:-6-4*t.done,dy:0};
 if(t.pattern.kind==='drill')return p<1?{dx:12*p+Math.sin(clock*38)*2.5*p,dy:0}:{dx:-14,dy:0};
 if(t.pattern.kind==='roots')return p<1?{dx:0,dy:-7*Math.sin(p*Math.PI)}:{dx:0,dy:3};
 if(t.pattern.kind==='spores')return {dx:0,dy:p<1?-Math.abs(Math.sin(clock*7))*6*p:4};
 if(t.pattern.kind==='breath')return p<1?{dx:12*p,dy:-4*p}:{dx:-12,dy:2};
 if(t.pattern.kind==='web')return {dx:p<1?6*p:-8,dy:p<1?-5*Math.sin(p*Math.PI):0};
 if(t.pattern.kind==='drain')return {dx:p<1?-6*p:6,dy:0};
 if(t.pattern.kind==='wave')return {dx:p<1?8*p:-8,dy:0};
 return {dx:0,dy:0};
}
const ink='#241726',tone:Record<PatternKind,string>={smash:'#ff9a2e',flurry:'#ffc814',wave:'#a45cff',crush:'#ff3d28',drill:'#ff7a1f',roots:'#4fb52f',drain:'#35c46b',web:'#dfe6ff',spores:'#a6d930',breath:'#ff7a1f'};
/** Danger marks on the ground. Shape names the attack, filling shows the time left, a cyan rim means «the sword breaks it now», a golden one «precisely now». */
export function paintTelegraph(c:CanvasRenderingContext2D,t:Telegraph,heroX:number,bossX:number,ground:number,quality:number,reduced:boolean,clock:number){
 const color=t.pattern.tone??tone[t.pattern.kind],open=t.answer!=='none',rim=t.answer==='precise'?'#ffe45c':open?'#c2faff':color,p=t.progress,pulse=reduced?0:Math.sin(clock*14)*.08;
 const disc=(x:number,radius:number,fill:number,on:boolean)=>{
  c.save();c.translate(x,ground);c.scale(1,.24);
  c.globalAlpha=on?.42+pulse*fill:.2;c.fillStyle=color;c.beginPath();c.arc(0,0,radius,0,Math.PI*2);c.fill();
  if(fill>0){c.globalAlpha=on?.7:.2;c.beginPath();c.arc(0,0,radius*fill,0,Math.PI*2);c.fill()}
  // A dark contour keeps the mark readable on snow, sand and lava alike.
  c.beginPath();c.arc(0,0,radius,0,Math.PI*2);c.globalAlpha=on?.85:.4;c.strokeStyle=ink;c.lineWidth=open?15:12;c.stroke();
  c.globalAlpha=on?1:.45;c.strokeStyle=rim;c.lineWidth=t.answer==='precise'?10:open?8:6;c.stroke();c.restore();
 };
 /** Thorns pushing out of the ground: their height is the time left. */
 const thorns=(x:number,width:number,grow:number,on:boolean)=>{
  disc(x,width,grow,on);if(grow<=0)return;
  c.save();c.globalAlpha=on?1:.4;c.lineJoin='round';c.lineWidth=3;c.strokeStyle=ink;c.fillStyle=color;
  for(let i=-2;i<=2;i++){const at=x+i*width*.36,h=(24-Math.abs(i)*5)*grow;c.beginPath();c.moveTo(at-7,ground+5);c.lineTo(at+i*2,ground+5-h);c.lineTo(at+7,ground+5);c.closePath();c.stroke();c.fill()}
  c.restore();
 };
 c.save();
 if(t.pattern.kind==='roots'){
  const n=t.pattern.beats.length;
  if(n===1)thorns(heroX,64,p,true);
  else for(let i=0;i<n;i++)if(i>=t.done)thorns(heroX+(n-1-i)*66,i===n-1?50:38,Math.max(0,Math.min(1,p*n-i)),p*n>i);
 }else if(t.pattern.kind==='drill'){
  // A straight furrow: the drill will rush along it.
  const x=bossX+(heroX-bossX)*p;
  c.globalAlpha=.35;c.fillStyle=ink;c.fillRect(heroX,ground-7,bossX-heroX,14);
  c.globalAlpha=.9;c.fillStyle=color;c.fillRect(x,ground-6,bossX-x,12);
  c.globalAlpha=1;c.strokeStyle=rim;c.lineWidth=4;c.lineJoin='round';
  for(let k=0;k<3;k++){const at=x+k*20;if(at>bossX)break;c.beginPath();c.moveTo(at+10,ground-10);c.lineTo(at,ground);c.lineTo(at+10,ground+10);c.stroke()}
  disc(heroX,58,p,true);
 }else if(t.pattern.kind==='web'){
  // A net tightening around the hero.
  const r=76;disc(heroX,r,p,true);
  c.save();c.translate(heroX,ground);c.scale(1,.24);c.globalAlpha=.95;c.strokeStyle=ink;c.lineWidth=7;
  const net=()=>{for(let i=0;i<8;i++){const a=i*Math.PI/4;c.beginPath();c.moveTo(0,0);c.lineTo(Math.cos(a)*r,Math.sin(a)*r);c.stroke()}for(const k of [.4,.72]){c.beginPath();for(let i=0;i<=8;i++){const a=i*Math.PI/4;c.lineTo(Math.cos(a)*r*k*p,Math.sin(a)*r*k*p)}c.stroke()}};
  net();c.strokeStyle='#ffffff';c.lineWidth=3;net();c.restore();
 }else if(t.pattern.kind==='spores'){
  // A cloud settling from the boss: bubbles light up one after another.
  const at=[[-58,30],[0,44],[60,30],[116,24]];
  for(const [i,[dx,r]] of at.entries()){const k=Math.max(0,Math.min(1,p*at.length-(at.length-1-i)));if(i!==1)disc(heroX+dx,r,k,k>0)}
  disc(heroX,at[1][1]+14,p,true);
  c.fillStyle=color;c.strokeStyle=ink;c.lineWidth=2.5;const n=quality>.6?8:4;
  for(let i=0;i<n;i++){const k=reduced?(i+.5)/n:(clock*.6+i/n)%1;c.globalAlpha=(.3+.7*p)*(1-k);c.beginPath();c.arc(heroX-50+i*150/n,ground-6-k*46,4+3*(1-k),0,Math.PI*2);c.stroke();c.fill()}
 }else if(t.pattern.kind==='breath'){
  // A cone of fire opening from the boss over the hero.
  const far=heroX-62,cone=(k:number,half:number)=>{const x=bossX+(far-bossX)*k;c.beginPath();c.moveTo(bossX,ground-5);c.lineTo(x,ground-half*k);c.lineTo(x,ground+half*k);c.lineTo(bossX,ground+5);c.closePath()};
  c.lineJoin='round';c.globalAlpha=.25;c.fillStyle=color;cone(1,22);c.fill();c.globalAlpha=.85;c.strokeStyle=ink;c.lineWidth=7;c.stroke();
  c.globalAlpha=1;c.strokeStyle=rim;c.lineWidth=t.answer==='precise'?5:3.5;c.stroke();
  c.globalAlpha=.7+pulse;c.fillStyle=color;cone(p,20);c.fill();
  c.globalAlpha=.8;c.fillStyle='#ffe08a';cone(p*.8,9);c.fill();
 }else if(t.pattern.kind==='drain'){
  disc(heroX,62,p,true);
 }else if(t.pattern.kind==='flurry'){
  // One mark per blow, from the boss towards the hero; they light up in turn and go out when the blow lands.
  const n=t.pattern.beats.length;
  for(let i=0;i<n;i++)if(i>=t.done)disc(heroX+(n-1-i)*62,i===n-1?52:38,Math.max(0,Math.min(1,p*n-i)),p*n>i);
 }else if(t.pattern.kind==='wave'){
  // A crack runs along the ground from the boss to the hero.
  const x=bossX+(heroX-bossX)*p,steps=quality>.6?9:6;
  const crack=(to:number)=>{c.beginPath();c.moveTo(bossX,ground);for(let i=1;i<=steps;i++)c.lineTo(bossX+(to-bossX)*i/steps,ground+(i===steps?0:i%2?-7:6));c.stroke()};
  c.lineJoin='round';c.globalAlpha=.45;c.strokeStyle=ink;c.lineWidth=4;crack(heroX);
  c.globalAlpha=.85;c.lineWidth=12;crack(x);c.globalAlpha=1;c.strokeStyle=rim;c.lineWidth=6;crack(x);
  disc(heroX,58,p,true);
 }else if(t.pattern.kind==='crush'){
  // The widest mark, with a ring closing in: the longest wind-up of all.
  disc(heroX,96,p,true);
  if(p<1){c.save();c.translate(heroX,ground);c.scale(1,.24);c.beginPath();c.arc(0,0,96+(1-p)*80,0,Math.PI*2);c.globalAlpha=.7;c.strokeStyle=ink;c.lineWidth=12;c.stroke();c.globalAlpha=1;c.strokeStyle=rim;c.lineWidth=6;c.stroke();c.restore()}
 }else disc(heroX,62,p,true);
 if(t.pattern.drains){
  // Life flows from the hero to the boss: break the attack and he will not heal.
  const n=quality>.6?7:4;c.lineWidth=3;c.strokeStyle=ink;c.fillStyle='#8dffa8';
  for(let i=0;i<n;i++){const k=reduced?(i+.5)/n:(clock*.8+i/n)%1;c.globalAlpha=Math.min(1,.35+p)*Math.sin(Math.PI*k);
   c.beginPath();c.arc(heroX+(bossX-heroX)*k,ground-20-Math.sin(Math.PI*k)*34,6,0,Math.PI*2);c.stroke();c.fill()}
 }
 c.restore();
}
/** Stagger marks under the health bar of a scripted boss. */
export function paintMarks(c:CanvasRenderingContext2D,marks:number,x:number,y:number){
 c.save();c.lineWidth=2.5;c.strokeStyle=ink;
 for(let i=0;i<mastery.marks;i++){const at=x+(i-(mastery.marks-1)/2)*22;c.fillStyle=i<marks?'#ffe45c':'#33415a';c.beginPath();c.moveTo(at,y-7);c.lineTo(at+7,y);c.lineTo(at,y+7);c.lineTo(at-7,y);c.closePath();c.fill();c.stroke()}
 c.restore();
}
/** Heat around the feet of a wounded boss: orange in phase II, red in phase III. */
export function paintPhaseAura(c:CanvasRenderingContext2D,phase:number,x:number,y:number,quality:number,reduced:boolean,clock:number){
 if(phase<2)return;
 const color=phase>2?'#ff4a35':'#ff9d45',r=(phase>2?112:96)*(reduced?1:1+Math.sin(clock*(phase>2?7:4))*.05);
 c.save();c.translate(x,y);c.scale(1,.24);
 const g=c.createRadialGradient(0,0,r*.25,0,0,r);g.addColorStop(0,color+'ee');g.addColorStop(.6,color+'99');g.addColorStop(1,color+'00');
 c.fillStyle=g;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();c.restore();
 if(reduced||quality<=.6)return;
 c.save();c.fillStyle=color;
 for(let i=0;i<phase*3;i++){const k=(clock*.7+i*.37)%1;c.globalAlpha=(1-k)*.7;c.beginPath();c.arc(x+Math.sin(i*2.4+clock)*70,y-k*110,3.2*(1-k)+1,0,Math.PI*2);c.fill()}
 c.restore();
}
