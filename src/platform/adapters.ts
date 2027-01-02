import {cloudSave,haptic as telegramHaptic,readCloud,setupTelegram,tg} from '../core/telegram';
import {PLATFORM_PLAN} from './plan';
import type {Platform,PlatformId,PlatformLifecycle} from './types';

/**
 * Foreground return in any browser or WebView (tab shown, window focused, page restored from cache), plus Telegram's
 * `activated` whenever a Telegram bridge exists, exactly as the game listened before this layer.
 */
function resume(handler:()=>void){
 if(typeof window==='undefined')return ()=>undefined;
 document.addEventListener('visibilitychange',handler);
 window.addEventListener('focus',handler);
 window.addEventListener('pageshow',handler);
 const bridge=tg();
 // Older clients have onEvent without offEvent; subscribing there would leak, so they rely on the browser events.
 if(bridge?.offEvent)bridge.onEvent?.('activated',handler);
 return ()=>{
  document.removeEventListener('visibilitychange',handler);
  window.removeEventListener('focus',handler);
  window.removeEventListener('pageshow',handler);
  bridge?.offEvent?.('activated',handler);
 };
}

/**
 * Telegram Mini App: a thin face over src/core/telegram.ts, which keeps doing the real work unchanged.
 * Every call reads the bridge live, exactly as the game did before this layer existed.
 */
const telegramLifecycle:PlatformLifecycle={
 ready:setupTelegram,
 onResume:resume,
 haptic:telegramHaptic,
 get requestMessages(){
  const bridge=tg();
  return bridge?.requestWriteAccess?(done:(granted:boolean)=>void)=>bridge.requestWriteAccess!(done):null;
 },
};

export const telegramPlatform:Platform={
 id:'telegram',
 auth:{
  provider:'telegram',
  signed:()=>!!tg()?.initData,
  credential(){const initData=tg()?.initData;return initData?{provider:'telegram',initData}:null},
  startParam:()=>new URLSearchParams(tg()?.initData).get('start_param'),
 },
 payments:{
  get providers(){return tg()?.openInvoice?PLATFORM_PLAN.telegram.payments.live:[]},
  get openInvoice(){
   const bridge=tg();
   return bridge?.openInvoice?(link:string,done:(status:string)=>void)=>bridge.openInvoice!(link,done):null;
  },
 },
 ads:{provider:PLATFORM_PLAN.telegram.ads.live},
 storage:{provider:'telegram_cloud',save:cloudSave,read:readCloud},
 lifecycle:telegramLifecycle,
};

/**
 * Web, Google Play, App Store and Playgama today: the full game plays as a local guest, as it already does outside
 * Telegram. No sign-in, purchase, ad or off-device copy is offered until that storefront's provider is approved.
 */
function guestPlatform(id:Exclude<PlatformId,'telegram'>):Platform{
 return {
  id,
  auth:{provider:null,signed:()=>false,credential:()=>null,startParam:()=>null},
  payments:{providers:[],openInvoice:null},
  ads:{provider:PLATFORM_PLAN[id].ads.live},
  storage:{
   provider:null,
   save(_raw,done){done?.(false,'failed');return Promise.resolve()},
   read:()=>Promise.resolve({status:'unavailable'}),
  },
  // Haptics and the Telegram bridge calls are no-ops without a bridge; a native shell will add its own later.
  lifecycle:{ready:()=>undefined,onResume:resume,haptic:telegramHaptic,requestMessages:null},
 };
}

export const guestPlatforms={
 web:guestPlatform('web'),android:guestPlatform('android'),ios:guestPlatform('ios'),playgama:guestPlatform('playgama'),
} as const;

/** Telegram's own chat chooser. False when there is no bridge: the caller then shows the message to copy. */
export function openTelegramShare(url:string){
 const bridge=tg();
 if(!url.startsWith('https://t.me/share/url?')||!bridge?.openTelegramLink)return false;
 try{bridge.openTelegramLink(url);return true}catch{return false}
}
