// Dedicated local-only real SDK candidate. Production Vite config and offline preview untouched.
import {defineConfig,mergeConfig} from 'vite';
import {readFileSync} from 'node:fs';
import standard from './vite.config';
import {isPortalPreviewTarget} from './src/platform/portalPreviewTarget';

const target=process.env.VVR_PORTAL_PREVIEW;
if(!isPortalPreviewTarget(target))throw Error('Set VVR_PORTAL_PREVIEW to crazygames, gamepix or playgama');
const urls={crazygames:'https://sdk.crazygames.com/crazygames-sdk-v3.js',gamepix:'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',playgama:'https://bridge.playgama.com/v2/stable/playgama-bridge.js'} as const;
const provider=new URL(urls[target]).origin;
// Deliberately strict in local tests. Additional provider endpoints require separate review.
const policy="default-src 'self'; script-src 'self' "+provider+"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: "+provider+"; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self' "+provider+"; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
function exact(code:string,from:string,to:string){if(!code.includes(from))throw Error('SDK test entry changed: '+from);return code.replace(from,to)}
export default mergeConfig(standard,defineConfig({
 envPrefix:'VVR_REAL_TEST_UNUSED_',
 define:{__VVR_PORTAL_PREVIEW__:JSON.stringify(target),__ARENA_STAGING__:false,__WORLD_BOSS_URL__:JSON.stringify('')},
 build:{outDir:'.tmp/portal-real/'+target,emptyOutDir:true,modulePreload:false},
 plugins:[{
  name:'vvr-real-sdk-local-test-entry',enforce:'pre',
  transform(code,id){
   if(id.endsWith('/src/main.tsx')){
    const start="createRoot(document.getElementById('root')!).render(<App/>);";
    return exact(exact(exact(code,
     "import {useGame,isolatedProfile} from './core/store';","import {useGame,isolatedProfile,SAVE_KEY} from './core/store';"),
     "import {startCampaignProof} from './community/campaignProof';","import {startCampaignProof} from './community/campaignProof';\nimport {startPortalReal} from './portalRealMain';"),
     start,"startPortalReal({read:()=>{const s=useGame.getState();return {running:s.battle.running,panel:s.panel,kills:s.p.kills,recoveryRequired:s.recoveryRequired}},subscribe:handler=>useGame.subscribe(handler),saveKey:SAVE_KEY,pause:()=>{battle?.pause()},resume:()=>{battle?.resume()},audio:()=>{battle?.audioFrame()}});\n"+start);
   }
   if(id.endsWith('/src/core/profile.ts'))return exact(exact(code,"'lootborn-portal-preview-v1:'","'lootborn-portal-sdk-test-v1:'"),"'portal-preview:'","'portal-sdk-test:'");
   if(id.endsWith('/src/i18n/index.ts'))return exact(exact(code,"const KEY='vvr-lang';","const KEY='vvr-sdk-test-lang:"+target+"';"),
    "const tg=telegramLanguage();","const sdkLang=(window as unknown as {__VVR_SDK_BOOT__?:{language?:string}}).__VVR_SDK_BOOT__?.language;\n if(sdkLang)return /^ru(?:[-_]|$)/i.test(sdkLang)?'ru':'en';\n const tg=undefined as string|undefined;");
   if(id.endsWith('/src/game/Battle.ts'))return "import {portalHeld} from '../platform/realPortalGate';\n"+exact(exact(exact(code,
    "toggle(){if(useGame.getState().recoveryRequired)return;","toggle(){if(portalHeld()||useGame.getState().recoveryRequired)return;"),
    "resume(){const g=useGame.getState();","resume(){if(portalHeld())return;const g=useGame.getState();"),
    "update(dt:number,visualDt=dt/useGame.getState().speed){if(!this.running","update(dt:number,visualDt=dt/useGame.getState().speed){if(portalHeld()||!this.running");
   if(id.endsWith('/src/game/AudioDirector.ts'))return "import {portalMuted} from '../platform/realPortalGate';\n"+exact(exact(code,
    "unlock(enabled:boolean){","unlock(enabled:boolean){enabled=enabled&&!portalMuted();"),
    "frame(s:AudioFrame){","frame(s:AudioFrame){if(portalMuted())s={...s,enabled:false,hidden:true};");
  },
  transformIndexHtml:{order:'pre',handler(html){
   const telegram='<script src="https://telegram.org/js/telegram-web-app.js"></script>';
   const scripts=(target==='gamepix'?'<script src="./vvr-gamepix-config.js"></script>':'')+'<script src="'+urls[target]+'"></script>';
   return exact(exact(html,telegram,''),'<head>','<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">'+scripts)
    .replace('<title>','<title>REAL SDK LOCAL TEST ONLY · '+target+' · ');
  }},
  generateBundle(){
   this.emitFile({type:'asset',fileName:'vvr-sdk-bootstrap.js',source:readFileSync(new URL('./scripts/portal-sdk-bootstrap.js',import.meta.url),'utf8')});
   if(target==='gamepix')this.emitFile({type:'asset',fileName:'vvr-gamepix-config.js',source:"window.GamePixConfig={lifecycle:'manual'};\n"});
   if(target==='playgama')this.emitFile({type:'asset',fileName:'playgama-bridge-config.json',source:'{}\n'});
  },
 },{
  name:'vvr-sdk-gated-module-entry',enforce:'post',
  transformIndexHtml:{order:'post',handler(html){
   const pattern=/<script\b(?=[^>]*type="module")(?=[^>]*src="([^"]+)")[^>]*><\/script>/g;
   const found=[...html.matchAll(pattern)];if(found.length!==1)throw Error('Expected one built static game module, found '+found.length);
   const entry=found[0][1];if(!entry.startsWith('./assets/'))throw Error('Unexpected built module path: '+entry);
   return html.replace(pattern,'').replace('</body>','<script src="./vvr-sdk-bootstrap.js" data-target="'+target+'" data-entry="'+entry+'"></script></body>');
  }},
 }],
}));
