/** SDK-test-only entry. The classic preloader gates the unchanged static game module graph. */
import {portalPreviewTarget} from './platform/portalPreviewTarget';
import {setPortalHold,setPortalMute,portalHeld} from './platform/realPortalGate';
import {createPortalSuspension,type PortalHoldReason} from './platform/portalSuspension';
import {platform} from './platform';
import {playgamaProgress} from './platform/playgamaProgressRuntime';
import {createFunnel} from './platform/playgamaFunnel';
import {createStageBreak,requestInterstitial,type InterstitialAds} from './platform/playgamaStageBreak';
import type {CrazyGamesLifecycleSdk} from './platform/crazygamesLifecycle';
import type {GamePixLifecycleSdk} from './platform/gamepixLifecycle';
import {createGamePixInterstitial,type GamePixAds} from './platform/gamepixInterstitial';
import type {PlaygamaLifecycleSdk} from './platform/playgamaLifecycle';

declare const __VVR_PORTAL_RELEASE__:boolean;
declare const __VVR_GAMEPIX_CANDIDATE__:boolean;
declare const __VVR_GAMEPIX_HOST_PREVIEW__:boolean;
type Status={target:string;initialized:boolean;events:string[];error:string|null;unsaved?:boolean;crazygames?:CrazyGamesLifecycleSdk};
type PlaygamaSdk=PlaygamaLifecycleSdk&{
 setGameLoadingProgress(n:number):void;
 advertisement?:InterstitialAds;
 analytics?:{send?(name:string,data?:Record<string,string|number|boolean>):unknown};
 EVENT_NAME:{PAUSE_STATE_CHANGED:string;AUDIO_STATE_CHANGED:string};
 platform:PlaygamaLifecycleSdk['platform']&{
  on(event:string,handler:(value:boolean)=>void):unknown;
  off?(event:string,handler:(value:boolean)=>void):unknown;
  isPaused?:boolean;
 };
};
type Globals=Window&{__VVR_PORTAL_LOADING__?:{finish:()=>void;fail:()=>void};__VVR_SDK_BOOT__?:Status;__VVR_ITCH_STORAGE__?:{blocked:boolean;note:()=>void};CrazyGames?:{SDK:CrazyGamesLifecycleSdk};GamePix?:GamePixLifecycleSdk&{ads?:GamePixAds;on?:{soundOff?:()=>void;soundOn?:()=>void};happyMoment?(type:string):void};bridge?:PlaygamaSdk};
type PreviewState={running:boolean;panel:string|null;kills:number;stage:number;recoveryRequired:boolean};
type Hooks={read:()=>PreviewState;subscribe:(handler:()=>void)=>()=>void;saveKey:string;
 pause:()=>void;resume:()=>void;audio:()=>void;validateSave:(raw:string)=>boolean};

