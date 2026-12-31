import {execFileSync} from 'node:child_process';
import {arenaBuild,validArenaBuild} from '../src/arena/hero';
import {soloArenaPreview} from '../src/arena/soloPreview';
import {darkBox,darkMaxUpgrade,darkRarity,darkSlots,gemBox,gemCode,gemSlots,GEM_MAX,RELIC_MAX,maxSkillPowerBonus} from '../src/dark/rules';
import {runeRules} from '../src/saga/runes';
import {boxOf} from '../src/saga/save';
import {reforge,reforgePlan} from '../src/saga/actions';
import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {installHeadless} from '../scripts/sim/bot';
import {previewBulkSalvage,salvageYield,salvageProtection,salvageRestriction,SAVE_KEY,
 freshPlayer,useGame,makeItem,parseSave,exportSave,grantMaterial,shouldAutoSalvage,bestUpgrades,asSetItem} from '../src/core/store';
import {heroIds,heroSets,parts,artKey,gearPreview} from '../src/saga/heroSets';
import {hunt,forgePart,planPart,selectSet} from '../src/saga/hunt';
import {noteLairWin} from '../src/saga/lair';
import {miniIds} from '../src/data/catalog';
import {soloSetCounts} from '../src/saga/gear';
import {compareLootEffects} from '../src/core/lootEffects';
import {Battle} from '../src/game/Battle';
import {stats,skillDamageMultiplier} from '../src/core/formulas';
import {validEncounter} from '../src/game/snapshot';
import {upgradePreview} from '../src/core/forge';
installHeadless();
const g=useGame.getState;
beforeEach(()=>{
 const p=freshPlayer();
 p.bosses=60;p.stage=61;p.level=30;
 grantMaterial(p,'ice',18);
 for(let i=0;i<12;i++)noteLairWin(p,miniIds[i%3]);
 useGame.setState({p,panel:null,recoveryRequired:false,storageError:false,auto:false});
});
test('preview: full veteran inventory, old sets, wings, overflow and durable receipts',()=>{
 assert.ok(gearPreview);
 g().mutate(p=>{
  p.inventory=Array.from({length:80},()=>makeItem('belt',10,4));
  p.pendingLoot=Array.from({length:450},()=>makeItem('helmet',11,2));
  p.equipment.wings=makeItem('wings',10,4);
  p.equipment.ring1=asSetItem(makeItem('ring1',10,3),'storm');
  p.equipment.ring2=asSetItem(makeItem('ring2',10,3),'storm');
 });
 const old=parseSave(exportSave(),true)!;
 assert.ok(old);
 for(const id of heroIds){
  assert.ok(selectSet(id));
  for(let i=0;i<6;i++){
   assert.ok(forgePart(id,i));
   assert.equal(forgePart(id,i),false);
   const saved=parseSave(exportSave(),true)!;
   assert.ok(saved);
   useGame.setState({p:saved});
   assert.equal(forgePart(id,i),false);
  }
 }
 const p=g().p;
 assert.deepEqual(p.inventory,old.inventory);
 assert.deepEqual(p.equipment,old.equipment);
 assert.deepEqual(p.pendingLoot!.slice(0,450),old.pendingLoot);
 assert.equal(p.pendingLoot!.length,468);
 assert.equal(soloSetCounts(p).storm,2);
 assert.equal(hunt(p).made.length,18);
 assert.equal(p.saga!.n['mat:ice'],0);
});
test('first boss unlock, no win reuse, distinct late gate, material and storage failure rollback',()=>{
 useGame.setState({p:freshPlayer()});
 assert.equal(forgePart('sun',0),false);
 g().mutate(p=>{p.heroClass='berserker';p.stage=2;p.bosses=1;grantMaterial(p,'ice',6)});
 assert.equal(planPart(g().p,'sun',0).ready,false);
 g().mutate(p=>{p.stage++;p.bosses++});
 const write=localStorage.setItem,old=structuredClone(g().p);
 try{
  localStorage.setItem=()=>{throw Error('full')};
  assert.equal(forgePart('sun',0),false);
  assert.deepEqual(g().p,old);
 }finally{localStorage.setItem=write}
 assert.ok(forgePart('sun',0));
 assert.ok(selectSet('jade'));
 assert.equal(forgePart('jade',0),false);
 g().mutate(p=>{p.bosses=13;p.stage=14});
 assert.equal(forgePart('jade',4),false);
 g().mutate(p=>{p.bosses++;p.stage++});
 assert.ok(forgePart('jade',4));
 assert.equal(forgePart('jade',5),false);
 assert.equal(forgePart('jade',3),false);
});
for(const id of heroIds)test(id+' forge, swap, class, upgrade, auto protection and live contact',()=>{
 const hero=heroSets[id].hero;
 g().setClass(hero);
 selectSet(id);
 for(let i=0;i<6;i++){
  assert.ok(forgePart(id,i));
  const key=artKey(id,i),item=planPart(g().p,id,i).owned!;
  assert.equal(item.id,key);
  assert.equal(shouldAutoSalvage(g().p,item),false);
  assert.equal(upgradePreview(item).next.set,id);
  const cmp=compareLootEffects(item,g().p);
  assert.equal(cmp.bonuses[0].to,i+1);
  g().equip(key);
  assert.equal(soloSetCounts(g().p)[id],i+1);
 }
 g().mutate(p=>{p.inventory.push(makeItem('boots',150,8))});
 assert.equal(bestUpgrades(g().p).some(r=>r.slot==='boots'),false);
 const saved=structuredClone(g().p.equipment);
 g().setClass(hero==='ranger'?'runologist':'ranger');
 assert.deepEqual(g().p.equipment,saved);
 g().setClass(hero);
 const s=stats(g().p);
 const bare=structuredClone(g().p);
 for(const part of parts)delete bare.equipment[part]!.set;
 const base=stats(bare);
 assert.ok(id==='sun'?s.hp>base.hp:id==='jade'?s.skillDamage>base.skillDamage:s.crit>base.crit&&s.critDamage>base.critDamage);
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
 try{
  b.spawn();b.toggle();b.phase='fight';b.intro=0;
  const u=b.units[0];u.hp=u.max=1e7;u.guard=0;
  b.hp=b.maxHp/2;
  b.shield=100;b.takeDamage(100);
  const start=b.hp;
  if(id==='jade'){b.cooldowns=[0,0,0];b.skill(2)}
  else for(let i=0;i<3;i++)b.hit(u,100,false,'white','hero');
  if(id==='sun'){assert.ok(b.hp>start);assert.equal(b.perk.sunNext,6)}
  if(id==='crag')assert.equal(b.perk.cragNext,4);
  if(id==='jade'){assert.ok(b.shield>0);assert.equal(b.perk.jadeNext,6)}
  assert.ok(validEncounter(b.snapshot()));
  b.pause();const paused=structuredClone(b.perk);b.update(12);assert.deepEqual(b.perk,paused);
 }finally{b.destroy()}
});

