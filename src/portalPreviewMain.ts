/**
 * OFFLINE TEST ONLY. This is not a submission-ready portal build.
 * Import the real game after the selected fake SDK is initialized.
 */
import {portalPreviewTarget} from './platform/portalPreviewTarget';
import {createMockPortalRuntime} from './platform/mockPortalRuntime';
import {platform} from './platform';

const target=portalPreviewTarget;
if(!target)throw Error('Offline portal entry requires an explicit compile-time target');
const preview=createMockPortalRuntime(target);
if(!await preview.initialize())throw Error('Mock SDK failed');
await import('./main');
const {useGame,SAVE_KEY}=await import('./core/store');
const play=()=>{
 const s=useGame.getState();
 preview.gameplay(s.battle.running&&!s.panel,document.hidden);
};
const unsubscribe=useGame.subscribe(play);
const observer=new MutationObserver(()=>{
 // The game uses this control to start the first real fight, not a test-only menu.
 if(!document.querySelector('button.central')||!document.querySelector('canvas'))return;
 observer.disconnect();
 requestAnimationFrame(()=>requestAnimationFrame(()=>{void preview.firstPlayableFrame().then(play)}));
});
observer.observe(document.getElementById('root')!,{childList:true,subtree:true});
if(document.querySelector('button.central')&&document.querySelector('canvas')){
 observer.disconnect();requestAnimationFrame(()=>requestAnimationFrame(()=>{void preview.firstPlayableFrame().then(play)}));
}
window.addEventListener('pagehide',()=>{observer.disconnect();unsubscribe();preview.dispose()},{once:true});
Object.assign(window,{__VVR_PORTAL_TEST__:()=>{
 const s=useGame.getState(),p=platform();
 return {target,id:p.id,auth:p.auth.provider,payments:p.payments.providers,ads:p.ads.provider,
  saveKey:SAVE_KEY,interactive:preview.interactive,events:preview.events,kills:s.p.kills,running:s.battle.running,
  recoveryRequired:s.recoveryRequired};
}});
