// Owner-side only. Never load progression from /backup, local storage, or a request.
// The transaction must lock the account and consume the event together with
// seal_gear_snapshot. No live source of verified Solo balances is enabled.
import type {Player} from '../../src/core/types';
import {upgradePreview} from '../../src/core/forge';
import {bumpCount} from '../../src/saga/save';
import {hunt,applyRecipe} from '../../src/saga/hunt';
import {heroIds,issuedHeroSet,parts,type HeroSet} from '../../src/saga/heroSets';

type Action={kind:'forge';set:HeroSet;index:number}|{kind:'upgrade';slot:typeof parts[number];id:string;rank:number};
export type VerifiedEvent={owner:string;revision:number;request:string;before:Player;action:Action};
type Authority={
 lockVerifiedEvent:(owner:string,request:string)=>Promise<VerifiedEvent|null>;
 consumeAndSeal:(event:VerifiedEvent,raw:string)=>Promise<number>;
};
export async function applyVerifiedGear(tx:Authority,owner:string,request:string,expected:number){
 const event=await tx.lockVerifiedEvent(owner,request);
 if(!event||event.owner!==owner||event.request!==request||event.revision!==expected)throw Error('unverified_event');
 const p=structuredClone(event.before),a=event.action;
 if(a.kind==='forge'){
  const {set,index}=a;
  if(!heroIds.includes(set)||!Number.isInteger(index)||!parts[index]||hunt(p).target!==set)throw Error('invalid_recipe');
  if(!applyRecipe(p,set,index))throw Error('insufficient_progress');
 }else if(a.kind==='upgrade'&&parts.includes(a.slot)){
  const item=p.equipment[a.slot];
  if(!item||!issuedHeroSet(item)||item.id!==a.id||item.slot!==a.slot||item.upgrade!==a.rank)throw Error('wrong_item');
  const {cost,next}=upgradePreview(item);
  if(!Number.isSafeInteger(cost)||cost<=0||!Number.isFinite(p.gold)||p.gold<cost)throw Error('insufficient_gold');
  p.gold-=cost;p.equipment[a.slot]=next;bumpCount(p,'upgrade');
 }else throw Error('invalid_action');
 return tx.consumeAndSeal(event,JSON.stringify(p));
}
