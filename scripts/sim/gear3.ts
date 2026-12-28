// Run with node --import tsx --test scripts/sim/gear3.ts
import {trainBuild,playCampaign,seedRandom,restoreRandom} from './bot';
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
function trial(source:Player,id:HeroSet,seed:number,auto:boolean,old:boolean,stress?:number){
 const p=structuredClone(source);
 delete p.encounter;
 if(stress){p.stage=stress;p.wave=5;p.world=freshWorld(seed);
  p.runes[1]=1; // matched defensive Call in stress tests only
 }
 // The regional control never forged hero pieces. Its cloned fixture must not
 // carry a receipt for the six identities being replaced below.
 if(old&&p.saga)delete p.saga.box.hunt;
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
  assert.equal(battle.stage,p.stage);
  const rows=[];
  for(let attempt=0;attempt<(stress?1:15);attempt++){
   const before=g().p;
   assert.equal(before.stage,stress??21+Math.floor(attempt/5));
   assert.equal(before.wave,stress?5:1+attempt%5);
   assert.ok(soloSetCounts(before)[old?legacy[id]:id]>=6);
   const row=encounter(battle,id,auto,old);
   rows.push({...row,stage:before.stage,wave:before.wave,level:before.level});
   if(stress||!row.win||attempt===14)break;
   seedRandom(seed+attempt+1);
   g().keepReward();
   trainBuild(.5,true);
   if(!battle.running)battle.toggle();
   for(let i=0;i<500&&battle.phase==='victory';i++)battle.update(.05);
   assert.notEqual(battle.phase,'victory');
  }
  return rows;
 }finally{battle.destroy();restoreRandom()}
}

function encounter(battle:Battle,id:HeroSet,auto:boolean,old:boolean){
  const enemy=battle.units[0],start=[enemy.id,enemy.max,enemy.atk];
  const original=battle.hit,damage=battle.takeDamage,raw=battle.rawDamage;
  let dealtTotal=0,critical=0,skillDamage=0,absorbed=0,minHp=battle.hp;
  function measure(fn:Battle['takeDamage']|Battle['rawDamage']){
   return (...args:unknown[])=>{
    const shield=battle.shield;
    const value=Reflect.apply(fn,battle,args);
    absorbed+=Math.max(0,shield-battle.shield);
    minHp=Math.min(minHp,battle.hp);
    return value;
   };
  }
  battle.takeDamage=measure(damage);
  battle.rawDamage=measure(raw);
  let emptyProcs=0,hits=0,crits=0,procs=0,heals=0,manualAt=0;
  const key=id+'Next',cd=id==='crag'?4:6;
  battle.hit=(...args:Parameters<Battle['hit']>)=>{
   const next=battle.perk[key],heal=battle.perk.sunHeal;
   const dealt=original.apply(battle,args);
   if(args[4]==='hero'&&dealt>0){
    hits++;dealtTotal+=dealt;
    if(args[2]){crits++;critical+=dealt}
    if(battle.castingSkill)skillDamage+=dealt;
   }
   if(battle.perk[key]!==next){
    assert.ok(!old&&args[4]==='hero');
    if(!dealt)emptyProcs++;
    assert.ok(battle.perk[key]-(next??0)>=cd-1e-6);
    procs++;
   }
   if(battle.perk.sunHeal!==heal){
    assert.ok(!old&&battle.perk.sunHeal-(heal??0)>=4-1e-6);
    if(!dealt)emptyProcs++;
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
  battle.hit=original;battle.takeDamage=damage;battle.rawDamage=raw;
  return {start,win:Number(battle.phase==='victory'),seconds:battle.combatTime,hits,crits,procs,heals,
   emptyProcs,hp:battle.hp,minHp,absorbed,critical,skillDamage,dealtTotal};
}

const g=useGame.getState;
type Row=ReturnType<typeof trial>[number];
const results=new Map<string,Row[]>();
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
  for(const stage of [30,40,undefined])for(const auto of [true,false]){
   const current=trial(full,id,1000+seed,auto,false,stage);
   const control=trial(full,id,1000+seed,auto,true,stage);
   for(let i=0;i<Math.min(current.length,control.length);i++)assert.deepEqual(current[i].start,control[i].start);
   for(const run of [current,control])for(const row of run){
    const group=stage??(row.wave===5?'boss21-23':'wave21-23');
    const label=[group,hero,auto?'auto':'manual',run===current?id:legacy[id]].join('/');
    if(!results.has(label))results.set(label,[]);
    results.get(label)!.push(row);
   }
  }
  times.push([log[0].waveTime,log[0].bossTime,first,t,lair,t+lair]);
 }
 const q=(x:number)=>times[0].map((_,i)=>times.map(r=>r[i]).sort((a,b)=>a-b)[Math.ceil(times.length*x)-1].toFixed(2));
 console.log(hero,'wave mean @1, boss 1, first, campaign, lair, total',q(.5),q(.9));
}
restoreRandom();

for(const [label,rows] of results){
 const wins=rows.filter(r=>r.win);
 const sum=(key:Exclude<keyof Row,'start'>,list=rows)=>list.reduce((t,r)=>t+r[key],0);
 const avg=(key:Exclude<keyof Row,'start'>)=>sum(key)/rows.length;
 const seconds=sum('seconds');
 console.log(JSON.stringify({label,n:rows.length,wins:wins.length,winSeconds:wins.length?sum('seconds',wins)/wins.length:null,
  hp:avg('hp'),minHp:avg('minHp'),absorbed:avg('absorbed'),crits:sum('crits'),hits:sum('hits'),
  dps:sum('dealtTotal')/seconds,critDps:sum('critical')/seconds,skillDps:sum('skillDamage')/seconds,
  empty:sum('emptyProcs'),procs:sum('procs'),heals:sum('heals'),level:avg('level')}));
}
assert.equal([...results.values()].flat().reduce((n,r)=>n+r.emptyProcs,0),0,'bonus without actual damage');
