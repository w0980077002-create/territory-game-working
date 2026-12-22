/** Scripted Lair keepers against the ordinary boss rhythm, same seeds. Run: npx tsx scripts/sim/boss-patterns.ts [keeper] [fights] */
import {installHeadless,seedRandom,restoreRandom} from './bot';
installHeadless();
const {Battle}=await import('../../src/game/Battle'),{freshPlayer,useGame}=await import('../../src/core/store');
const {bossPatterns}=await import('../../src/game/BossPatterns'),{sagaOf}=await import('../../src/saga/save');
const fights=Number(process.argv[3]??120),cases=[[1,1],[1,8],[6,8],[10,14],[10,18],[16,26]] as const;
function fight(id:string,seed:number,heroClass:'berserker'|'ranger'|'runologist',auto:boolean,stage:number,level:number){
 seedRandom(seed);const p=freshPlayer();Object.assign(p,{heroClass,level,stage,chaosite:100});sagaOf(p).box.lair={id};
 useGame.setState({p,auto,panel:null,selected:null,recoveryRequired:false,speed:1,notice:()=>{}});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);b.mode='dungeon';b.spawn();b.entryPaid=true;b.running=true;
 for(let i=0;i<4000&&b.phase!=='victory'&&b.phase!=='defeat';i++)b.update(.05);
 const r={win:b.phase==='victory',time:b.combatTime};b.stopped=true;b.unbind();restoreRandom();return r;
}
for(const id of process.argv[2]?[process.argv[2]]:Object.keys(bossPatterns)){
 const scripts=bossPatterns[id];
 for(const auto of [true,false])for(const hero of ['berserker','ranger','runologist'] as const)for(const [stage,level] of cases){
  const row=['old','new'].map(kind=>{
   if(kind==='old')delete bossPatterns[id];else bossPatterns[id]=scripts;
   let wins=0,time=0;for(let s=1;s<=fights;s++){const r=fight(id,s*7919,hero,auto,stage,level);wins+=+r.win;time+=r.time}
   return `${(100*wins/fights).toFixed(0).padStart(3)}% ${(time/fights).toFixed(1).padStart(5)}s`;
  });
  console.log(id,auto?'auto':'idle',hero.padEnd(10),`stage ${stage} level ${level}`.padEnd(18),row.join('  →  '));
 }
}
process.exit(0);
