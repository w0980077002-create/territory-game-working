import type {PlatformId} from './types';
import {isPortalPreviewTarget,portalPreviewTarget} from './portalPreviewTarget';

/** What the page can see about where it runs. Kept as plain data so detection is testable without a browser. */
export type PlatformSignals={
 /** Signed Telegram launch data (window.Telegram.WebApp.initData). */
 telegramInitData?:string;
 /** Capacitor native shell, when the web build is packaged for a store: 'android' | 'ios' | 'web'. */
 nativePlatform?:string;
 /** Build-time target for storefront bundles (VITE_PLATFORM), e.g. 'playgama'. */
 buildTarget?:string;
 /** Only the isolated CI build supplies this flag; a portal cannot impersonate Telegram. */
 portalPreview?:string;
};

/**
 * Outside an isolated portal preview, Telegram wins whenever signed launch data is present.
 * Then a native store shell, then a storefront build target, else the plain website.
 */
export function detectPlatform(signals:PlatformSignals):PlatformId{
 // itch.io reuses the existing web guest adapter and its dedicated compile-time save namespace.
 if(signals.portalPreview==='itchio')return 'web';
 if(isPortalPreviewTarget(signals.portalPreview))return signals.portalPreview;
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
 return {telegramInitData:portalPreviewTarget?undefined:window.Telegram?.WebApp?.initData||undefined,nativePlatform,buildTarget,portalPreview:portalPreviewTarget};
}
