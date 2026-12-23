// Only imported by the offline portal entry. No actual SDK or backend calls.
import {createCrazyGamesLifecycle} from './crazygamesLifecycle.ts';
import {createGamePixLifecycle} from './gamepixLifecycle.ts';
import {createPlaygamaLifecycle} from './playgamaLifecycle.ts';
import type {PortalPreviewTarget} from './portalPreviewTarget';

export function createMockPortalRuntime(target:PortalPreviewTarget){
 const events:string[]=[];
 const record=(event:string)=>{events.push(event)};
 const crazy=createCrazyGamesLifecycle(target==='crazygames'?{
  async init(){record('init')},game:{
   loadingStart(){record('loadingStart')},loadingStop(){record('loadingStop')},
   gameplayStart(){record('gameplayStart')},gameplayStop(){record('gameplayStop')},
  }}:null);
 const gamepix=createGamePixLifecycle(target==='gamepix'?{
  lifecycle:{loading(n){record('loading:'+n);return n},async loaded(){record('loaded')},gameStart(){record('gameStart');return true}},
  events:{on(){return ()=>undefined}},
 }:null,{setPortalPaused(){/* No SDK events in this mock. Actual pause composition still required. */}});
 const playgama=createPlaygamaLifecycle(target==='playgama'?{
  async initialize(){record('initialize')},platform:{sendMessage(message){record(message)},language:'en',isAudioEnabled:true},
 }:null);
 let initialized=false,interactive=false,disposed=false;
 return {
  async initialize(){
   if(target==='crazygames'){initialized=await crazy.init();if(initialized)crazy.loadingStart()}
   if(target==='gamepix'){initialized=gamepix.available;if(initialized)gamepix.reportLoading(0)}
   if(target==='playgama')initialized=await playgama.init();
   return initialized;
  },
  async firstPlayableFrame(){
   if(disposed||!initialized)return false;
   if(interactive)return true;
   if(target==='crazygames')interactive=crazy.loadingStop();
   if(target==='gamepix'){gamepix.reportLoading(100);interactive=await gamepix.markReady()}
   if(target==='playgama')interactive=await playgama.markReady();
   return interactive;
  },
  gameplay(active:boolean,hidden=false){
   if(disposed||!interactive||hidden)return;
   if(target==='crazygames'){if(active)crazy.gameplayStart();else crazy.gameplayStop()}
   if(target==='gamepix'&&active)gamepix.markGameplayStarted();
  },
  dispose(){
   if(disposed)return;
   disposed=true;
   if(target==='crazygames')crazy.dispose();
   if(target==='gamepix')gamepix.dispose();
   if(target==='playgama')playgama.dispose();
  },
  get events(){return [...events]},
  get interactive(){return interactive&&!disposed},
 };
}
