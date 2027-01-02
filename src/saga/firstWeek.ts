import type {Player} from '../core/types';
import {miniIds} from '../data/catalog';
import {squadState} from '../dark/rules';
import {dailyGift,hasReceivedDailyGift} from './events';
import {honorRank,honorRanks} from './honor';
import {lairCleared,lairRules,isPaidLairAttempt} from './lair';
import {runeBonuses,runeRules} from './runes';
import {count} from './save';
import {balanceOf} from './soloEconomy';

// Suggested order only. A save has no reliable first-login timestamp.
export function firstWeek(p:Player,day:string){
 const item=p.inventory.length||p.pendingLoot?.length;
 const first=honorRanks[1],scrolls=balanceOf(p,'scroll');
 const done=miniIds.some(id=>lairCleared(p,id));
 const spent=isPaidLairAttempt(p.lairAttempt);
 return [
  {day:1,key:'fight',done:p.kills>0||p.bosses>0,route:'campaign'},
  {day:1,key:'boss',done:p.bosses>0||p.stage>1,route:'campaign'},
  {day:1,key:'equip',done:count(p,'carnival:equip')>0,route:item?'inventory':'campaign',hint:item?'pack':'loot'},
  {day:2,key:'gift',done:hasReceivedDailyGift(p),route:'rewards',hint:'today',value:dailyGift(Date.parse(day)).base.gold},
  {day:2,key:'honor',done:honorRank(p)>0,route:'honor',value:[first.stage,first.level,first.gold].join(' / '),hint:'needs'},
  {day:3,key:'forge',done:p.forge>1,route:'forge',value:100*p.forge,hint:'gold'},
  {day:4,key:'squad',done:Object.values(squadState(p).own).some(pet=>pet.lv>1),route:'companions'},
  {day:5,key:'runes',done:runeBonuses(p).rank>0,route:'skills',hint:'scrolls',value:scrolls+'/'+runeRules.summon},
  {day:6,key:'wings',done:!!p.equipment.wings||p.claimed.includes('wings'),route:'wings',hint:'free'},
  {day:7,key:'hunt',done,route:'lair',hint:spent?'resume':'entry',value:spent?undefined:lairRules.entry},
 ] as const;
}
