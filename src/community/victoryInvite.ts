import {personalInviteUrl} from './growthShare';
import type {Player} from '../core/types';

// A local achievement is a caption only, never proof for a referral or reward.
export function firstTrophy(p:Player){
 return p.stage>=2&&p.bosses>0&&p.claimed.includes('first-boss-relic');
}
// The server has already authenticated the referrals response. This additional
// consistency check prevents a mixed tab/account from using another invitation.
export function victoryInvite(session:string,start:unknown,now=Date.now()){
 try{
  const [raw,sig,extra]=session.split('.');
  if(!raw||!sig||extra!==undefined)return null;
  const {version,player,expires}=JSON.parse(atob(raw.replace(/-/g,'+').replace(/_/g,'/')));
  if(version!==1||!Number.isSafeInteger(expires)||expires<=now||
     typeof player!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(player)||
     start!=='ref_'+player)return null;
  return personalInviteUrl(start);
 }catch{return null}
}
