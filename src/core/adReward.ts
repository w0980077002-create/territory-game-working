/** Voluntary rewarded ads: up to 3 provider-confirmed views per UTC day, each with a useful game bonus. */
import type {Player} from './types';
import {grant,regionMaterial,rewardText,type Reward} from '../saga/rewards';

/** Value per view ≈ 5–6 gems (≈ $0.03 at the best Stars tier); a rewarded view earns the project well below that, so
 * the daily cap keeps ads a convenience rather than a replacement for purchases. */
export function adReward(p:Player,n:number):Reward{
 if(n===1)return {gold:300};
 if(n===2)return {mats:{[regionMaterial(p)]:2}};
 return {horn:2};
}
export type AdReceipt={attempt:string;day:string;n:number};
const receipt=(attempt:string)=>'ad:'+attempt;
/** Applies each confirmed view once; returns the text of what was given. */
export function applyAdReceipts(p:Player,receipts:readonly AdReceipt[],now=Date.now()){
 const given:string[]=[];
 for(const r of receipts){
  if(!Number.isInteger(r.n)||r.n<1||r.n>3||p.claimed.includes(receipt(r.attempt)))continue;
  const reward=adReward(p,r.n);
  grant(p,reward,now);
  p.claimed.push(receipt(r.attempt));
  given.push(rewardText(reward));
 }
  // The server lists at most 21 confirmations (7 days × 3); older ad receipts are no longer needed.
 const ads=p.claimed.filter(id=>id.startsWith('ad:'));
 if(ads.length>40){const drop=new Set(ads.slice(0,ads.length-40));p.claimed=p.claimed.filter(id=>!drop.has(id));}
 return given;
}
