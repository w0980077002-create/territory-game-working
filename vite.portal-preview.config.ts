// Only this explicit config builds an offline portal preview. Normal Vite/Pages unchanged.
import {defineConfig,mergeConfig} from 'vite';
import standard from './vite.config';
import {isPortalPreviewTarget} from './src/platform/portalPreviewTarget';
const target=process.env.VVR_PORTAL_PREVIEW;
if(!isPortalPreviewTarget(target))throw Error('Set VVR_PORTAL_PREVIEW to crazygames, gamepix or playgama');
const policy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
export default mergeConfig(standard,defineConfig({
 // No production VITE_* API keys or URLs are embedded in this preview.
 envPrefix:'VVR_OFFLINE_PREVIEW_UNUSED_',
 define:{__VVR_PORTAL_PREVIEW__:JSON.stringify(target),__ARENA_STAGING__:false,__WORLD_BOSS_URL__:JSON.stringify('')},
 plugins:[{
  name:'vvr-offline-portal-preview-entry',
  transformIndexHtml:{order:'pre',handler(html){
   const telegram='<script src="https://telegram.org/js/telegram-web-app.js"></script>';
   if(!html.includes(telegram)||!html.includes('/src/main.tsx'))throw Error('Entry changed; review offline isolation');
   return html.replace(telegram,'').replace('/src/main.tsx','/src/portalPreviewMain.ts')
    .replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">')
    .replace('<title>','<title>OFFLINE TEST ONLY · '+target+' · ');
  }},
 }],
 build:{outDir:'.tmp/portal-preview/'+target,emptyOutDir:true},
}));
