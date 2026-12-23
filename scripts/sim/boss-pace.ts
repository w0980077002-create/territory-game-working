/** Fights by hand of a hero ahead of his stage. Run: npx tsx scripts/sim/boss-pace.ts <dungeon|darkness> [fights] [stage or floor] [reference stage of the hero] */
import {installHeadless,seedRandom,restoreRandom} from './bot';
installHeadless();
const {Battle}=await import('../../src/game/Battle'),{useGame}=await import('../../src/core/store'),{freshWorld}=await import('../../src/core/world');
const {pace}=await import('../../src/game/BossPatterns'),{referencePlayer}=await import('./fairness'),{newRealmRun,realmBox}=await import('../../src/dark/realm');
const mode=process.argv[2]??'dungeon',fights=Number(process.argv[3]??30),stage=Number(process.argv[4]??20),safe=pace.safe,base=Number(process.argv[5]??stage);
for(const hero of ['berserker','ranger','runologist'] as const)for(const k of [.6,.8,1,1.25,1.5,2,3,5]){
 const out=[0,safe].map(limit=>{
  pace.safe=limit;let t=0,seen=0,wins=0,left=0,phases=0;
  for(let s=1;s<=fights;s++){
   seedRandom(s*77);const p=referencePlayer(Math.max(1,Math.round(base*k)),hero);p.stage=mode==='dungeon'?stage:Math.round(base*k);p.world=freshWorld(s);
   if(mode==='darkness'){p.darkFloor=stage;realmBox(p).run={...newRealmRun(stage,'fury','sim-'+s),r:12,killed:7,stage:'FINAL_BOSS',legacy:true}}
   useGame.setState({p,auto:false,panel:null,selected:null,recoveryRequired:false,speed:1,notice:()=>{}});
   const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);b.mode=mode;b.spawn();b.entryPaid=true;b.running=true;b.phase='fight';b.intro=0;b.placeEncounter();
   const u=b.units[0];let ready=0;
   for(let i=0;i<3000&&b.phase==='fight';i++){b.update(1/30,1/30);if(b.phase!=='fight')break;
    const a=b.swordAnswer(u);ready=a!=='none'?ready+1:0;if(ready>=9||b.cooldowns[0]<=0&&u.windup<=0&&(u.cd>3)){b.skill(0);ready=0}
    if(b.cooldowns[1]<=0)b.skill(1);if(b.cooldowns[2]<=0&&b.combatTime>.7)b.skill(2)}
   const win=u.hp<=0;t+=b.combatTime;seen+=(b.perk.shown??0)>=1?1:0;phases+=b.perk.shown??0;wins+=+win;left+=Math.max(0,b.hp)/b.maxHp;b.stopped=true;b.unbind();restoreRandom();
  }
  return `win ${Math.round(100*wins/fights)} ${(t/fights).toFixed(1)}s last phase shown ${(phases/fights).toFixed(1)} hp ${Math.round(100*left/fights)}%`;
 });
 console.log(hero.padEnd(10),`gear x${k}`.padEnd(10),out.join('  |  '));
}
process.exit(0);