test('old full save and running battle survive selection and failed/duplicate actions',()=>{
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
 try{
  b.spawn();b.toggle();b.update(.05);
  g().mutate(p=>{
   p.encounter=b.snapshot();
   p.equipment.weapon=asSetItem(makeItem('weapon',20,5),'frost');
   p.equipment.weapon.upgrade=4;
   p.equipment.wings=makeItem('wings',3,4);
   p.inventory=[asSetItem(makeItem('boots',20,4),'stone')];
   p.claimed.push('first-boss-relic');
  });
  const old=parseSave(exportSave(),true)!;
  assert.ok(old.encounter);
  assert.ok(selectSet('crag'));
  assert.ok(forgePart('crag',1));
  const next=parseSave(exportSave(),true)!;
  for(const key of ['encounter','claimed','bosses','stage','equipment','progression','gold','gems'] as const)
   assert.deepEqual(next[key],old[key]);
  assert.deepEqual(next.inventory[0],old.inventory[0]);
  assert.equal(next.saga!.n['mat:ice'],old.saga!.n['mat:ice']-1);
  const receipt=next.inventory.at(-1)!;
  assert.equal(receipt.id,'crag-helmet');
  g().equip(receipt.id);g().equip(receipt.id);
  assert.equal(g().p.equipment.helmet!.id,receipt.id);
  g().unequip('helmet');
  assert.equal(g().p.inventory.filter(i=>i.id===receipt.id).length,1);
 }finally{b.destroy()}
});

