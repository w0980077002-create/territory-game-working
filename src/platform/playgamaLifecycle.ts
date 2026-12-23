/**
 * Playgama Bridge v2: isolated lifecycle contract, no storage or advertising yet.
 * https://wiki.playgama.com/playgama/bridge-sdk/api/platform
 */
export interface PlaygamaLifecycleSdk {
 initialize():Promise<unknown>;
 platform:{sendMessage(message:'game_ready'):unknown;language?:string;isAudioEnabled?:boolean};
}
export function createPlaygamaLifecycle(sdk:PlaygamaLifecycleSdk|null|undefined){
 let initialized=false,disposed=false,failed=false,signalled=false;
 let initializing:Promise<boolean>|undefined,reporting:Promise<boolean>|undefined;
 const init=():Promise<boolean>=>{
  if(disposed||failed)return Promise.resolve(false);
  if(initializing)return initializing;
  if(!sdk){failed=true;return Promise.resolve(false)}
  initializing=Promise.resolve().then(async()=>{
   if(disposed)return false;
   await sdk.initialize();
   if(disposed)return false;
   initialized=true;return true;
  }).catch(()=>{failed=true;return false});
  return initializing;
 };
 const markReady=():Promise<boolean>=>{
  if(!initialized||disposed||failed||!sdk)return Promise.resolve(false);
  if(reporting)return reporting;
  reporting=Promise.resolve().then(async()=>{
   if(disposed)return false;
   await sdk.platform.sendMessage('game_ready');
   if(disposed)return false;
   signalled=true;return true;
  }).catch(()=>{failed=true;return false});
  return reporting;
 };
 return {init,markReady,dispose(){disposed=true;initialized=false},get ready(){return signalled&&!disposed&&!failed},
  get available(){return initialized&&!disposed&&!failed}};
}
