import type {PlatformId} from './types';

/** What the page can see about where it runs. Kept as plain data so detection is testable without a browser. */
export type PlatformSignals={
 /** Signed Telegram launch data (window.Telegram.WebApp.initData). */
 telegramInitData?:string;
 /** Capacitor native shell, when the web build is packaged for a store: 'android' | 'ios' | 'web'. */
 nativePlatform?:string;
 /** Build-time target for storefront bundles (VITE_PLATFORM), e.g. 'playgama'. */
 buildTarget?:string;
};

/**
 * Telegram wins whenever signed launch data is present, so the live Mini App keeps working whatever else is set.
 * Then a native store shell, then a storefront build target, else the plain website.
 */
export function detectPlatform(signals:PlatformSignals):PlatformId{
 if(signals.telegramInitData)return 'telegram';
 if(signals.nativePlatform==='android'||signals.nativePlatform==='ios')return signals.nativePlatform;
 if(signals.buildTarget==='playgama')return 'playgama';
 return 'web';
}

type NativeShell={Capacitor?:{getPlatform?:()=>string}};

export function readSignals():PlatformSignals{
 if(typeof window==='undefined')return {};
 let nativePlatform:string|undefined;
 try{nativePlatform=(window as unknown as NativeShell).Capacitor?.getPlatform?.()}catch{/* no native shell */}
 let buildTarget:string|undefined;
 try{buildTarget=(import.meta as unknown as {env?:Record<string,string|undefined>}).env?.VITE_PLATFORM}catch{/* plain build */}
 return {telegramInitData:window.Telegram?.WebApp?.initData||undefined,nativePlatform,buildTarget};
}
