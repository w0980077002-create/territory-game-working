// Run in a fresh process without NODE_TEST_CONTEXT using an actual preview export.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installHeadless} from '../scripts/sim/bot';
import {useGame,exportSave,parseSave,previewBulkSalvage,salvageProtection,salvageYield,
 salvageRestriction,shouldAutoSalvage} from '../src/core/store';
import {gearPreview} from '../src/saga/heroSets';
import {forgePart,hunt,selectSet} from '../src/saga/hunt';
import {soloSetCounts} from '../src/saga/gear';

installHeadless();
assert.equal(gearPreview,false);
const g=useGame.getState,p=parseSave(readFileSync(0,'utf8'),true);
assert.ok(p);
useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
assert.equal(selectSet('sun'),false);
assert.equal(forgePart('sun',0),false);
const made=hunt(p).made;
assert.equal(made.length,18);
const plain=p.inventory[0];
assert.equal(salvageRestriction(p,plain),undefined);
for(const [source,items] of [['backpack',p.inventory],['storage',p.pendingLoot!]] as const){
 const issued=items.filter(i=>made.includes(i.id));
 assert.equal(issued.length,source==='backpack'?6:12);
 for(const item of issued){
  assert.ok(salvageRestriction(p,{...item,locked:false}));
  assert.equal(shouldAutoSalvage(p,item),false);
  assert.equal(previewBulkSalvage(p,[item.id]),null);
  assert.equal(previewBulkSalvage(p,[plain.id,item.id]),null);
  const quote:string=JSON.stringify([[[source,item,salvageProtection(p,item)]],salvageYield(item)]);
  const before=structuredClone(g().p);
  g().salvage(item.id,true);
  assert.equal(g().bulkSalvage([item.id],quote),0);
  assert.deepEqual(g().p,before);
 }
}
const quote=previewBulkSalvage(p,[plain.id])!.quote;
assert.equal(g().bulkSalvage([plain.id],quote),1);
g().salvage(p.inventory[1].id,true);
assert.equal(g().p.inventory.length,78);
for(const key of made.filter(key=>key.startsWith('sun-')))g().equip(key);
const saved=parseSave(exportSave(),true)!;
assert.deepEqual(hunt(saved).made,made);
assert.equal(Object.values(saved.equipment).filter(item=>item?.set==='sun').length,6);
assert.equal(soloSetCounts(saved).sun,0);
const all=[...saved.inventory,...saved.pendingLoot!,...Object.values(saved.equipment)];
for(const key of made){
 const item=all.find(i=>i?.id===key);
 assert.ok(item&&salvageRestriction(saved,item));
}
