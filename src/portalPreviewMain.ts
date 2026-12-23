/** Offline-only hook, injected into the normal main entry by the dedicated Vite config.
 * No import of main/store/battle here: avoid rearranging the game's module graph.
 */
import {portalPreviewTarget} from './platform/portalPreviewTarget';
import {createMockPortalRuntime} from './platform/mockPortalRuntime';
import {platform} from './platform';
type PreviewState={running:boolean;panel:string|null;kills:number;recoveryRequired:boolean};
type PreviewHooks={read:()=>PreviewState;subscribe:(handler:()=>void)=>()=>void;saveKey:string};

export async function startPortalPreview(hooks:PreviewHooks){
 const target=portalPreviewTarget;
 if(!target)throw Error('Offline portal entry requires an explicit compile-time target');
 const preview=createMockPortalRuntime(target);
 if(!await preview.initialize())throw Error('Mock SDK failed');
 const play=()=>{const s=hooks.read();preview.gameplay(s.running&&!s.panel,document.hidden)};
 const unsubscribe=hooks.subscribe(play);
 const markFrame=()=>{
  if(!document.querySelector('button.central')||!document.querySelector('canvas'))return;
  observer.disconnect();requestAnimationFrame(()=>requestAnimationFrame(()=>{void preview.firstPlayableFrame().then(play)}));
 };
 const observer=new MutationObserver(markFrame);
 observer.observe(document.getElementById('root')!,{childList:true,subtree:true});
 markFrame();
 window.addEventListener('pagehide',()=>{observer.disconnect();unsubscribe();preview.dispose()},{once:true});
 Object.assign(window,{__VVR_PORTAL_TEST__:()=>{
  const s=hooks.read(),p=platform();
  return {target,id:p.id,auth:p.auth.provider,payments:p.payments.providers,ads:p.ads.provider,
   saveKey:hooks.saveKey,interactive:preview.interactive,events:preview.events,kills:s.kills,running:s.running,
   recoveryRequired:s.recoveryRequired};
 }});
}
