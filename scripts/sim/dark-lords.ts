/** Lords of the Dark Realm: ordinary rhythm against the scripts, same seeds, gear of an ordinary player.
 * Run: npx tsx scripts/sim/dark-lords.ts <boss> [fights]        auto-battle and a player who breaks attacks by hand
 * `prep` is the campaign stage whose level and gear the hero has; a floor is as strong as stage 1 + 2 × floor. */
import {installHeadless,seedRandom,restoreRandom} from './bot';
installHeadless();
const {Battle}=await import('../../src/game/Battle'),{useGame}=await import('../../src/core/store');
const {bossPatterns,mastery}=await import('../../src/game/BossPatterns'),{referencePlayer}=await import('./fairness');
const {newRealmRun,realmBox}=await import('../../src/dark/realm'),{bossIds}=await import('../../src/data/catalog');
type Hero='berserker'|'ranger'|'runologist';type Style='auto'|'tap'|'master';
const id=process.argv[2]??bossIds[0],fights=Number(process.argv[3]??40),scripts=bossPatterns[id],live={...mastery};
function fight(seed:number,hero:Hero,style:Style,floor:number,prep:number){
 seedRandom(seed);const p=referencePlayer(prep,hero);p.darkFloor=floor;p.chaosite=100;
 const run=newRealmRun(floor,'ward','sim');run.r=6;run.stage='FINAL_BOSS';run.total=1;realmBox(p).run=run;
 useGame.setState({p,auto:style==='auto',panel:null,selected:null,recoveryRequired:false,speed:1,notice:()=>{}});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);b.mode='darkness';b.spawn();b.entryPaid=true;b.running=true;
 if(b.units[0].id!==id)throw Error('wrong lord '+b.units[0].id);
 const dt=style==='auto'?.05:1/60,start=Math.round(120/dt);let seen=0,win=false;
 for(let i=0;i<start&&b.phase!=='defeat';i++){
  b.update(dt,dt);if(b.units[0].hp<=0){win=true;break}
  if(style==='auto'||b.phase!=='fight'||b.intro>0)continue;
  const u=b.units[0],answer=b.swordAnswer(u),plain=u.windup>0&&u.windup<=.85&&b.cooldowns[0]<=0;
  const ready=style==='tap'?answer!=='none'||plain:bossPatterns[id]?answer==='precise':plain&&u.windup<=.3;
  seen=ready?seen+dt:0;if(seen>=(style==='tap'?.3:.15)){b.skill(0);seen=0}
  if(b.cooldowns[1]<=0)b.skill(1);if(b.cooldowns[2]<=0&&b.combatTime>.7)b.skill(2);
 }
 const time=b.combatTime;b.stopped=true;b.unbind();restoreRandom();return {win,time};
}
// Only the lord floors (every fifth) are contested; on the others everybody wins before and after.
const lord=[5,10,15,20].find(f=>bossIds[(f-1)%bossIds.length]===id)!;
for(const hero of ['berserker','ranger','runologist'] as const)for(const floor of [lord])for(const share of [.55,.75]){
 const prep=Math.max(1,Math.round((1+2*floor)*share));
 const cell=(style:Style,scripted:boolean,marks:boolean)=>{
  if(scripted)bossPatterns[id]=scripts;else delete bossPatterns[id];Object.assign(mastery,marks?live:{marks:Infinity,refund:0,named:0});
  let wins=0,time=0;for(let s=1;s<=fights;s++){const r=fight(s*7919,hero,style,floor,prep);wins+=+r.win;time+=r.time}
  return `${(100*wins/fights).toFixed(0)}%/${(time/fights).toFixed(0)}s`;
 };
 console.log(id.slice(0,8),hero.padEnd(10),`floor ${floor}${floor===lord?'L':''} prep ${prep}`.padEnd(17),'auto',cell('auto',false,false),'→',cell('auto',true,true),'| tap',cell('tap',false,false),'→',cell('tap',true,true),'| master',cell('master',false,false),'→',cell('master',true,true));
}
process.exit(0);
