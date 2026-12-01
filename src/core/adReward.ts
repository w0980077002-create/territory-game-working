/** Voluntary rewarded ads: each place of the game has its own daily limit of provider-confirmed views (UTC day) and its
 * own themed bonus, shown before the view. Only existing resources; no seals, relic shards, gems or paid looks. */
import type {Player} from './types';
import {grant,regionMaterial,rewardText,type Reward} from '../saga/rewards';

export const AD_PLACES=['privileges','dragon','daily','pve','forge','companions','horn','wings','dark'] as const;
export type AdPlace=typeof AD_PLACES[number];
/** Daily limits; the server holds the same numbers (vvr.ad_place_limit). */
export const AD_LIMITS:Record<AdPlace,number>={privileges:10,dragon:2,daily:1,pve:2,forge:1,companions:1,horn:1,wings:1,dark:1};

/** Value of a view ≈ 5–10 gems at Shop prices; all twenty views of a day together stay near half of the cheapest
 * 50 ⭐ daily gift, so ads are a convenience rather than a replacement for purchases. */
export function adReward(p:Player,place:AdPlace,n:number):Reward{
 const mats=(k:number)=>({[regionMaterial(p)]:k});
 switch(place){
  case 'privileges':return [{gold:300},{mats:mats(2)},{horn:2},{chaosite:5},{gold:300},{mats:mats(2)},{solo:{soul:3}},{gold:300},
   {res:{ess:2}},{horn:2}][Math.min(Math.max(n,1),10)-1];
  case 'dragon':return {gold:150,mats:mats(2)};
  case 'daily':return {gold:200,solo:{awakeShard:5}};
  case 'pve':return {mats:mats(3)};
  case 'forge':return {gold:100,mats:mats(2)};
  case 'companions':return {solo:{soul:4}};
  case 'horn':return {horn:3,chaosite:3};
  case 'wings':return {solo:{wing:6}};
  case 'dark':return {res:{ess:3}};
 }
}
export type AdReceipt={attempt:string;day:string;n:number;place?:string};
const receipt=(attempt:string)=>'ad:'+attempt;
const isPlace=(v:unknown):v is AdPlace=>AD_PLACES.includes(v as AdPlace);
/** Applies each confirmed view once; returns the text of what was given. */
export function applyAdReceipts(p:Player,receipts:readonly AdReceipt[],now=Date.now(),rewards?:Reward[]){
 const given:string[]=[];
 for(const r of receipts){
  const place=r.place??'privileges';
  if(!isPlace(place)||!Number.isInteger(r.n)||r.n<1||r.n>AD_LIMITS[place]||p.claimed.includes(receipt(r.attempt)))continue;
  const reward=adReward(p,place,r.n);
  grant(p,reward,now);
  p.claimed.push(receipt(r.attempt));
  given.push(rewardText(reward));
  rewards?.push(reward);
 }
 // The server lists confirmations of today and yesterday only (at most 2 × 20); older ad receipts are no longer needed.
 const ads=p.claimed.filter(id=>id.startsWith('ad:'));
 if(ads.length>80){const drop=new Set(ads.slice(0,ads.length-80));p.claimed=p.claimed.filter(id=>!drop.has(id));}
 return given;
}