for(const fps of [30,60,120])for(const auto of [true,false])test('bounded procs '+fps+' fps, auto='+auto,()=>{
 g().setClass('ranger');selectSet('crag');
 for(let i=0;i<6;i++){assert.ok(forgePart('crag',i));g().equip(artKey('crag',i))}
 useGame.setState({auto});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
 try{
  b.spawn();b.toggle();b.phase='fight';b.intro=0;
  for(const u of b.units){u.hp=u.max=1e8;u.guard=0;u.cd=100}
  const triggers=new Set<number>();
  for(let frame=0;frame<fps*10;frame++){
   if(!auto&&frame===1)b.skill(2);
   b.update(1/fps);
   if(b.perk.cragNext)triggers.add(b.perk.cragNext);
  }
  assert.ok(triggers.size>=1&&triggers.size<=3);
  const times=[...triggers];
  for(let i=1;i<times.length;i++)assert.ok(times[i]-times[i-1]>=4-1e-6);
 }finally{b.destroy()}
});

for(const source of ['backpack','storage'] as const)for(const bulk of [false,true])
test('one-time part survives confirmed '+(bulk?'bulk':'single')+' salvage from '+source,()=>{
 const storage=source==='storage';
 if(storage)g().mutate(p=>{p.inventory=Array.from({length:80},()=>makeItem('belt',1,1))});
 assert.ok(selectSet('sun'));
 assert.ok(forgePart('sun',0));
 const item=planPart(g().p,'sun',0).owned!;
 assert.ok((storage?g().p.pendingLoot!:g().p.inventory).includes(item));
 const before=structuredClone(g().p),raw=localStorage.getItem(SAVE_KEY);
 const backup=localStorage.getItem(SAVE_KEY+':before-bulk-salvage');
 if(bulk){
  // Reproduce the exact pre-guard quote, including reward and warning.
  const quote=JSON.stringify([[[source,item,salvageProtection(before,item)]],salvageYield(item)]);
  assert.equal(g().bulkSalvage([item.id],quote),0);
  assert.equal(previewBulkSalvage(g().p,[item.id]),null);
 }else g().salvage(item.id,true);
 assert.deepEqual(g().p,before);
 assert.equal(localStorage.getItem(SAVE_KEY),raw);
 assert.equal(localStorage.getItem(SAVE_KEY+':before-bulk-salvage'),backup);
 useGame.setState({p:parseSave(raw,true)!});
 assert.ok(salvageRestriction(g().p,planPart(g().p,'sun',0).owned!));
 assert.equal(forgePart('sun',0),false);
 for(let i=1;i<6;i++)assert.ok(forgePart('sun',i));
 for(let i=0;i<6;i++)g().equip(artKey('sun',i));
 assert.equal(soloSetCounts(parseSave(exportSave(),true)!).sun,6);
});

