// Run with node --import tsx --test scripts/sim/gear3.ts
import {playCampaign,seedRandom,restoreRandom} from './bot';
import {useGame} from '../../src/core/store';
import {heroSets,heroIds,parts,artKey} from '../../src/saga/heroSets';
import {forgePart,selectSet} from '../../src/saga/hunt';
import {Battle} from '../../src/game/Battle';
import assert from 'node:assert/strict';

const g=useGame.getState;
for(const id of heroIds){
 const {hero}=heroSets[id],times:number[][]=[];
 for(let seed=1;seed<=Number(process.env.SAMPLES??10);seed++){
  let t=0,first=0;
  seedRandom(seed);
  const log=playCampaign(hero,21,{maxSeconds:3600,advanceTime:dt=>{
   t+=dt;
   if(!first&&g().p.bosses>=2&&forgePart(id,0))first=t;
  }});
  assert.equal(log.length,20);
  assert.ok(first>0);
  assert.ok(selectSet(id));
  for(const i of [1,2,4,5])assert.ok(forgePart(id,i));
  for(const i of [0,1,2,4,5])g().equip(artKey(id,i));
  const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
  let lair=0;
  for(let i=0;i<4;i++){
   b.startMode('dungeon',true);b.toggle();
   assert.equal(b.mode,'dungeon');
   for(let step=0;step<4000&&b.phase!=='victory';step++){
    b.update(.05);lair+=.05;
    if(b.director.state==='decide')b.director.choose(b.director.ev?.options[0]??'pass');
   }
   assert.equal(b.phase,'victory');
   g().keepReward();g().open(null);
  }
  b.destroy();
  assert.ok(forgePart(id,3));
  assert.ok(parts.every((_,i)=>[...g().p.inventory,...Object.values(g().p.equipment)].some(it=>it?.id===artKey(id,i))));
  times.push([log[0].waveTime,log[0].bossTime,first,t,lair,t+lair]);
 }
 const q=(x:number)=>times[0].map((_,i)=>times.map(r=>r[i]).sort((a,b)=>a-b)[Math.ceil(times.length*x)-1].toFixed(2));
 console.log(hero,'wave mean @1, boss 1, first, campaign, lair, total',q(.5),q(.9));
}
restoreRandom();
