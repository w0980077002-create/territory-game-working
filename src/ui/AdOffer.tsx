import {useEffect,useState} from 'react';
import {useGame} from '../core/store';
import {platform} from '../platform';
import {communityEnabled} from '../community/client';
import {adOutcomeText,adsAvailable,adsLeft,claimAdRewards,forgetAdsAvailability,onAdsLeft,watchRewardedAd} from '../community/ads';
import {AD_LIMITS,adReward,type AdPlace} from '../core/adReward';
import {rewardText} from '../saga/rewards';
import {hornRoomShort} from '../saga/gift';
import './adOffer.css';

/** A voluntary rewarded view in one place of the game. Nothing plays until the player taps «Смотреть»; the bonus is shown
 * beforehand and is given only after Monetag's server-confirmed postback. Hidden when ads are off or today's views are used. */
export function AdOffer({place,label,leave}:{place:AdPlace;label?:string;
 /** Closes a modal <dialog> around the card before the show: under its top layer the ad could be neither watched nor
  * closed. The result then comes as a notice, the reward in its own window. */
 leave?:()=>void}){
 const p=useGame(s=>s.p);
 const [ready,setReady]=useState(false);
 const [left,setLeft]=useState(()=>adsLeft()?.[place]);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 useEffect(()=>{
  if(!communityEnabled||!platform().auth.signed())return;
  let live=true;
  const off=onAdsLeft(()=>{if(live)setLeft(adsLeft()?.[place])});
  void adsAvailable().then(r=>{
   if(!live||!r)return;
   setReady(true);
   void claimAdRewards().catch(()=>undefined);
  });
  return ()=>{live=false;off()};
 },[place]);
 if(!ready||left===undefined||(left<=0&&!message))return null;
 const n=AD_LIMITS[place]-left+1,reward=adReward(p,place,n);
 if(left>0&&reward.horn&&hornRoomShort(p,{horn:reward.horn})!==undefined&&!message)return null;
 async function watch(){
  if(busy)return;
  setBusy(true);setMessage('Проверяем просмотр…');
  leave?.();
  const r=await watchRewardedAd(place);
  forgetAdsAvailability();
  if(leave){if(r.status!=='given')useGame.getState().notice(adOutcomeText(r));return}
  setMessage(adOutcomeText(r));
  setBusy(false);
 }
 return <div className="ad-offer" data-ad-place={place}>
  {left>0&&<>
   <span className="ad-offer-text"><b>{label??'Реклама по желанию'}</b>
    <span>За просмотр: {rewardText(reward)}</span>
    <small>Осталось сегодня: {left} из {AD_LIMITS[place]}</small></span>
   <button type="button" className="shop-buy ad-offer-watch" disabled={busy} aria-label={`Смотреть рекламу · ${rewardText(reward)}`}
    onClick={()=>void watch()}>▶ Смотреть</button></>}
  {message&&<p role="status" className="ad-offer-status">{message}</p>}
 </div>;
}
