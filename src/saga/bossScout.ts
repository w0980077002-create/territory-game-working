import type {Fighter,Player} from '../core/types';
import {campaignBossReward,guaranteedBossTrophy} from '../core/store';
import {bossPatterns,nextPattern} from '../game/BossPatterns';
import {encounterBriefs} from '../game/Chapter';
import {campaignPlan,regionIndex,stageInRegion,STAGES_PER_REGION} from './regions';
import {perks,sets,type PerkId} from './gear';
import {hasFlag} from './save';
import type {Reward} from './rewards';

/**
 * What a hero can learn about the boss ahead before the fight. Read-only: the attacks come from the function the battle
 * itself asks, the reward from the one that pays it, so the card cannot promise anything else.
 */
export interface ScoutMove {ability:string;/** Blows in one attack. */blows:number;/** The longest wind-up. */slow:boolean;/** Heals the boss unless broken. */heals:boolean}
export interface BossScout {phases:ScoutMove[][];/** His blows are drawn on the ground beforehand. */marks:boolean;/** The first boss has her own advice, the one shown in the fight. */advice?:string;reward:Reward;/** Only a trophy the victory is sure to give: a named thing, or armour of the set with this name. */trophy?:SureTrophy}
export interface SureTrophy {name:string;setArmor?:true}

/** Roman captains and beasts at the frontier fight without a script, with one attack at a time (Battle.enemyAbility). */
const plain:Record<string,readonly [string,string]>={
 '06_red_crest_legionary':['Римская черепаха','Римская черепаха'],
 '08_armored_boar':['Таран','Таран'],
 '07_purple_mage':['Тёмная сфера','Теневой залп'],
};
/** The first boss is outside the common scripts: one attack of her own in each phase (Battle.chapterBoss). */
const matriarch=['Ловчая сеть','Ледяной кокон','Ядовитый прилив'];
function phasesOf(stage:number):ScoutMove[][]{
 if(stage<=1)return matriarch.map(ability=>[{ability,blows:1,slow:false,heals:false}]);
 const plan=campaignPlan(stage,5),id=plan.units[0].id;
 return [1,2,3].map(bossPhase=>{
  const moves=new Map<string,ScoutMove>();
  // The Fungal King drinks from every blow once enraged (Battle.lordEcho), not only from the two that show it.
  // The longest order has four attacks; twelve steps show every order whole.
  for(let strikes=0;strikes<12;strikes++){
   const p=nextPattern({id,bossPhase,strikes} as Fighter,plan.ultimates);
   if(p&&!moves.has(p.ability))moves.set(p.ability,{ability:p.ability,blows:p.beats.length,slow:p.kind==='crush',heals:!!p.drains||id==='fungal_king'&&bossPhase>1});
  }
  const simple=plain[id]?.[bossPhase>1?1:0];
  if(!moves.size&&simple)moves.set(simple,{ability:simple,blows:1,slow:false,heals:false});
  return [...moves.values()];
 });
}
const lords:readonly (PerkId|undefined)[]=[undefined,'cutlass','crown','echo','aquila','heart'];
/** The lord of a land surely leaves his named thing once; the first lord leaves armour of his set. */
function sureTrophy(p:Player):SureTrophy|undefined{
 const first=guaranteedBossTrophy(p);if(first)return {name:first};
 if(stageInRegion(p.stage)!==STAGES_PER_REGION)return;
 const land=regionIndex(p.stage),perk=lords[land%lords.length];
 if(perk)return hasFlag(p,'perk:'+perk)?undefined:{name:perks[perk].name};
 return hasFlag(p,'finale:'+land)?undefined:{name:sets.frost.name,setArmor:true};
}
export const bossScout=(p:Player,now=Date.now()):BossScout=>({phases:phasesOf(p.stage),marks:p.stage>1&&Object.hasOwn(bossPatterns,campaignPlan(p.stage,5).units[0].id),advice:p.stage<=1?encounterBriefs[4].hint:undefined,reward:campaignBossReward(p,now),trophy:sureTrophy(p)});