test('guard uses exact identity, not legacy lock, and rejects a mixed batch atomically',()=>{
 selectSet('jade');forgePart('jade',5);
 const item=planPart(g().p,'jade',5).owned!;
 assert.ok(salvageRestriction(g().p,{...item,locked:false}));
 for(const changed of [{id:'other'},{set:'sun'},{slot:'boots' as const},{perk:'echo'}])
  assert.equal(salvageRestriction(g().p,{...item,...changed}),undefined);
 const plain={...makeItem('helmet',1,1),locked:true};
 g().mutate(p=>{p.inventory.push(plain)});
 const quote=previewBulkSalvage(g().p,[plain.id])!.quote;
 const before=structuredClone(g().p);
 assert.equal(g().bulkSalvage([plain.id,item.id],quote),0);
 assert.deepEqual(g().p,before);
 assert.equal(g().bulkSalvage([plain.id],quote),1);
});

test('early hunt boots retain identity, upgrade and protection after real reforge and reload',()=>{
 g().mutate(p=>{p.stage=3;p.bosses=2;p.level=2;p.gold=100000});
 selectSet('crag');assert.ok(forgePart('crag',0));
 g().equip('crag-boots');g().upgrade('boots');
 const early=g().p.equipment.boots!;
 assert.equal(early.upgrade,1);
 g().mutate(p=>{p.level=19;p.stage=35});
 const plan=reforgePlan(early,g().p)!;
 assert.ok(reforge('boots'));
 const saved=parseSave(exportSave(),true)!,later=saved.equipment.boots!;
 assert.deepEqual(later,plan.next);
 assert.ok(later.level>early.level&&later.defense>early.defense);
 for(const k of ['id','slot','name','rarity','set','perk','upgrade'] as const)assert.equal(later[k],early[k]);
 assert.ok(salvageRestriction(saved,later));
 assert.equal(soloSetCounts(saved).crag,1);
});

test('manual phase floor: a zero-damage sword hit cannot heal, shield or spend a counter',()=>{
 g().setClass('berserker');selectSet('sun');
 for(let i=0;i<6;i++){assert.ok(forgePart('sun',i));g().equip(artKey('sun',i))}
 g().mutate(p=>{p.stage=21;p.wave=5});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
 try{
  b.spawn();b.toggle();b.phase='fight';b.intro=0;
  const u=b.units[0];u.atk=1;u.guard=0;
  assert.ok(b.scripted);
  b.hit(u,u.max*2);
  assert.ok(u.hp>0&&u.hp<u.max);
  b.hp=.75*b.maxHp;b.perk.sunGuard=1;
  const before={hp:b.hp,shield:b.shield,perk:{...b.perk}};
  assert.equal(b.hit(u,100,false,'white','hero'),0);
  assert.deepEqual({hp:b.hp,shield:b.shield,perk:b.perk},before);
 }finally{b.destroy()}
});

for(const id of heroIds)test(id+' tiers are exclusive to the specialist and survive save round trip',()=>{
 const hero=heroSets[id].hero;
 g().setClass(hero);selectSet(id);
 for(let i=0;i<6;i++){
  assert.ok(forgePart(id,i));g().equip(artKey(id,i));
  const p=parseSave(exportSave(),true)!;
  assert.equal(soloSetCounts(p)[id],i+1);
  const plain=structuredClone(p);
  for(const slot of parts)if(plain.equipment[slot]?.set===id)delete plain.equipment[slot]!.set;
  const s=stats(p),base=stats(plain);
  if(i===0)assert.deepEqual(s,base);
  if(i>=1){
   if(id==='sun')assert.ok(s.hp>base.hp);
   if(id==='jade')assert.ok(s.skillDamage>base.skillDamage);
   if(id==='crag'){
    assert.ok(s.crit>base.crit);
    assert.equal(s.aspd>base.aspd,i>=3);
    assert.equal(s.critDamage>base.critDamage,i>=3);
   }
  }
  p.heroClass=plain.heroClass=hero==='ranger'?'runologist':'ranger';
  assert.deepEqual(stats(p),stats(plain));
 }
});

