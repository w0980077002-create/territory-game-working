/**
 * Measurements of #81 (Царство тьмы, chapter rewards): pure helpers that turn saved game state into analytics facts.
 * They only observe the state; nothing here grants, spends or changes a save.
 */
import type {Player} from './types';
import type {AnalyticsData,AnalyticsKind} from './analyticsBus';
import {REALM_COST,realmLast,realmRun,realmSelected,roomReward,ROOMS} from '../dark/realm';

/** Chaosite on hand in the bands of the owner's question: below the entry price (0–4), a few runs, many runs. */
export function chaositeBand(n:number){
 return n<REALM_COST?'0-4':n<25?'5-24':n<100?'25-99':n<1000?'100-999':'1000+';
}

/** What the realm screen shows when it opens: the band, the chosen floor and whether it is the first clear. */
export function realmOpenData(p:Player):AnalyticsData{
 const floor=realmSelected(p);
 return {band:chaositeBand(p.chaosite),floor,first:floor===p.darkFloor,short:Math.max(0,REALM_COST-p.chaosite)};
}

/** The bonus of a floor's first clear, from the same formula that grants it (the lord's room of roomReward). */
export function firstWinBonus(floor:number){
 const first=roomReward(floor,ROOMS,true),repeat=roomReward(floor,ROOMS,false);
 return {items:first.items,gemGuaranteed:first.gemChance>=1,repeatItems:repeat.items,repeatGemChance:repeat.gemChance};
}

export type RealmMoment={runId?:string;floor?:number;first?:boolean;resultId?:string;fresh?:boolean;win?:boolean;rooms?:number;resultFloor?:number};
export function realmMoment(p:Player):RealmMoment{
 const run=realmRun(p),last=realmLast(p);
 return {runId:run?.runId,floor:run?.f,first:run?run.f===p.darkFloor:undefined,
  resultId:last?.resultId,fresh:last?!last.ack:undefined,win:last?.win,rooms:last?.rooms,resultFloor:last?.f};
}

/** A run that appeared in the saved state has started; a new unacknowledged result means the run has ended
 * (victory, defeat or leaving). Reloading the same state reports nothing. */
export function realmEvents(prev:RealmMoment,next:RealmMoment):[AnalyticsKind,AnalyticsData][]{
 const out:[AnalyticsKind,AnalyticsData][]=[];
 if(next.runId&&next.runId!==prev.runId)out.push(['realm_run',{phase:'start',floor:next.floor!,first:next.first!}]);
 if(next.resultId&&next.fresh&&next.resultId!==prev.resultId){
  const first=prev.runId&&prev.floor===next.resultFloor?prev.first!:false;
  out.push(['realm_run',{phase:'finish',floor:next.resultFloor!,first,win:!!next.win,rooms:next.rooms??0}]);
 }
 return out;
}

/** The chapter reward fact, reported after the save that granted it. */
export function chapterRewardData(mission:number,stage:number,gems:number):AnalyticsData{
 return {mission:mission+1,stage,first:mission===0,gems};
}
