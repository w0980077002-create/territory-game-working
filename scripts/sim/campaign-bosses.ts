/** Campaign bosses for the player: ordinary rhythm → scripts → scripts with stagger marks, same seeds.
 * Run: npx tsx scripts/sim/campaign-bosses.ts <berserker|ranger|runologist> [fights] [stages]
 * The hero has the level and gear of an earlier campaign stage. */
import {installHeadless,seedRandom,restoreRandom} from './bot';
installHeadless();
const {Battle}=await import('../../src/game/Battle'),{useGame}=await import('../../src/core/store'),{freshWorld}=await import('../../src/core/world');
const {mastery}=await import('../../src/game/BossPatterns'),{referencePlayer}=await import('./fairness');
type Hero='berserker'|'ranger'|'runologist';type Style='auto'|'tap'|'master';type Rules='old'|'scripts'|'marks';
const hero=(process.argv[2]??'berserker') as Hero,fights=Number(process.argv[3]??30),live={...mastery};
const stages=(process.argv[4]?.split(',').map(Number))??[3,6,10,15,20,25,30,35,40,52,55,60];
function fight(seed:number,style:Style,rules:Rules,stage:number,prep:number){
 seedRandom(seed);const p=referencePlayer(prep,hero);p.stage=stage;p.wave=5;p.world=freshWorld(seed);Object.assign(mastery,rules==='marks'?live:{marks:Infinity,refund:0,named:0});
 useGame.setState({p,auto:style==='auto',panel:null,selected:null,recoveryRequired:false,speed:1,notice:()=>{}});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);b.plainBosses=rules==='old';b.mode='campaign';b.spawn();b.entryPaid=true;b.running=true;b.phase='fight';b.intro=0;b.placeEncounter();
 const dt=style==='auto'?.05:1/30;let seen=0;
 for(let i=0;i<100/dt&&b.phase==='fight';i++){
  b.update(dt,dt);if(style==='auto'||b.phase!=='fight')continue;
  const u=b.units[0],answer=b.swordAnswer(u),plain=u.windup>0&&u.windup<=.85&&b.cooldowns[0]<=0&&b.stun<=0;
  const ready=style==='tap'?answer!=='none'||plain:rules==='old'?plain&&u.windup<=.3:answer==='precise';
  seen=ready?seen+dt:0;if(seen>=(style==='tap'?.3:.15)){b.skill(0);seen=0}
  if(b.cooldowns[1]<=0)b.skill(1);if(b.cooldowns[2]<=0&&b.combatTime>.7)b.skill(2);
 }
 const r={win:b.units.every(u=>u.hp<=0),id:b.units[0].id,affix:b.units[0].affix};b.stopped=true;b.unbind();restoreRandom();return r;
}
/** Mean over the gear at which the fight is contested in either rule set: one gear level alone moves by whole blows. */
const total:Record<string,number[]>={};
for(const stage of stages){
 const gears=[...new Set([.36,.48,.6,.72,.86,1].map(x=>Math.max(1,Math.round(stage*x))))];let id='';
 const cell=(style:Style)=>{
  const rows=gears.map(g=>(['old','scripts','marks'] as Rules[]).filter(r=>style!=='auto'||r!=='marks').map(rules=>{let w=0;for(let s=1;s<=fights;s++){const f=fight(s*7919,style,rules,stage,g);w+=+f.win;id=f.id+(f.affix?'/'+f.affix:'')}return 100*w/fights}))
   .filter(r=>{const m=r.reduce((a,b)=>a+b,0)/r.length;return m>4&&m<96});
  if(!rows.length)return '-';const mean=rows[0].map((_,i)=>rows.reduce((a,r)=>a+r[i],0)/rows.length);(total[style]??=[]).push(mean[mean.length-1]-mean[0]);
  return mean.map(x=>x.toFixed(0)).join('→')+` (${rows.length})`;
 };
 const a=cell('auto'),t=cell('tap'),m=process.argv[5]?cell('master'):'skipped';console.log(hero.padEnd(10),String(stage).padStart(3),id.padEnd(24),'auto',a.padEnd(12),'tap',t.padEnd(16),'master',m);
}
for(const [k,v] of Object.entries(total))console.log(hero,'mean change',k,(v.reduce((a,b)=>a+b,0)/v.length).toFixed(1));
process.exit(0);
