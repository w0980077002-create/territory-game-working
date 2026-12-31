// Only this explicit config builds an offline portal preview. Normal Vite/Pages unchanged.
import {mountAtOnce} from './scripts/portal-main-entry';
import {defineConfig,mergeConfig} from 'vite';
import standard from './vite.config';
import {isPortalPreviewTarget} from './src/platform/portalPreviewTarget';
const target=process.env.VVR_PORTAL_PREVIEW;
if(!isPortalPreviewTarget(target)||target==='itchio')throw Error('Set VVR_PORTAL_PREVIEW to crazygames, gamepix or playgama');
const policy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
export default mergeConfig(standard,defineConfig({
 // No production VITE_* API keys or URLs are embedded in this preview.
 envPrefix:'VVR_OFFLINE_PREVIEW_UNUSED_',
 define:{__VVR_PORTAL_PREVIEW__:JSON.stringify(target),__ARENA_STAGING__:false,__WORLD_BOSS_URL__:JSON.stringify('')},
 plugins:[{
  name:'vvr-offline-portal-preview-entry',
  enforce:'pre',
  transform(code,id){
   // Reuse the original static game entry. Splitting its cyclic store/battle graph via a
   // dynamic secondary entry caused initialization-order errors in the iframe.
   if(!id.endsWith('/src/main.tsx'))return;
   const importMarker="import {startCampaignProof} from './community/campaignProof';";
   code=mountAtOnce(code);
   const startMarker="createRoot(document.getElementById('root')!).render(<App/>);";
   const storeMarker="import {useGame,isolatedProfile} from './core/store';";
   if(!code.includes(importMarker)||!code.includes(startMarker)||!code.includes(storeMarker))throw Error('Game entry changed; review portal test hook');
   return code.replace(storeMarker,"import {useGame,isolatedProfile,SAVE_KEY} from './core/store';")
    .replace(importMarker,importMarker+"\nimport {startPortalPreview} from './portalPreviewMain';")
    .replace(startMarker,"await startPortalPreview({read:()=>{const s=useGame.getState();return {running:s.battle.running,panel:s.panel,kills:s.p.kills,recoveryRequired:s.recoveryRequired}},subscribe:handler=>useGame.subscribe(handler),saveKey:SAVE_KEY});\n"+startMarker);
  },
  transformIndexHtml:{order:'pre',handler(html){
   const telegram='<script src="https://telegram.org/js/telegram-web-app.js"></script>';
   if(!html.includes(telegram)||!html.includes('/src/main.tsx'))throw Error('Entry changed; review offline isolation');
   return html.replace(telegram,'')
    .replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">')
    .replace('<title>','<title>OFFLINE TEST ONLY · '+target+' · ');
  }},
 }],
 build:{outDir:'.tmp/portal-preview/'+target,emptyOutDir:true},
}));