export function startPortalReal(hooks:Hooks){
 const target=portalPreviewTarget,w=window as Globals,itch=target==='itchio';
 // No vendor SDK or simulated SDK events on itch.io; use the normal guest adapter.
 const boot:Status|undefined=itch?{target:'itchio',initialized:true,events:[],error:null}:w.__VVR_SDK_BOOT__;
 if(!target||!boot||boot.target!==target||!boot.initialized||boot.error)throw Error('Real SDK bootstrap required');
 if(itch&&(platform().id!=='web'||platform().auth.signed()||platform().payments.providers.length||platform().ads.provider))throw Error('Guest adapter required');
 const root=document.getElementById('root')!,cg=boot.crazygames??w.CrazyGames?.SDK,gp=w.GamePix,pg=w.bridge;
 let interactive=false,disposed=false,started=false,playing=false;
 const suspension=createPortalSuspension();
 const handlers:(()=>void)[]=[];
 let progress:ReturnType<typeof playgamaProgress>|undefined;
 let storageBanner:HTMLElement|undefined;
 function fail(error:unknown){
  boot!.error=String(error instanceof Error?error.message:error);
  interactive=false;setPortalHold(true);root.inert=true;hooks.pause();hooks.audio();
  if(itch){const message=document.getElementById('vvr-portal-loading-message');if(message)message.textContent='Unable to start the game. Try reloading the page.';}
  else w.__VVR_PORTAL_LOADING__?.fail();
  console.error('Real SDK runtime:',boot!.error);
 }
 function setHold(reason:PortalHoldReason,enabled:boolean){
  if(disposed||boot!.error)return;
  const next=suspension.set(reason,enabled,hooks.read().running);
  if(next.changed){
   setPortalHold(next.held);root.inert=next.held||!interactive;
   if(next.held){hooks.pause();void progress?.flush()}
   else if(next.resume&&interactive&&!document.hidden&&!hooks.read().panel)hooks.resume();
  }
  // A hidden page no longer receives normal audio frames. Update immediately.
  hooks.audio();play();
 }
 const setPaused=(paused:boolean)=>setHold('sdk',paused);
 function setMuted(muted:boolean){if(disposed)return;setPortalMute(muted);hooks.audio()}
 function play(){
  if(disposed||!interactive||boot!.error)return;
  const s=hooks.read(),active=s.running&&!s.panel&&!portalHeld()&&!document.hidden;
  try{
   if(target==='crazygames'&&active!==playing){
    if(active)cg!.game.gameplayStart();else cg!.game.gameplayStop();
    playing=active;boot!.events.push(active?'gameplayStart':'gameplayStop');
   }
   if(target==='gamepix'&&active&&!started){
    if(gp!.lifecycle.gameStart()!==true)throw Error('GamePix did not acknowledge first gameStart');
    started=true;boot!.events.push('gameStart');
   }
  }catch(e){fail(e)}
 }
 if(target==='gamepix'){
  if(!gp)throw Error('Actual GamePix SDK unavailable');
  for(const [event,callback] of [['pause',()=>setPaused(true)],['resume',()=>setPaused(false)]] as const){
   const off=gp.events.on(event,callback);
   if(typeof off==='function')handlers.push(off);
   else if(gp.events.off)handlers.push(()=>gp.events.off?.(event,callback));
   else throw Error('GamePix event registration failed');
  }
  // The Player's own sound button. Assigned, not subscribed: with events.on alone the SDK still reports "has not been declared".
  const sound=gp.on;
  if(sound){sound.soundOff=()=>setMuted(true);sound.soundOn=()=>setMuted(false);handlers.push(()=>{delete sound.soundOff;delete sound.soundOn})}
 }
 if(target==='crazygames'){
  // Sound switched off on the site stays off here, whatever the game's own button says.
  const game=cg!.game,settings=(next:{muteAudio?:boolean})=>setMuted(next?.muteAudio===true);
  let current:{muteAudio?:boolean}|undefined;try{current=game.settings}catch{/* not offered here */}
  if(current)settings(current);
  if(game.addSettingsChangeListener){game.addSettingsChangeListener(settings);handlers.push(()=>game.removeSettingsChangeListener?.(settings))}
 }
 if(target==='playgama'){
  if(!pg)throw Error('Actual Playgama Bridge unavailable');
  try{
   progress=playgamaProgress();
   if(!progress.activate(hooks.validateSave)||hooks.read().recoveryRequired)throw Error('Bridge checkpoint cannot be restored; existing copy unchanged');
  }catch(e){fail(e);return false}
  if(!__VVR_PORTAL_RELEASE__){
  storageBanner=document.createElement('small');
  storageBanner.setAttribute('role','status');
  storageBanner.style.cssText='position:fixed;left:4px;bottom:2px;z-index:2147483646;pointer-events:none;font:10px sans-serif;color:white;background:#14251f;padding:2px 4px';
  document.body.appendChild(storageBanner);
  }
  const updateStorage=()=>{
   const state=progress!.status();
   if(storageBanner)storageBanner.textContent=state.phase==='pending'?'Playgama: saving…':state.phase==='failed'||state.phase==='conflict'?'Playgama: save blocked':state.phase==='saved'?'Playgama: save verified':'Playgama: storage ready';
   if(state.error&&!boot!.error)fail(state.error);
  };
  handlers.push(progress.subscribe(updateStorage));updateStorage();
  const pause=(value:boolean)=>setPaused(value),audio=(enabled:boolean)=>setMuted(!enabled);
  for(const [event,callback] of [[pg.EVENT_NAME.PAUSE_STATE_CHANGED,pause],[pg.EVENT_NAME.AUDIO_STATE_CHANGED,audio]] as const){
   if(!event)throw Error('Playgama platform event name unavailable');
   pg.platform.on(event,callback);
   handlers.push(()=>pg.platform.off?.(event,callback));
  }
  setMuted(pg.platform.isAudioEnabled===false);if(pg.platform.isPaused===true)setPaused(true);
 }
 // Do not treat iframe focus loss as document hiding (GamePix host controls remain usable).
 const visibility=()=>setHold('visibility',document.hidden);
 document.addEventListener('visibilitychange',visibility);
 handlers.push(()=>document.removeEventListener('visibilitychange',visibility));
 visibility();
 // React renders dialogs in document.body, not in #root. Gate input there as well.
 const guard=(event:Event)=>{if(portalHeld()){event.preventDefault();event.stopImmediatePropagation()}};
 const guarded=['click','pointerdown','keydown','touchstart'] as const;
 for(const event of guarded)document.addEventListener(event,guard,{capture:true,passive:false});
 // Playgama requires its own ad break between levels. The store reports the stage from inside the victory, so ask after it.
 const stageBreak=__VVR_PORTAL_RELEASE__&&target==='playgama'?createStageBreak(()=>setTimeout(()=>{
  if(interactive&&!disposed&&!portalHeld())requestInterstitial(pg?.advertisement);
 },0)):undefined;
 // The local-only GamePix candidate exercises the actual v3 API, never another portal's ads.
 const gamepixAd=__VVR_GAMEPIX_CANDIDATE__&&target==='gamepix'?createGamePixInterstitial(gp?.ads,__VVR_GAMEPIX_HOST_PREVIEW__?60000:0):undefined;
 const gamepixStageBreak=gamepixAd?createStageBreak(()=>setTimeout(()=>{
  if(!interactive||disposed||portalHeld())return;
  try{gp?.happyMoment?.('level_complete')}catch{/* an optional signal never stops the game */}
  void gamepixAd();
 },0)):undefined;
 // Prime the local candidate's initial stage, so loading a save cannot trigger an ad.
 if(gamepixStageBreak)gamepixStageBreak(hooks.read().stage);
 const funnel=__VVR_PORTAL_RELEASE__&&target==='playgama'?createFunnel(hooks.read(),(name,data)=>pg?.analytics?.send?.(name,boot!.unsaved&&name==='battle_started'?{...data,unsaved:true}:data)):undefined;
 const unsubscribe=hooks.subscribe(()=>{play();const s=hooks.read();stageBreak?.(s.stage);gamepixStageBreak?.(s.stage);funnel?.(s)});
 async function ready(){
  if(disposed||interactive||boot!.error)return;
  try{
   if(target==='crazygames'){cg!.game.loadingStop();boot!.events.push('loadingStop')}
   if(target==='gamepix'){
    if(gp!.lifecycle.loading(100)!==100)throw Error('GamePix rejected final progress');
    boot!.events.push('loading:100');await gp!.lifecycle.loaded();boot!.events.push('loaded');
   }
   if(target==='playgama'){
    pg!.setGameLoadingProgress(100);boot!.events.push('loading:100');
    if(__VVR_PORTAL_RELEASE__){
     // The message means "the player can play": open the game first, let that frame be drawn, then say it once.
     w.__VVR_PORTAL_LOADING__?.finish();interactive=true;root.inert=portalHeld();play();
     requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(disposed||boot!.error)return;
      void Promise.resolve().then(()=>pg!.platform.sendMessage('game_ready')).then(()=>{boot!.events.push('game_ready')},()=>{boot!.events.push('game_ready:refused')});
     }));
     return;
    }
    await pg!.platform.sendMessage('game_ready');boot!.events.push('game_ready');
   }
   if(disposed||boot!.error)return;
   if(itch){document.getElementById('vvr-portal-loading')?.setAttribute('hidden','');root.removeAttribute('aria-busy');w.__VVR_ITCH_STORAGE__?.note();}
   else w.__VVR_PORTAL_LOADING__?.finish();
   interactive=true;root.inert=portalHeld();play();
  }catch(e){fail(e)}
 }
 const markFrame=()=>{
  if(!root.querySelector('button.central')||!root.querySelector('canvas'))return;
  observer.disconnect();requestAnimationFrame(()=>requestAnimationFrame(()=>{void ready()}));
 };
 const observer=new MutationObserver(markFrame);
 observer.observe(root,{childList:true,subtree:true});markFrame();
 window.addEventListener('pagehide',()=>{
  void progress?.flush();disposed=true;observer.disconnect();unsubscribe();
  for(const event of guarded)document.removeEventListener(event,guard,true);
  for(const off of handlers)try{off()}catch{/* page is closing */}
  if(playing&&target==='crazygames')try{cg!.game.gameplayStop()}catch{/* page is closing */}
 },{once:true});
 Object.assign(window,{__VVR_PORTAL_TEST__:()=>{
  const s=hooks.read(),p=platform();
  return {target,id:p.id,auth:p.auth.provider,payments:p.payments.providers,ads:p.ads.provider,
   saveKey:hooks.saveKey,interactive,events:[...boot.events],error:boot.error,kills:s.kills,running:s.running,
   recoveryRequired:s.recoveryRequired,realSdk:!itch,paused:portalHeld(),storage:progress?.status()};
 }});
 return true;
}
