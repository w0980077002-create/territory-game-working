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
   if(id.endsWith('/src/ui/App.tsx')){
    code=exact(code,"<Side icon=\"handshake\" label=\"Приглашение\" panel=\"invite\" style={{left:0,top:514}}/>","");
    code=exact(code," {(panel==='friends'||panel==='invite')&&<><PanelIntro icon=\"handshake\" title=\"Боевое братство\">Отправьте ссылку другу, чтобы он открыл игру в Telegram.</PanelIntro><ReferralPanel mode={panel}/></>}","");
    code=exact(code," return <>\n  <Suspense fallback={null}><OnlineArena player={p}/></Suspense>\n  {onArena&&<details className=\"saga-disclosure\"><summary>Предыдущий одиночный поединок</summary>{solo}</details>}\n </>;"," return solo;");
    code=exact(code,"  {isolatedProfile&&<Action kind=\"secondary\" onClick={mainHero}>Вернуться к основному герою</Action>}\n  <details className=\"saga-disclosure menu-heroes\" open={confirmHero||undefined}>\n   <summary>Другие герои на этом устройстве</summary>\n   <SavedHeroes onOpen={openHero}/>\n   <p className=\"hint\">Новый герой начинает с первого похода в отдельном слоте; текущий прогресс не меняется.</p>\n   <Action onClick={()=>setConfirmHero(true)}>Новый герой · первый поход</Action>\n   {confirmHero&&<div className=\"import-preview new-hero-confirm\" ref={revealOnMount}>\n    <h3>Начать нового героя?</h3>\n    <p>Текущий герой не удаляется: уровень {p.level} · этап {stageLabel(p.stage)} · предметов {p.inventory.length}. Новый герой хранится отдельно на этом устройстве.</p>\n    <p>Вернуться можно в любой момент: Меню → «Вернуться к основному герою»{isolatedProfile?' → «Другие герои на этом устройстве»':''}.</p>\n    <Action onClick={newHero}>Начать нового героя</Action>\n    <Action kind=\"secondary\" onClick={()=>setConfirmHero(false)}>Отмена</Action>\n   </div>}\n  </details>","");
    code=exact(code,"import {ReferralPanel} from './ReferralPanel';","");
    return code;
   }
   if(id.endsWith('/src/ui/TreasureShop.tsx')){
    code=exact(code,", ['donate','Донат']","");
    code=exact(code,"    {category==='donate'&&(communityEnabled&&signed?<StarsStore/>:<p className=\"hint\">Покупки за Telegram Stars доступны в игре внутри Telegram.</p>)}","");
    code=exact(code,"import {StarsStore} from './StarsStore';","");
    return code;
   }
   if(id.endsWith('/src/ui/TreasureChest.tsx')){
    code=exact(code," const {state,busy,message,buy,offers}=useBundleShop();","");
    code=exact(code," const dow=((new Date().getUTCDay()+6)%7)+1,used=new Set<string>();\n const monthly=state?.offers?.find(o=>o.sku===MONTHLY),card=!!state&&(!!monthly||!!state.vipUntil);\n const picks=state?tiers(dow).slice(0,card?2:3).map(list=>pick(offers,used,list)).filter((sku):sku is string=>!!sku):[];","");
    code=exact(code,"   <h3 className=\"chest-divider\"><span>Выгодные предложения</span></h3>\n   {!state&&<p className=\"chest-note\">{message||'Загрузка предложений…'}</p>}\n   {state&&<div className=\"chest-offers\">{picks.map(sku=><OfferCard key={sku} item={bundleItems.get(sku)!} offer={offers.get(sku)!}\n    busy={busy} open={state.open} buy={buy}/>)}\n    {card&&<MonthlyCard stars={monthly?.stars} vipUntil={state.vipUntil} busy={busy} open={state.open}\n     buy={()=>void buy({sku:MONTHLY,title:monthly!.title,stars:monthly!.stars,fund:null})}/>}</div>}\n   {state&&!state.open&&<p className=\"chest-note\">Продажи наборов скоро откроются</p>}\n   {state&&message&&<p className=\"chest-note\" role=\"status\">{message}</p>}\n","");
    code=exact(code,"openShopOn('donate')","openShopOn('all')");
    return code;
   }
   if(id.endsWith('/src/ui/SaveTools.tsx')){
    code=exact(code,"Резервная копия скопирована · сохраните её в «Избранном» Telegram или в заметках","Резервная копия скопирована · сохраните её в надёжном месте");
    return code;
   }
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
