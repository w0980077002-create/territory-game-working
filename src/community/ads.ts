/** Monetag Rewarded Interstitial loader. The SDK URL and zone come from the server only when the owner enabled ads;
 * nothing is loaded otherwise. The reward is decided by the provider's server postback, never by this promise. */
import {community} from './client';
import {applyAdReceipts,type AdReceipt} from '../core/adReward';
import {useGame} from '../core/store';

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
export async function claimAdRewards(){
 const r=await community<{status:string;receipts?:AdReceipt[]}>('rewarded_claims',{},AbortSignal.timeout(8000));
 if(r.status!=='ok'||!r.receipts?.length)return [] as string[];
 let given:string[]=[];
 useGame.getState().mutate(p=>{given=applyAdReceipts(p,r.receipts!)});
 return given;
}
