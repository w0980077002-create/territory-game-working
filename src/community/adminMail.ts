import type {Player} from '../core/types';
import {boxOf,peekBox} from '../saga/save';
import {grant,type Reward} from '../saga/rewards';
import {community} from './client';

/** A gift from the administration: only resources the server whitelists (never withdrawable red diamonds). */
export interface AdminGift {gold?:number;gems?:number;chaosite?:number;horn?:number;tokens?:number;res?:Record<string,number>;mats?:Record<string,number>}
export interface AdminLetter {id:string;subject:string;body:string;payload:AdminGift;createdAt:string;expiresAt:string;claimed:boolean}
type AppliedBox={keys:string[]};

export const giftReward=(g:AdminGift):Reward=>({...(g.gold?{gold:g.gold}:{}),...(g.gems?{gems:g.gems}:{}),...(g.chaosite?{chaosite:g.chaosite}:{}),
 ...(g.horn?{horn:g.horn}:{}),...(g.tokens?{tokens:g.tokens}:{}),...(g.res?{res:g.res}:{}),...(g.mats?{mats:g.mats}:{})} as Reward);
export const hasGift=(g:AdminGift)=>Object.keys(g??{}).length>0;
export function adminLetterApplied(p:Player,id:string){
 const keys=peekBox<AppliedBox>(p,'adminMail')?.keys;
 return Array.isArray(keys)&&keys.includes(id);
}
/** Applies a server-confirmed gift to the save once (call inside a mutation). */
export function applyAdminLetter(p:Player,id:string,gift:AdminGift){
 if(adminLetterApplied(p,id))return false;
 const box=boxOf<AppliedBox>(p,'adminMail',()=>({keys:[]}));
 if(!Array.isArray(box.keys))box.keys=[];
 box.keys.push(id);
 if(box.keys.length>500)box.keys.splice(0,box.keys.length-500);
 grant(p,giftReward(gift));
 return true;
}
export const adminInbox=(signal?:AbortSignal)=>community<AdminLetter[]>('mail_inbox',{},signal??AbortSignal.timeout(8000));
export const claimAdminLetter=(mail:string)=>community<{status:string;id?:string;payload?:AdminGift}>('mail_claim',{mail},AbortSignal.timeout(8000));
/** Letters that still need the player: unclaimed, or claimed on the server but not yet in this save. */
export const pendingAdminLetters=(p:Player,letters:AdminLetter[])=>letters.filter(l=>hasGift(l.payload)?!adminLetterApplied(p,l.id):!l.claimed);

export type PromoStatus='ok'|'already'|'unknown'|'expired'|'not_started'|'exhausted'|'disabled'|'throttled';
/** A gift promo code: on success the server puts an ordinary administration letter with the gift into the inbox. */
export const redeemPromo=(code:string)=>community<{status:PromoStatus;mail?:string}>('promo_redeem',{code},AbortSignal.timeout(8000));
export const promoText:Record<PromoStatus,string>={
 ok:'Промокод принят · подарок в письме ниже',already:'Этот промокод уже активирован · подарок в письме ниже',
 unknown:'Такого промокода нет',expired:'Срок промокода истёк',not_started:'Промокод ещё не действует',
 exhausted:'Промокод уже использован максимальное число раз',disabled:'Промокод отключён',
 throttled:'Слишком много попыток · попробуйте через 15 минут',
};
/** Player input: letters, digits, hyphens and spaces (spaces are dropped by the server), 4–31 characters. */
export const promoInputValid=(code:string)=>/^[A-Za-z0-9][A-Za-z0-9 -]{2,30}$/.test(code.trim());
