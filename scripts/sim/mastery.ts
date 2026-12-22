/** Playing by hand against auto-battle in the Lair, same seeds. Run: npx tsx scripts/sim/mastery.ts <keeper> [fights]
 * «tap» strikes 0.3 s after the mark turns cyan, «master» 0.15 s after it turns gold; both use the Call and the Hammer at once. */
import {installHeadless,seedRandom,restoreRandom} from './bot';
installHeadless();
const {Battle}=await import('../../src/game/Battle'),{freshPlayer,useGame}=await import('../../src/core/store');
const {mastery}=await import('../../src/game/BossPatterns'),{sagaOf}=await import('../../src/saga/save');
type Hero='berserker'|'ranger'|'runologist';type Style='auto'|'tap'|'master';
const id=process.argv[2]??'capybara_bruiser',fights=Number(process.argv[3]??60),live={...mastery};
function fight(seed:number,heroClass:Hero,style:Style,stage:number,level:number,speed:1|2){
 seedRandom(seed);const p=freshPlayer();Object.assign(p,{heroClass,level,stage,chaosite:100});sagaOf(p).box.lair={id};
 useGame.setState({p,auto:style==='auto',panel:null,selected:null,recoveryRequired:false,speed,notice:()=>{}});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);b.mode='dungeon';b.spawn();b.entryPaid=true;b.running=true;
 const real=1/60;let seen=0;
 for(let i=0;i<9000&&b.phase!=='victory'&&b.phase!=='defeat';i++){
  b.update(real*speed,real);if(style==='auto'||b.phase!=='fight'||b.intro>0)continue;
  const answer=b.swordAnswer(b.units[0]),ready=style==='tap'?answer!=='none':answer==='precise';
  seen=ready?seen+real:0;if(seen>=(style==='tap'?.3:.15)){b.skill(0);seen=0}
  if(b.cooldowns[1]<=0)b.skill(1);if(b.cooldowns[2]<=0&&b.combatTime>.7)b.skill(2);
 }
 const r={win:b.phase==='victory',time:b.combatTime};b.stopped=true;b.unbind();restoreRandom();return r;
}
for(const hero of ['berserker','ranger','runologist'] as const)for(const [stage,level] of [[1,4],[10,14],[16,24],[20,26]] as const){
 const cell=(style:Style,on:boolean,speed:1|2=1)=>{Object.assign(mastery,on?live:{marks:Infinity,refund:0,named:0});let w=0,t=0;for(let s=1;s<=fights;s++){const r=fight(s*7919,hero,style,stage,level,speed);w+=+r.win;t+=r.time}return `${(100*w/fights).toFixed(0)}%/${(t/fights).toFixed(1)}s`};
 console.log(id.slice(0,8),hero.padEnd(10),`${stage}/${level}`.padEnd(6),'auto',cell('auto',false),'→',cell('auto',true),'| tap',cell('tap',false),'→',cell('tap',true),'| master',cell('master',false),'→',cell('master',true),'| ×2 tap',cell('tap',true,2),'master',cell('master',true,2));
}
process.exit(0);
