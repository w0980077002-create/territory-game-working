/** Monthly card (VIP, 30 days on the server for Stars; 500 gems arrive by mail on activation): a daily gift while the
 * server says it is active. A new card extends the end date. */
import type {Player} from './types';
import {grant,type Reward} from '../saga/rewards';

export const VIP_GIFT:Reward={res:{seal:1},gems:30,horn:2};
const day=(now:number)=>new Date(now).toISOString().slice(0,10);
export const vipGiftReady=(p:Player,vipUntil:string|null|undefined,now=Date.now())=>
 !!vipUntil&&Date.parse(vipUntil)>now&&!p.claimed.includes('vip:'+day(now));
/** Gives today's gift once per UTC day; keeps only the latest 40 receipts. */
export function claimVipGift(p:Player,vipUntil:string|null|undefined,now=Date.now()){
 if(!vipGiftReady(p,vipUntil,now))return false;
 grant(p,VIP_GIFT,now);
 p.claimed.push('vip:'+day(now));
 const vips=p.claimed.filter(id=>id.startsWith('vip:'));
 if(vips.length>40){const drop=new Set(vips.slice(0,vips.length-40));p.claimed=p.claimed.filter(id=>!drop.has(id));}
 return true;
}
