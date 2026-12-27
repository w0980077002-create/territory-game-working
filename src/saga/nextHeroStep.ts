import type {Player} from '../core/types';
import {activityReady} from './activity';
import {dailyGiftReceived} from './events';
import {dailyView,dayOf,weeklyView} from './quests';

export type NextStepKind='trophy'|'chapter'|'firstBoss'|'gift'|'daily'|'weekly'|'campaign';
export interface NextStep {kind:NextStepKind;itemId?:string;daily:{claimed:number;total:number};weekly:{claimed:number;total:number}}

/** Navigation only. This view reads existing save-derived progress and never writes, grants or starts a battle. */
export function nextHeroStep(p:Player,now=Date.now()):NextStep{
 const daily=dailyView(p,now),weekly=weeklyView(p,now);
 const summary={daily:{claimed:daily.filter(q=>q.claimed).length,total:daily.length},weekly:{claimed:weekly.filter(q=>q.claimed).length,total:weekly.length}};
 const offer=p.rewardOffer;
 if(offer&&!offer.resolved&&[...p.inventory,...(p.pendingLoot??[])].some(i=>i.id===offer.itemId))
  return {...summary,kind:'trophy',itemId:offer.itemId};
 if(p.bosses>p.mission)return {...summary,kind:'chapter'};
 if(p.bosses===0)return {...summary,kind:'firstBoss'};
 if(!dailyGiftReceived(p,dayOf(now)))return {...summary,kind:'gift'};
 if(daily.some(q=>q.done&&!q.claimed)||activityReady(p,now))return {...summary,kind:'daily'};
 if(weekly.some(q=>q.done&&!q.claimed))return {...summary,kind:'weekly'};
 return {...summary,kind:'campaign'};
}
