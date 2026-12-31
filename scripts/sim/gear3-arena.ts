// node --import tsx --test scripts/sim/gear3-arena.ts
import assert from 'node:assert/strict';
import {makeItem} from '../../src/core/store';
import {hero,seeded} from './arena';
import {seedRandom,restoreRandom} from './bot';
import {heroIds,heroSets,parts,type HeroSet} from '../../src/saga/heroSets';
import {arenaBuild,validArenaBuild,type ArenaBuild} from '../../src/arena/hero';
import {advanceLive,applyLive,buildMatch,viewLive} from '../../src/arena/match';

const legacy={sun:'stone',crag:'storm',jade:'rune'} as const;
function build(id:HeroSet,old:boolean,seed:number){
 seedRandom(seed);
 try{
  const level=Number(process.env.GEAR_LEVEL??35),p=hero(level,false);
  p.heroClass=heroSets[id].hero;
  p.skills=[6,3,5];
  for(const slot of parts){
   const item=makeItem(slot,level,slot==='cloak'||slot==='weapon'?5:4);
   p.equipment[slot]=item;
   if(old)item.set=legacy[id];
   else Object.assign(item,{id:id+'-'+slot,set:id,perk:'hero'});
  }
  const result=arenaBuild(p);
  assert.ok(validArenaBuild(result));
  assert.equal(result.heroGear?.slots.length,old?undefined:6);
  return result;
 }finally{restoreRandom()}
}
function fight(left:ArenaBuild,right:ArenaBuild,seed:number){
 const rng=seeded(seed);
 const entrants=[left,right].map((build,i)=>({id:String(i+1),name:'P'+i,level:build.level,hero:build.hero,
  build,kit:'balanced' as const,controller:'tab',rating:1000}));
 const match=buildMatch('gear','duel',entrants,0,rng);
 for(const p of match.game.players)assert.ok(applyLive(match,p.id,{kind:'auto',enabled:true},1,1,0,rng));
 let now=0;
 for(;!match.game.result&&now<=3600000;now+=200)advanceLive(match,now,rng);
 const result=viewLive(match,'1','tab',now).result!;
 assert.ok(result&&result.reason!=='afk');
 return result;
}
for(const regional of [false,true])for(const id of heroIds)for(const other of [...heroIds,'regional'] as const){
 if(regional&&(other==='regional'||other===id))continue;
 let wins=0,draws=0,total=0;
 for(let i=1;i<=100;i++){
  const a=build(id,regional,i),b=build(other==='regional'?id:other,regional||other==='regional',i);
  for(const swap of [false,true]){
   const result=swap?fight(b,a,i):fight(a,b,i);
   if(result.outcome==='draw')draws++;
   else if((result.outcome==='win')!==swap)wins++;
   total+=result.finishedAt;
  }
 }
 console.log(JSON.stringify({id:regional?legacy[id]:id,vs:other==='regional'?legacy[id]:regional?legacy[other]:other,n:200,wins,draws,meanSeconds:total/200000}));
}
