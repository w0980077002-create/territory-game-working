import {community} from './client';
import {parseFactionWeek,type Faction} from './factionWeekModel';
export type {Faction,FactionWeek} from './factionWeekModel';
export async function readFactionWeek(choice?:{faction:Faction;weekStart:string},signal?:AbortSignal){
 return parseFactionWeek(await community<unknown>('faction_week',choice??{},signal&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,AbortSignal.timeout(7500)]):signal??AbortSignal.timeout?.(7500)));
}
