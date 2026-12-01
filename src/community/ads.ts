/** Monetag Rewarded Interstitial loader. The SDK URL and zone come from the server only when the owner enabled ads;
 * nothing is loaded otherwise. The reward is decided by the provider's server postback, never by this promise. */
import {community} from './client';
import {applyAdReceipts,type AdPlace,type AdReceipt} from '../core/adReward';
import {useGame} from '../core/store';
import {combineRewards,type Reward} from '../saga/rewards';

type Show=(options:{ymid:string})=>Promise<unknown>;
let loading:Promise<Show>|undefined;

export function loadAdSdk(sdk:string,zone:string):Promise<Show>{
 if(!/^[0-9]{1,12}$/.test(zone)||!sdk.startsWith('https://'))return Promise.reject(new Error('ad_config'));
 const name='show_'+zone,ready=()=>(window as unknown as Record<string,Show|undefined>)[name];
 if(ready())return Promise.resolve(ready()!);
 loading??=new Promise<Show>((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=sdk;script.async=true;script.dataset.zone=zone;script.dataset.sdk=name;
  const timer=setTimeout(()=>{loading=undefined;reject(new Error('ad_timeout'))},10_000);
  script.onload=()=>{clearTimeout(timer);const show=ready();if(show)resolve(show);else{loading=undefined;reject(new Error('ad_missing'))}};
  script.onerror=()=>{clearTimeout(timer);loading=undefined;script.remove();reject(new Error('ad_blocked'))};
  document.head.append(script);
 });
 return loading;
}

/** Applies every provider-confirmed view not yet given in this save. */
/** Bonuses just given for confirmed views; the game shows them in one reward window. */
const rewardListeners=new Set<(reward:Reward)=>void>();
export function onAdReward(fn:(reward:Reward)=>void){rewardListeners.add(fn);return ()=>{rewardListeners.delete(fn)}}
/** Views left today per place, as the server counted them at the last claim. */
let adLeft:Partial<Record<AdPlace,number>>|undefined;
const leftListeners=new Set<()=>void>();
export const adsLeft=()=>adLeft;
export function onAdsLeft(fn:()=>void){leftListeners.add(fn);return ()=>{leftListeners.delete(fn)}}
export async function claimAdRewards(){
 const r=await community<{status:string;receipts?:AdReceipt[];left?:Partial<Record<AdPlace,number>>}>('rewarded_claims',{},AbortSignal.timeout(8000));
 if(r.left&&typeof r.left==='object'){adLeft=r.left;leftListeners.forEach(fn=>fn())}
 if(r.status!=='ok'||!r.receipts?.length)return [] as string[];
 let given:string[]=[];
 const rewards:Reward[]=[];
 useGame.getState().mutate(p=>{given=applyAdReceipts(p,r.receipts!,Date.now(),rewards)});
 if(rewards.length){const reward=combineRewards(rewards);rewardListeners.forEach(fn=>fn(reward))}
 return given;
}

/** Whether a voluntary rewarded view can start now (owner enabled ads and Monetag is configured). Cached briefly. */
let readyCache:{at:number;ready:boolean}|undefined;
export async function adsAvailable(now=Date.now()){
 if(readyCache&&now-readyCache.at<5*60_000)return readyCache.ready;
 const r=await community<{adsReady?:boolean}>('assortment',{},AbortSignal.timeout(8000)).catch(()=>({adsReady:false}));
 readyCache={at:now,ready:r.adsReady===true};
 return readyCache.ready;
}
export const forgetAdsAvailability=()=>{readyCache=undefined};

export type AdOutcome={status:'given';given:string[]}|{status:'pending'|'unavailable'|'error'};
/** One voluntary view through the single Monetag integration; the reward comes only from the provider's confirmed postback. */
export async function watchRewardedAd(place:AdPlace='privileges',wait=(ms:number)=>new Promise(done=>setTimeout(done,ms))):Promise<AdOutcome>{
 try{
  const ad=await community<{status:string;attempt?:string;zone?:string;sdk?:string}>('rewarded_ad',place==='privileges'?{}:{place},AbortSignal.timeout(8000));
  if(ad.status!=='ok'||!ad.attempt||!ad.zone||!ad.sdk)return {status:'unavailable'};
  const show=await loadAdSdk(ad.sdk,ad.zone);
  await show({ymid:ad.attempt}).catch(()=>undefined);
  for(let i=0;i<6;i++){
   await wait(2500);
   const given=await claimAdRewards().catch(()=>[] as string[]);
   if(given.length)return {status:'given',given};
  }
  return {status:'pending'};
 }catch{return {status:'error'}}
}
