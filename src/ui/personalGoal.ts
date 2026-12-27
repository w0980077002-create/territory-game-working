import type {Player} from '../core/types';
import {bestUpgrades} from '../core/store';
import {xpNeeded,stageLabel} from '../core/formulas';
import {canClaimHonor,honorRank} from '../saga/honor';
import {runeRules} from '../saga/runes';
import {balanceOf} from '../saga/soloEconomy';
import {heroTracks,trackClaimed,wingRank,wingRules} from '../saga/soloProgress';

export function personalGoal(p:Player){
 const rank=honorRank(p);
 const ready=heroTracks.reduce((n,t)=>n+t.targets.filter((v,i)=>t.value(p)>=v&&!trackClaimed(p,t.id,i)).length,0);
 const xp=xpNeeded(p.level);
 const feathers=balanceOf(p,'wing'),cost=wingRules.cost[wingRank(p)];
 const scrolls=balanceOf(p,'scroll');
 function pick(){
  if(canClaimHonor(p,rank+1))return {id:'honor',route:'honor',value:''} as const;
  if(bestUpgrades(p).length)return {id:'gear',route:'inventory',value:''} as const;
  if(p.equipment.wings&&cost&&feathers>=cost)return {id:'wing',route:'wings',value:feathers+'/'+cost} as const;
  if(scrolls>=runeRules.summon)return {id:'runes',route:'skills',value:scrolls+'/'+runeRules.summon} as const;
  if(p.stage<=60&&p.xp<xp*.8)return {id:'chapter',route:'campaign',value:stageLabel(p.stage)} as const;
  return {id:'level',route:'hero',value:String(p.level+1)} as const;
 }
 return {rank,ready,xp,goal:pick()};
}
