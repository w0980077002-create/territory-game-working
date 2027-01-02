/**
 * CrazyGames v3 lifecycle adapter, deliberately not wired into the live game.
 * Only the dedicated portal bootstrap may supply the SDK. No global access,
 * authentication, monetization or network requests are performed here.
 * https://docs.crazygames.com/sdk/game/
 */
export interface CrazyGamesLifecycleSdk {
 init():Promise<unknown>;
 game:{
  loadingStart():void;
  loadingStop():void;
  gameplayStart():void;
  gameplayStop():void;
  /** The player's own choice on CrazyGames; it outranks the sound button of the game. */
  settings?:{muteAudio?:boolean};
  addSettingsChangeListener?(listener:(settings:{muteAudio?:boolean})=>void):void;
  removeSettingsChangeListener?(listener:(settings:{muteAudio?:boolean})=>void):void;
 };
}
type State='idle'|'loading'|'playing'|'failed'|'disposed';

export function createCrazyGamesLifecycle(sdk:CrazyGamesLifecycleSdk|null|undefined){
 let state:State='idle';
 let initialization:Promise<boolean>|undefined;
 let ready=false;
 function send(action:()=>void):boolean{
  if(!ready||state==='failed'||state==='disposed')return false;
  try{action();return true}catch{state='failed';ready=false;return false}
 }
 function init():Promise<boolean>{
  if(state==='disposed'||state==='failed')return Promise.resolve(false);
  if(initialization)return initialization;
  if(!sdk){state='failed';return Promise.resolve(false)}
  initialization=Promise.resolve().then(()=>sdk.init()).then(()=>{
   if(state==='disposed')return false;
   ready=true;return true;
  }).catch(()=>{
   if(state!=='disposed')state='failed';
   return false;
  });
  return initialization;
 }
 function loadingStart():boolean{
  if(state!=='idle')return false;
  if(!send(()=>sdk!.game.loadingStart()))return false;
  state='loading';return true;
 }
 function loadingStop():boolean{
  if(state!=='loading')return false;
  if(!send(()=>sdk!.game.loadingStop()))return false;
  state='idle';return true;
 }
 function gameplayStart():boolean{
  // Call from actual playable state, not on page load or merely SDK init.
  if(state!=='idle')return false;
  if(!send(()=>sdk!.game.gameplayStart()))return false;
  state='playing';return true;
 }
 function gameplayStop():boolean{
  // Real game breaks (menu/pause/end); not browser focus or visibility.
  if(state!=='playing')return false;
  if(!send(()=>sdk!.game.gameplayStop()))return false;
  state='idle';return true;
 }
 function dispose():void{
  if(state==='playing')gameplayStop();
  if(state==='loading')loadingStop();
  state='disposed';ready=false;
 }
 return {init,loadingStart,loadingStop,gameplayStart,gameplayStop,dispose,
  get state():State{return state},get ready():boolean{return ready}};
}
