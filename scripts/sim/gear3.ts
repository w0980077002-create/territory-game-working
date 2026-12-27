// Run with node --import tsx --test scripts/sim/gear3.ts
import {playCampaign,seedRandom,restoreRandom} from './bot';
import {useGame} from '../../src/core/store';
import {heroSets,heroIds,parts,artKey,type HeroSet} from '../../src/saga/heroSets';
import {forgePart,selectSet} from '../../src/saga/hunt';
import {Battle} from '../../src/game/Battle';
import assert from 'node:assert/strict';
import type {Player} from '../../src/core/types';
import {freshWorld} from '../../src/core/world';
import {soloSetCounts} from '../../src/saga/gear';

const legacy={sun:'stone',crag:'storm',jade:'rune'} as const;

// Paired challenge, not an assertion that the player reached stages 30/40.
// Change only set identity on the six pieces. Preserve the rolled stats,
// early boots, enhancements, talents, companions and remaining slots.
function boss(source:Player,id:HeroSet,stage:number,seed:number,auto:boolean,old:boolean){
 const p=structuredClone(source);
 delete p.encounter;
 p.stage=stage;p.wave=5;p.world=freshWorld(seed);
 p.runes[1]=1; // same defensive Call for both sides, enables the solar counter
 if(old)for(const slot of parts){
  const item=p.equipment[slot]!;
  item.id='regional-'+slot;item.set=legacy[id];delete item.perk;
 }
 assert.ok(soloSetCounts(p)[old?legacy[id]:id]>=6);
 seedRandom(seed);
 useGame.setState({p,auto,panel:null,selected:null});
 const battle=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
 try{
  battle.toggle();
  assert.equal(battle.mode,'campaign');
  assert.equal(battle.stage,stage);
  assert.ok(battle.boss);
  const enemy=battle.units[0],start=[enemy.id,enemy.max,enemy.atk];
  const hit=battle.hit.bind(battle);
  let hits=0,crits=0,procs=0,heals=0,manualAt=0;
  const key=id+'Next',cd=id==='crag'?4:6;
  battle.hit=(...args:Parameters<Battle['hit']>)=>{
   const next=battle.perk[key],heal=battle.perk.sunHeal;
   const dealt=hit(...args);
   if(args[4]==='hero'&&dealt>0){hits++;if(args[2])crits++}
   if(battle.perk[key]!==next){
    assert.ok(!old&&dealt>0&&args[4]==='hero');
    assert.ok(battle.perk[key]-(next??0)>=cd-1e-6);
    procs++;
   }
   if(battle.perk.sunHeal!==heal){
    assert.ok(!old&&dealt>0&&battle.perk.sunHeal-(heal??0)>=4-1e-6);
    heals++;
   }
   return dealt;
  };
  for(let step=0;step<3000&&battle.phase!=='victory'&&battle.phase!=='defeat';step++){
   if(!auto&&battle.phase==='fight'&&battle.combatTime>=manualAt){
    manualAt+=1.7;
    const i=battle.cooldowns.findIndex(x=>x<=0);
    if(i>=0)battle.skill(i);
   }
   battle.update(.05);
   if(battle.director.state==='decide')battle.director.choose(battle.director.ev?.options[0]??'pass');
  }
  assert.ok(battle.phase==='victory'||battle.phase==='defeat');
  assert.ok(hits>0&&procs<=1+Math.floor(battle.combatTime/cd)&&heals<=1+Math.floor(battle.combatTime/4));
  return {start,win:Number(battle.phase==='victory'),seconds:battle.combatTime,hits,crits,procs,heals};
 }finally{battle.destroy();restoreRandom()}
}

const g=useGame.getState;
const results=new Map<string,ReturnType<typeof boss>[]>();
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
  g().equip(artKey(id,3));
  const full=g().p;
  assert.equal(soloSetCounts(full)[id],6);
  for(const stage of [30,40])for(const auto of [true,false]){
   const current=boss(full,id,stage,1000+seed,auto,false);
   const control=boss(full,id,stage,1000+seed,auto,true);
   assert.deepEqual(current.start,control.start);
   for(const result of [current,control]){
    const label=[stage,hero,auto?'auto':'manual',result===current?id:legacy[id]].join('/');
    if(!results.has(label))results.set(label,[]);
    results.get(label)!.push(result);
   }
  }
  times.push([log[0].waveTime,log[0].bossTime,first,t,lair,t+lair]);
 }
 const q=(x:number)=>times[0].map((_,i)=>times.map(r=>r[i]).sort((a,b)=>a-b)[Math.ceil(times.length*x)-1].toFixed(2));
 console.log(hero,'wave mean @1, boss 1, first, campaign, lair, total',q(.5),q(.9));
}
restoreRandom();

for(const [label,rows] of results){
 const total=(key:Exclude<keyof typeof rows[number],'start'>)=>rows.reduce((sum,r)=>sum+r[key],0);
 console.log(label,'runs/wins/mean seconds/hits/crits/6pc triggers/4pc heals',rows.length,total('win'),
  (total('seconds')/rows.length).toFixed(2),total('hits'),total('crits'),total('procs'),total('heals'));
}
