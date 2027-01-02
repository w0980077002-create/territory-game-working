import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installHeadless} from '../scripts/sim/bot';
import {freshPlayer,parseSave,makeUnique,makePerkItem} from '../src/core/store';
import {gearRules,namedDrop} from '../src/core/gear';
import {recordCollection,wingLookList} from '../src/saga/collections';
import {lairTrophies,lairTrophy} from '../src/saga/lair';
import {stats} from '../src/core/formulas';
import {trophyKey,trophySources} from '../src/ui/trophySources';

installHeadless();
test('each trophy route resolves to real drops and keeper rewards without a write',()=>{
 const p=freshPlayer(),before=structuredClone(p);
 for(const {mode,items} of trophySources(p)){
  let low=0;
  const ids=gearRules.drops[mode].map(({chance})=>{
   const id=namedDrop(mode,low+chance/2)!;low+=chance;
   return trophyKey(makeUnique(id,3,mode));
  });
  if(mode==='dungeon')for(const keeper of Object.keys(lairTrophies)){
   ids.push(trophyKey(makePerkItem(lairTrophy(keeper)!,3,keeper)));
  }
  assert.deepEqual(items.map(i=>i.key),ids);
  assert.ok(items.every(i=>!i.found));
 }
 assert.deepEqual(p,before);
});
test('registry survives removal, class selection and reload, preview has no stat effects',()=>{
 const p=freshPlayer();p.stage=61;
 p.inventory.push(makeUnique('storm_ring',5,'campaign'));
 recordCollection(p);p.inventory=[];p.claimed.push('first-boss-relic');
 const q=parseSave(JSON.stringify(p))!;
 for(const hero of ['berserker','ranger','runologist'] as const){
  q.heroClass=hero;const before=structuredClone(q),s=stats(q);
  assert.equal(wingLookList.filter(l=>l.unlocked(q)).length,4);
  assert.ok(trophySources(q)[0].items.every(i=>i.found));
  assert.deepEqual(stats(q),s);assert.deepEqual(q,before);
 }
});