for(const id of heroIds)test(id+' Arena v2 applies 2/4/6 including regional bonuses exactly once',()=>{
 g().setClass(heroSets[id].hero);
 g().mutate(p=>{
  p.equipment.ring1=asSetItem(makeItem('ring1',10,3),'rune');
  p.equipment.ring2=asSetItem(makeItem('ring2',10,3),'rune');
 });
 assert.ok(selectSet(id));
 for(let i=0;i<6;i++){
  assert.ok(forgePart(id,i));
  g().equip(artKey(id,i));
  if(i%2===0)continue;
  const p=g().p,control=structuredClone(p);
  assert.equal(soloSetCounts(p)[id],i+1);
  for(const slot of parts.slice(0,i+1))delete control.equipment[slot]!.set;
  const build=arenaBuild(p);
  assert.notDeepEqual(stats(p),stats(control));
  const {cp:_,...expected}=stats(p);
  if(id==='crag'&&i>=3){
   assert.equal(expected.aspd,stats(control).aspd*1.12);
   expected.aspd=stats(control).aspd*1.10;
  }
  assert.deepEqual(build.stats,expected);
  assert.deepEqual(build.heroGear,{v:2,id,slots:parts.slice(0,i+1)});
  assert.equal(soloArenaPreview(p).hp,Math.min(1000,expected.hp/10));
  assert.deepEqual(arenaBuild(p,false),arenaBuild(control));
  assert.ok(validArenaBuild(arenaBuild(control)));
  const gear=build.heroGear!;
  for(const invalid of [{...gear,v:3},{...gear,id:'unknown'},{...gear,id:id==='jade'?'sun':'jade'},
   {...gear,slots:['boots','boots']},{...gear,slots:['helmet']},{...gear,slots:['helmet','ring1']},
   {...gear,bonus:100},null,undefined])assert.equal(validArenaBuild({...build,heroGear:invalid}),false);
  assert.equal(validArenaBuild({...build,sets:{...build.sets,storm:10}}),false);
  assert.equal(validArenaBuild({...build,stats:{...build.stats,aspd:build.stats.aspd*1.12}}),false);
  assert.equal(build.sets.rune,2);
  assert.equal(validArenaBuild(build),true);
 }
 if(id==='jade'){
  const p=structuredClone(g().p);
  p.level=110;p.stage=190;p.darkFloor=41;
  const gems=gemBox(p);
  for(const slot of gemSlots)gems.sock[slot]=[gemCode('amethyst',GEM_MAX),null,null];
  const s=darkSlots.findIndex(slot=>slot.stat==='skill'),r=darkRarity.length-1;
  darkBox(p).eq[s]={id:'grimoire',s,r,l:40,u:darkMaxUpgrade(r)};
  boxOf(p,'relics',()=>({lv:{gjallar:RELIC_MAX}}));
  boxOf(p,'runes',()=>({v:1,revision:0,ranks:Array(9).fill(runeRules.rankCosts.length),
   dust:0,passive:null,last:null,path:[2,null,null,0]}));
  const build=arenaBuild(p);
  assert.ok(Math.abs(build.stats.skillDamage-skillDamageMultiplier(p.heroClass,2,maxSkillPowerBonus(p.level))*1.24)<1e-12);
  assert.ok(validArenaBuild(build));
  assert.equal(validArenaBuild({...build,stats:{...build.stats,skillDamage:build.stats.skillDamage+.01}}),false);
 }
});

test('issued gear survives export and reload outside the preview',()=>{
 g().mutate(p=>{p.inventory=Array.from({length:74},()=>makeItem('belt',1,1))});
 for(const id of heroIds){
  assert.ok(selectSet(id));
  for(let i=0;i<6;i++)assert.ok(forgePart(id,i));
 }
 const env={...process.env};
 delete env.NODE_TEST_CONTEXT;
 execFileSync(process.execPath,['--import','tsx','tests/hero-gear-disabled.ts'],{input:exportSave(),env});
});
