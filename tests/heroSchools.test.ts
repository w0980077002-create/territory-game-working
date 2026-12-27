import words from '../src/i18n/hero-schools.json';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hero} from '../scripts/sim/arena';
import {createFighter} from '../server/arena/duel';
import {arenaBuild} from '../src/arena/hero';
import {resolveHeroTurn} from '../src/arena/heroCombat';
import {freshPlayer,parseSave} from '../src/core/store';
import {odinCallMaxLevel,odinCallSeconds,skillPowerMultiplier,stats} from '../src/core/formulas';
import {chooseSpec,specId} from '../src/saga/specs';
import {grantSolo} from '../src/saga/soloEconomy';
import {applyRuneAction,runeState} from '../src/saga/runes';
import {schoolPreview} from '../src/ui/schoolPreview';

test('a legacy save can inspect both schools without creating progress or changing the active build',()=>{
 const raw=freshPlayer();
 delete raw.saga;
 const p=parseSave(JSON.stringify(raw))!;
 const before=structuredClone(p);
 assert.equal(schoolPreview(p,1).spec.id,'bastion');
 assert.equal(schoolPreview(p,0).spec.id,'onslaught');
 assert.deepEqual(p,before);
 assert.deepEqual(parseSave(JSON.stringify(p))!.skills,p.skills);
});

test('six previews match Solo and Arena with the same legacy gear, rune rank and class switches',()=>{
 const p=hero(100,true);
 grantSolo(p,'scroll',20);p.runes[0]=0;
 assert.ok(applyRuneAction(p,{kind:'summon'},runeState(p).revision,()=>0));
 assert.ok(schoolPreview(p,0).skills[0].power>1);
 for(const role of ['berserker','ranger','runologist'] as const){
  p.heroClass=role;
  for(const index of [1,0]){
   const before=structuredClone(p),preview=schoolPreview(p,index);
   assert.deepEqual(p,before);
   chooseSpec(p,index);
   const build=arenaBuild(p);
   assert.equal(preview.spec.id,specId(p));
   assert.equal(build.spec,preview.spec.id);
   assert.deepEqual(preview.attributes,stats(p));
   const {cp:_,...combat}=preview.attributes;
   assert.deepEqual(combat,build.stats);
   assert.equal(build.sets.rune,4);
   for(const k of preview.skills){
    assert.equal(k.power,build.runePower[k.id]);
    assert.ok(Math.abs(k.solo-[6,12,10][k.id]*.85/build.aura.cooldownRate)<1e-9);
    const effect=(lv:number)=>k.id===1?odinCallSeconds(lv,false):
     [2.2,0,1.2][k.id]*skillPowerMultiplier(lv)*build.runePower[k.id]*combat.skillDamage*100;
    assert.equal(k.current,effect(k.level));
    assert.equal(k.next,effect(k.level+1));
    const fighter=(id:string)=>createFighter({id,name:id,level:p.level,rating:1000,hero:role,kit:'balanced',controller:id,build},0);
    const a=fighter('a'),skill=(['strike','call','hammer'] as const)[k.id];
    a.ready[skill]=0;
    resolveHeroTurn(a,fighter('b'),{attack:'head',blocks:['chest','legs'],skill},['chest','legs'],10000,()=>.99,()=>{});
    assert.ok(Math.abs(a.ready[skill]-10000-k.arena*1000)<1e-8);
   }
  }
 }
});

test('Call stops at its existing duration cap and offers no further purchase',()=>{
 const p=freshPlayer();
 p.skills[1]=odinCallMaxLevel;
 const call=schoolPreview(p,0).skills[1];
 assert.equal(call.next,null);
 assert.equal(call.cost,null);
 assert.equal(call.current,odinCallSeconds(odinCallMaxLevel,false));
});

test('school copy covers both languages for every build and hint',()=>{
 assert.deepEqual(Object.keys(words.en).sort(),Object.keys(words.ru).sort());
 for(const label of Object.values(words.en)){
  assert.ok(label.trim());
  assert.doesNotMatch(label,/[а-яё]/i);
 }
});
