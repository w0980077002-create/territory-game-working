// VVR #81 GP1/GP3: injectable GamePix v3 lifecycle bridge.
// Ref: https://partners.gamepix.com/sdk/doc/javascript (manual lifecycle, pause/resume).
// No globals, network, rewards, storage writes or runtime integration in this module.
export type GamePixPauseEvent = 'pause' | 'resume';
export interface GamePixLifecycleSdk {
  lifecycle: {
    loading(percentage:number):number|string;
    loaded():Promise<unknown>;
    gameStart():boolean;
  };
  events: {
    on(event:GamePixPauseEvent, handler:()=>void):(()=>void)|undefined;
    off?(event:GamePixPauseEvent, handler:()=>void):void;
  };
}
export interface GamePixLifecycleHooks {
  /**
   * Set only the portal-owned pause reason. The integration must combine this
   * with player pause / visibility / overlays and audio preferences, not force
   * resume or unmute a manually paused/muted game.
   */
  setPortalPaused(paused:boolean):void;
  onError?(phase:'subscribe'|'loading'|'loaded'|'gameStart'|'dispose',error:unknown):void;
}
export interface GamePixLifecycleBridge {
  readonly available:boolean;
  readonly portalPaused:boolean;
  /** Reports actual measured progress, never invents a percentage. */
  reportLoading(percentage:number):boolean;
  /** Caller signals that the first interactive screen is ready. */
  markReady():Promise<boolean>;
  /** Caller signals real gameplay start (not page mount or a menu open). */
  markGameplayStarted():boolean;
  /** Remove SDK listeners; release only our portal-owned pause reason. */
  dispose():void;
}

export function createGamePixLifecycle(sdk:GamePixLifecycleSdk|null|undefined,hooks:GamePixLifecycleHooks):GamePixLifecycleBridge {
  let available=false, disposed=false, acceptEvents=false, paused=false, ready=false, started=false, progress=-1;
  let pending:Promise<boolean>|null=null;
  const unsubscribers:(()=>void)[]=[];
  const report=(phase:Parameters<NonNullable<GamePixLifecycleHooks['onError']>>[0],error:unknown)=>{
    hooks.onError?.(phase,error);
  };
  const setPaused=(value:boolean)=>{
    if(disposed||paused===value)return;
    paused=value;
    hooks.setPortalPaused(value);
  };
  const release=()=>{
    for(const unsubscribe of unsubscribers.splice(0)){
      try{unsubscribe()}catch(error){report('dispose',error)}
    }
  };
  if(sdk){
    try{
      acceptEvents=true;
      const subscribe=(event:GamePixPauseEvent,handler:()=>void)=>{
        const unsubscribe=sdk.events.on(event,handler);
        if(typeof unsubscribe==='function')unsubscribers.push(unsubscribe);
        else if(sdk.events.off)unsubscribers.push(()=>sdk.events.off?.(event,handler));
        else throw new Error('GamePix listener has no unsubscribe hook');
      };
      subscribe('pause',()=>{if(acceptEvents)setPaused(true)});
      subscribe('resume',()=>{if(acceptEvents)setPaused(false)});
      available=true;
    }catch(error){
      acceptEvents=false;
      release();
      setPaused(false);
      report('subscribe',error);
    }
  }
  return {
    get available(){return available&&!disposed},
    get portalPaused(){return paused},
    reportLoading(percentage){
      if(!sdk||!available||disposed||ready||pending||!Number.isInteger(percentage)||percentage<0||percentage>100||percentage<=progress)return false;
      try{
        if(sdk.lifecycle.loading(percentage)!==percentage)return false;
        progress=percentage;
        return true;
      }catch(error){report('loading',error);return false}
    },
    markReady(){
      if(!sdk||!available||disposed)return Promise.resolve(false);
      if(ready)return Promise.resolve(true);
      if(pending)return pending;
      pending=Promise.resolve().then(()=>disposed?undefined:sdk.lifecycle.loaded()).then(()=>{
        if(disposed)return false;
        ready=true;
        return true;
      },error=>{report('loaded',error);return false}).finally(()=>{pending=null});
      return pending;
    },
    markGameplayStarted(){
      if(!sdk||!available||disposed||!ready||paused||started)return false;
      try{
        const sent=sdk.lifecycle.gameStart();
        // After an accepted or already-sent start call, do not double-report.
        started=true;
        return sent===true;
      }catch(error){report('gameStart',error);return false}
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      acceptEvents=false;
      release();
      if(paused){paused=false;hooks.setPortalPaused(false)}
    },
  };
}
