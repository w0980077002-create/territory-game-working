import {equippedParts} from '../saga/heroSets';
import type {Player} from '../core/types';
import {odinCallMaxLevel,odinCallSeconds,skillPowerMultiplier,stats} from '../core/formulas';
import {pvpBuild} from '../arena/hero';
import {combatAura} from '../dark/rules';
import {skillData} from '../data/catalog';
import {hasPerk,setCounts} from '../saga/gear';
import {runeMultiplier} from '../saga/runes';
import {chooseSpec,specOf} from '../saga/specs';

// Only the specialization changes. Equipment, talents and active rune variants stay as worn.
export function schoolPreview(player:Player,index:number){
 const p=structuredClone(player);
 chooseSpec(p,index);
 const attributes=stats(p),rate=combatAura(p).cooldownRate,fast=setCounts(p).rune>=4;
 const arena=pvpBuild(p);
 const jade=p.heroClass==='runologist'&&equippedParts(p,'jade')>=4;
 const skills=skillData.map(({cd,name},id)=>{
  const recovery=cd*(jade?.8:1);
  const level=p.skills[id],power=runeMultiplier(p,id);
  // Per-hit attack percentage before target mitigation or situational combat modifiers.
  const effect=(lv:number)=>id===1?odinCallSeconds(lv,hasPerk(p,'echo')):
   (id===0?2.2:1.2)*skillPowerMultiplier(lv)*power*attributes.skillDamage*100;
  const max=id===1&&level>=odinCallMaxLevel;
  return {name,id,level,current:effect(level),next:max?null:effect(level+1),
   cost:max?null:120*level,variant:id*3+p.runes[id],power,
   // Battle.tick and heroCombat.startSkill use different four-piece modifiers.
   solo:recovery*(fast?.85:1)/rate,arena:cd/(arena.aura.cooldownRate*(fast?1.15:1))};
 });
 return {spec:specOf(p),attributes,arenaSpeed:arena.stats.aspd,skills};
}
