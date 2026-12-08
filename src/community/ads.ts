/** Monetag Rewarded Interstitial loader. The SDK URL and zone come from the server only when the owner enabled ads;
 * nothing is loaded otherwise. The reward is decided by the provider's server postback, never by this promise. */
import {community,directOrEdge} from './client';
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
/** Finished shows whose report did not reach the server (network error); resent before the next claim, for 10 minutes. */
const unreportedKey='vvr-ad-unreported';
function unreported():{attempt:string;at:number}[]{
 try{const list=JSON.parse(localStorage.getItem(unreportedKey)??'[]');return Array.isArray(list)?list.filter(x=>typeof x?.attempt==='string'&&Date.now()-x.at<10*60_000):[]}
 catch{return []}
}
function saveUnreported(list:{attempt:string;at:number}[]){try{localStorage.setItem(unreportedKey,JSON.stringify(list.slice(-10)))}catch{/* private mode */}}
async function reportDone(attempt:string){
 return (await community<{status:string}>('rewarded_done',{attempt},AbortSignal.timeout(8000))).status;
}
export async function claimAdRewards(){
 const waiting=unreported();
 if(waiting.length){
  const left=[];
  for(const x of waiting){try{await reportDone(x.attempt)}catch{left.push(x)}}
  saveUnreported(left);
 }
 type Claims={status:string;receipts?:AdReceipt[];left?:Partial<Record<AdPlace,number>>};
 const r=await directOrEdge<Claims>('rewarded_claims',{},()=>community<Claims>('rewarded_claims',{},AbortSignal.timeout(8000)),AbortSignal.timeout(8000));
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

export type AdOutcome={status:'given';given:string[]}
 |{status:'pending'|'unavailable'|'limit'|'busy'|'not_shown'|'stalled'|'expired'|'error'};
/** Plain-language result of a view for the player. */
export function adOutcomeText(r:AdOutcome){
 switch(r.status){
  case 'given':return 'Получено: '+r.given.join(' · ');
  case 'pending':return 'Ролик досмотрен. Ждём подтверждения рекламной сети — награда придёт сама, как только оно поступит.';
  case 'limit':return 'Просмотры здесь на сегодня закончились. Новые — после 00:00 UTC.';
  case 'busy':return 'Уже идёт другой просмотр. Дождитесь его окончания.';
  case 'not_shown':return 'Ролик не показан или закрыт до конца — награды нет, просмотр не засчитан. Попробуйте ещё раз.';
  case 'stalled':return 'Реклама не ответила. Награды нет, лимит не потрачен — играйте дальше, позже можно попробовать снова.';
  case 'expired':return 'Попытка устарела. Начните просмотр заново.';
  case 'unavailable':return 'Реклама сейчас недоступна. Попробуйте позже.';
  default:return 'Нет связи с сервером. Награда за досмотренный ролик придёт при следующем открытии.';
 }
}
/** How long a show may take before the game stops waiting: a rewarded video plus its end card fits well within it. */
const showGuardMs=()=>{const t=(globalThis as {__vvrAdShowTimeoutMs?:unknown}).__vvrAdShowTimeoutMs;return typeof t==='number'&&t>0&&t<120_000?t:90_000};
let running:Promise<AdOutcome>|undefined;
/** One voluntary view at a time in the whole game. A view counts only when Monetag's server postback AND the SDK's
 * finished show are both confirmed for the same attempt; the reward always comes from the server's receipt. */
export function watchRewardedAd(place:AdPlace='privileges',wait=(ms:number)=>new Promise(done=>setTimeout(done,ms))):Promise<AdOutcome>{
 if(running)return Promise.resolve({status:'busy'});
 running=watchOnce(place,wait).finally(()=>{running=undefined});
 return running;
}
export type ShowOutcome='done'|'not_shown'|'stalled'|'late_done'|'sdk_error';
/** How the show ended on this device, for the owner's ad report (ТЗ14). Bookkeeping only: it grants nothing, and a lost
 * report changes nothing for the player. */
export function reportAdOutcome(attempt:string,outcome:ShowOutcome,seconds:number){
 const body={attempt,outcome,seconds:Math.max(0,Math.min(3600,Math.round(seconds)))};
 return directOrEdge('ad_outcome',body,()=>community('rewarded_outcome',body,AbortSignal.timeout(8000)),AbortSignal.timeout(8000))
  .then(()=>undefined,()=>undefined);
}
async function watchOnce(place:AdPlace,wait:(ms:number)=>Promise<unknown>):Promise<AdOutcome>{
 let ad:{status:string;attempt?:string;zone?:string;sdk?:string};
 try{ad=await community('rewarded_ad',place==='privileges'?{}:{place},AbortSignal.timeout(8000))}catch{return {status:'error'}}
 if(ad.status==='limit'||ad.status==='busy')return {status:ad.status};
 if(ad.status!=='ok'||!ad.attempt||!ad.zone||!ad.sdk)return {status:'unavailable'};
 let show;
 try{show=await loadAdSdk(ad.sdk,ad.zone)}catch{void reportAdOutcome(ad.attempt,'sdk_error',0);return {status:'unavailable'}}
 // The SDK's promise resolves only when the ad was shown to the end; an error or a closed ad rejects it. Some
 // Telegram WebViews never settle it (no fill, a broken ad layer): after a guard time the game is freed and the
 // player told; a show that still finishes later is reported then, so a real view is not lost.
 const startedAt=Date.now(),elapsed=()=>(Date.now()-startedAt)/1000;
 const shown=show({ymid:ad.attempt});
 const outcome=await Promise.race([shown.then(()=>'done' as const,()=>'failed' as const),wait(showGuardMs()).then(()=>'stalled' as const)]);
 void reportAdOutcome(ad.attempt,outcome==='failed'?'not_shown':outcome,elapsed());
 if(outcome==='failed')return {status:'not_shown'};
 if(outcome==='stalled'){
  const attempt=ad.attempt;
  void shown.then(()=>{void reportAdOutcome(attempt,'late_done',elapsed());return reportDone(attempt).then(()=>claimAdRewards())},()=>undefined)
   .catch(()=>undefined);
  return {status:'stalled'};
 }
 let done='waiting';
 for(let i=0;i<3;i++){
  try{done=await reportDone(ad.attempt);break}
  catch{if(i===2)saveUnreported([...unreported(),{attempt:ad.attempt,at:Date.now()}]);else await wait(1500)}
 }
 if(done==='expired'||done==='unknown')return {status:'expired'};
 if(done==='limit')return {status:'limit'};
 for(let i=0;i<8;i++){
  const given=await claimAdRewards().catch(()=>[] as string[]);
  if(given.length)return {status:'given',given};
  await wait(2500);
 }
 return {status:'pending'};
}
