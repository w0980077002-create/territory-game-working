// Dedicated real SDK candidates. Cabinet QA is separate from loopback tests and production.
import {mountAtOnce} from './scripts/portal-main-entry';
import {readableText} from './scripts/portal-readable-text';
import {defineConfig,mergeConfig} from 'vite';
import {createHash} from 'node:crypto';
import {copyFileSync,existsSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import standard from './vite.config';
import {portalThirdPartyNotices} from './scripts/qa/portal-third-party-notices.mjs';
import {isPortalPreviewTarget} from './src/platform/portalPreviewTarget';

const target=process.env.VVR_PORTAL_PREVIEW;
if(!isPortalPreviewTarget(target))throw Error('Set VVR_PORTAL_PREVIEW to crazygames, gamepix, playgama or itchio');
const itch=target==='itchio';
// Shown in Playgama error reports. Raise it with every new public archive.
const releaseVersion='r17';
const mode=process.env.VVR_PORTAL_MODE??'local';
if(mode!=='local'&&mode!=='cabinet'&&mode!=='release'&&mode!=='host-preview'&&mode!=='player')throw Error('Unknown portal build mode');
// Public guest package for real players: no vendor-host fence, QA labels or strict CSP. Playgama only (#81).
const release=mode==='release';
if(release&&target!=='playgama')throw Error('Public package is prepared for Playgama only');
// Clean guest package to upload to CrazyGames, GamePix or itch.io: no QA labels, vendor-host fence, strict CSP or test hook (#237, #243).
const upload=mode==='player';
if(upload&&!itch&&target!=='crazygames'&&target!=='gamepix')throw Error('Player package is prepared for CrazyGames, GamePix and itch.io only');
const gamepixUpload=upload&&target==='gamepix';
if(itch&&mode!=='local'&&!upload)throw Error('itch.io has local QA and player packages only');
// GamePix candidate is strictly local: reuse the redrawn heroes and audio without repurposing a Playgama ZIP or removing the SDK QA host fence.
const gamepixCandidate=process.env.VVR_GAMEPIX_CANDIDATE==='1';
if(gamepixCandidate&&(target!=='gamepix'||mode!=='local'))throw Error('GamePix player-assets candidate is local QA only');
// A separate package for the GamePix cabinet's own Preview: real Player around it, never localhost and never a public release.
const hostPreview=mode==='host-preview';
if(hostPreview&&target!=='gamepix')throw Error('Host preview is prepared for GamePix only');
const gamepixPlayer=gamepixCandidate||hostPreview||gamepixUpload;
// CrazyGames' cabinet and the itch.io package show the same approved heroes and recorded sound as Playgama and GamePix.
const guestPlayer=target==='crazygames'&&(mode==='cabinet'||upload)||gamepixUpload||itch,playerAssets=release||gamepixPlayer||guestPlayer;
const cabinet=mode==='cabinet',stripped=cabinet||itch||playerAssets,namespace=upload?'portal-release-v1':itch?'itch-local-qa-v1':release?'portal-release-v1':hostPreview?'gamepix-host-preview-v1':gamepixCandidate?'gamepix-candidate-v1':cabinet?'portal-cabinet-v1':'portal-sdk-test-v1';
const outDir='.tmp/'+(upload?'portal-player':itch?'itch-local-qa':release?'portal-release':hostPreview?'portal-gamepix-host-preview':gamepixCandidate?'portal-gamepix-candidate':cabinet?'portal-cabinet':'portal-real')+'/'+target;
const urls={crazygames:'https://sdk.crazygames.com/crazygames-sdk-v3.js',gamepix:'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',playgama:'https://bridge.playgama.com/v2/stable/playgama-bridge.js',itchio:''} as const;
const provider=itch?'':new URL(urls[target]).origin;
// Deliberately strict in local tests. Additional provider endpoints require separate review.
const sdkOrigins=provider+(cabinet&&target==='playgama'?' https://playgama.com':'')+(hostPreview?' https://*.gamepix.com':'');
// GamePix's documented setup: this exact configuration, then its SDK, before anything of the game.
const manualConfig="window.GamePixConfig={lifecycle:'manual'};";
const policy="default-src 'self'; script-src 'self' "+(hostPreview?"'sha256-"+createHash('sha256').update(manualConfig).digest('base64')+"' ":'')+sdkOrigins+"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: "+sdkOrigins+"; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self' "+sdkOrigins+"; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
// Recorded sound of the public package only; the Telegram build never reads this folder.
const audioDir=new URL('./assets/portal-audio/',import.meta.url);
const audioFiles=playerAssets&&existsSync(audioDir)?readdirSync(audioDir).filter(name=>/^[a-z_]+\.mp3$/.test(name)).sort():[];
// New heroes of the public package (scripts/prepare_portal_art.py). Telegram and the QA builds keep their own drawings.
const heroArtDir=new URL('./assets/portal-art/',import.meta.url),heroArtData=new URL('portal-art.json',heroArtDir).pathname;
const heroWords=[['Стрелы издалека','Камни издалека'],['Arrows from afar','Stones from afar'],['Стрелы замедляют цель','Камни замедляют цель'],['Arrows slow the target','Stones slow the target'],
 ['Воин с крылатым шлемом','Воин в большом шлеме'],['Warrior in a winged helmet','Warrior in an oversized helmet'],['даже при стрельбе из лука','даже издалека'],['even with a bow','even from afar']] as const;
// The road guest stays in Telegram only. Portal packages carry neither her drawings nor her lines; the caravan itself, its raiders and rewards stay.
const guest='cappuccina_approved',guestLines=['Балерина Капучина','Балерина Капучина, только утверждённый коричневый вариант','Берегись паутины!'];
function cut(code:string,from:string,to:string){const begin=code.indexOf(from),end=code.indexOf(to,begin);if(begin<0||end<0)throw Error('Road guest changed: '+from);return code.slice(0,begin)+code.slice(end)}
function exact(code:string,from:string,to:string){if(!code.includes(from))throw Error('SDK test entry changed: '+from);return code.replace(from,to)}
export default mergeConfig(standard,defineConfig({
 envPrefix:'VVR_REAL_TEST_UNUSED_',
 define:{__VVR_PORTAL_RELEASE__:release,__VVR_GAMEPIX_CANDIDATE__:gamepixPlayer,__VVR_GAMEPIX_HOST_PREVIEW__:hostPreview||gamepixUpload,__VVR_PORTAL_AUDIO__:JSON.stringify(audioFiles.map(name=>name.slice(0,-4))),__VVR_PORTAL_PREVIEW__:JSON.stringify(target),__ARENA_STAGING__:false,__WORLD_BOSS_URL__:JSON.stringify('')},
 build:{outDir,emptyOutDir:true,modulePreload:false,target:'es2020'},
 plugins:[{
  name:'vvr-real-sdk-local-test-entry',enforce:'pre',
  transform(code,id){
   if(target==='crazygames'&&/\.css($|\?)/.test(id))return readableText(code);
   if(id.endsWith('/src/main.tsx')){
    if(target==='crazygames')code=exact(code,"import './ui/pveSideSize.css';","import './ui/pveSideSize.css';\nimport './ui/crazygamesLayout.css';");
    if(release)code=exact(code,"import './ui/pveSideSize.css';","import './ui/pveSideSize.css';\nimport './ui/playgamaLayout.css';");
    if(playerAssets)code=exact(code,"import './ui/pveSideSize.css';","import './ui/pveSideSize.css';\nimport './ui/portalLayout.css';");
    code=mountAtOnce(code);
    if(stripped){
     const begin=code.indexOf('// Test hook for isolated');
     const end=code.indexOf("createRoot(document.getElementById('root')!).render(<App/>);");
     if(begin<0||end<begin)throw Error('Main test hook changed');
     code=code.slice(0,begin)+code.slice(end);
     const onlineBegin=code.indexOf('// Open the Arena session');
     const onlineEnd=code.indexOf('startCollectionTracking();',onlineBegin);
     if(onlineBegin<0||onlineEnd<onlineBegin)throw Error('Main online startup changed');
     code=code.slice(0,onlineBegin)+code.slice(onlineEnd);
    }
    const start="createRoot(document.getElementById('root')!).render(<App/>);";
    return exact(exact(exact(code,
     "import {useGame,isolatedProfile} from './core/store';","import {useGame,isolatedProfile,SAVE_KEY,parseSave} from './core/store';"),
     "import {startCampaignProof} from './community/campaignProof';","import {startCampaignProof} from './community/campaignProof';\nimport {startPortalReal} from './portalRealMain';"),
     start,"if(startPortalReal({read:()=>{const s=useGame.getState();return {running:s.battle.running,panel:s.panel,kills:s.p.kills,stage:s.p.stage,recoveryRequired:s.recoveryRequired}},subscribe:handler=>useGame.subscribe(handler),saveKey:SAVE_KEY,pause:()=>{battle?.pause()},resume:()=>{battle?.resume()},audio:()=>{battle?.audioFrame()},validateSave:raw=>!!parseSave(raw,true)}))\n"+start);
   }
   if(id.endsWith('/src/core/profile.ts')){
    code=exact(exact(code,"'lootborn-portal-preview-v1:'",JSON.stringify('lootborn-'+namespace+':')),"'portal-preview:'",JSON.stringify(namespace+':'));
    if(stripped)code=exact(code,"const requested=params.get('hero')??params.get('testProfile')\n  ??(launch==='mail_acceptance'?'mail-acceptance':acceptanceLaunch?'carnival-acceptance':null);","const requested=null as string|null;");
    return code;
   }
   if((release||upload)&&id.endsWith('/src/platform/playgamaProgress.ts'))return exact(exact(code,"'vvr_sdk_test_progress_v1'","'vvr_progress_v1'"),"'lootborn-portal-sdk-test-v1:playgama'","'lootborn-portal-release-v1:playgama'");
   if(cabinet&&id.endsWith('/src/platform/playgamaProgress.ts'))return exact(exact(code,"'vvr_sdk_test_progress_v1'","'vvr_cabinet_progress_v1'"),"'lootborn-portal-sdk-test-v1:playgama'","'lootborn-portal-cabinet-v1:playgama'");
   if((cabinet||release||hostPreview||upload)&&id.endsWith('/src/portalRealMain.ts')){
    const begin=code.indexOf(' Object.assign(window,{__VVR_PORTAL_TEST__');
    const end=code.indexOf(' return true;',begin);
    if(begin<0||end<begin)throw Error('SDK test hook changed');
    return code.slice(0,begin)+code.slice(end);
   }
   // The public package has recorded music: a new guest hears it from the first tap. Saved choices are kept.
   if(playerAssets&&id.endsWith('/src/core/store.ts')){
    code=exact(code,'sound:false,','sound:true,');
    if(target!=='playgama')return code; // Others are not routed through Playgama's storage transform below.
   }
   if(target==='playgama'&&['/src/core/store.ts','/src/core/saveChoice.ts','/src/core/conflictBackup.ts'].some(path=>id.endsWith(path)))
    return "import {playgamaGameStorage} from '../platform/playgamaProgressRuntime';\n"+code.replace(/\blocalStorage\b/g,'playgamaGameStorage');
   if(target==='playgama'&&id.endsWith('/src/core/lootStorage.ts'))
    return "export function observeLootSave(_raw:string,_replaced=false){}\nexport function lootStorageNotice(){return undefined}";
   if(id.endsWith('/src/i18n/index.ts')){
    // Portal players mostly read English. As a separate file the dictionary could fail or arrive late, and the game stayed Russian.
    code="import enDict from './en.json';\nimport polishDict from './en.polish.json';\n"+exact(code,
     "const [dict,polish]=await Promise.all([read(new URL('./en.json',import.meta.url).href),read(new URL('./en.polish.json',import.meta.url).href)]);",
     "const dict:Record<string,string>=enDict,polish:Record<string,string>=polishDict;");
    if(target==='playgama')code="import {getPlaygamaLanguage,commitPlaygamaLanguage} from '../platform/playgamaProgressRuntime';\n"+exact(exact(code,
     "try{const saved=localStorage.getItem(KEY);if(saved==='ru'||saved==='en')return saved}catch{/* storage blocked */}",
     "const saved=getPlaygamaLanguage();if(saved)return saved;"),
     "try{localStorage.setItem(KEY,next)}catch{/* storage blocked */}\n location.reload();",
     "void commitPlaygamaLanguage(next).then(ok=>{if(ok)location.reload()});");
    return exact(exact(code,"const KEY='vvr-lang';","const KEY='vvr-"+(upload?'release':itch?'itch-local-qa':release?'release':hostPreview?'gamepix-host-preview':gamepixCandidate?'gamepix-candidate':cabinet?'cabinet':'sdk-test')+"-lang:"+target+"';"),
    "const tg=telegramLanguage();",// itch.io has no SDK to ask, so its visitors get the language of their browser.
    (itch?"const sdkLang=navigator.language||'en';\n":"const sdkLang=(window as unknown as {__VVR_SDK_BOOT__?:{language?:string}}).__VVR_SDK_BOOT__?.language;\n")+" if(sdkLang)return /^ru(?:[-_]|$)/i.test(sdkLang)?'ru':'en';\n const tg=undefined as string|undefined;");
   }
   if(id.endsWith('/src/ui/App.tsx')){
    if(target==='crazygames'||release)code=exact(code,'return Math.min(width/864,height/1536);','return window.matchMedia("(min-aspect-ratio: 4/3)").matches?Math.min(width/1728,height/960):Math.min(width/864,height/1536);');
    code=exact(code,"<Side icon=\"handshake\" label=\"Приглашение\" panel=\"invite\" style={{left:0,top:514}}/>","");
    code=exact(code," {(panel==='friends'||panel==='invite')&&<><PanelIntro icon=\"handshake\" title=\"Боевое братство\">Отправьте ссылку другу, чтобы он открыл игру в Telegram.</PanelIntro><ReferralPanel mode={panel}/></>}","");
    code=exact(code," return <>\n  <Suspense fallback={null}><OnlineArena player={p}/></Suspense>\n  {onArena&&<details className=\"saga-disclosure\"><summary>Предыдущий одиночный поединок</summary>{solo}</details>}\n </>;"," return solo;");
    code=exact(code,"  {isolatedProfile&&<Action kind=\"secondary\" onClick={mainHero}>Вернуться к основному герою</Action>}\n  <details className=\"saga-disclosure menu-heroes\" open={confirmHero||undefined}>\n   <summary>Другие герои на этом устройстве</summary>\n   <SavedHeroes onOpen={openHero}/>\n   <p className=\"hint\">Новый герой начинает с первого похода в отдельном слоте; текущий прогресс не меняется.</p>\n   <Action onClick={()=>setConfirmHero(true)}>Новый герой · первый поход</Action>\n   {confirmHero&&<div className=\"import-preview new-hero-confirm\" ref={revealOnMount}>\n    <h3>Начать нового героя?</h3>\n    <p>Текущий герой не удаляется: уровень {p.level} · этап {stageLabel(p.stage)} · предметов {p.inventory.length}. Новый герой хранится отдельно на этом устройстве.</p>\n    <p>Вернуться можно в любой момент: Меню → «Вернуться к основному герою»{isolatedProfile?' → «Другие герои на этом устройстве»':''}.</p>\n    <Action onClick={newHero}>Начать нового героя</Action>\n    <Action kind=\"secondary\" onClick={()=>setConfirmHero(false)}>Отмена</Action>\n   </div>}\n  </details>","");
    code=exact(code,"import {ReferralPanel} from './ReferralPanel';","");
    if(stripped){
     code=exact(code,"import {TonWallet} from './TonWallet';","");
     code=exact(code,"  {Community&&<TonWallet/>}","");
     code=exact(code,"const Community=communityEnabled?lazy(()=>import('./CommunityPanel').then(module=>({default:module.CommunityPanel}))):null;","const Community=null;");
     code=exact(code,"const OnlineArena=lazy(()=>import('./OnlineArena').then(module=>({default:module.OnlineArena})));","");
    }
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
    if(target==='playgama'){
     // #245 adds a local recovery probe; Playgama remains Bridge-only, not browser storage.
     code=exact(code,"  const [hasFurthest] = useState(()=>{try{return !!localStorage.getItem(SAVE_KEY+':furthest-copy')}catch{return false}});\n","");
     code=exact(code,"    <div className=\"save-actions\">\n      <button type=\"button\" className=\"action\" onClick={()=>file.current?.click()}>Импорт сохранения</button>\n      <button type=\"button\" className=\"action secondary\" aria-expanded={pasteOpen} onClick={()=>setPasteOpen(open=>!open)}>Вставить резервную копию</button>\n      {telegramProfile&&<>\n        <button type=\"button\" className=\"action secondary\" onClick={previewCloud}>Открыть копию из Telegram</button>\n        <button type=\"button\" className=\"action secondary\" onClick={()=>previewLocal(LEGACY_SAVE_KEY,'На этом устройстве нет прежнего сохранения',true)}>Открыть прежнее сохранение на устройстве</button>\n      </>}\n      <button type=\"button\" className=\"action secondary\" onClick={()=>previewLocal(SAVE_KEY+':before-import','Резервной копии пока нет',false)}>Предыдущая резервная копия</button>\n      {hasFurthest&&<button type=\"button\" className=\"action secondary\" onClick={()=>previewLocal(SAVE_KEY+':furthest-copy','Резервной копии пока нет',true)}>Копия с самым большим прогрессом</button>}\n    </div>\n    {communityEnabled&&telegramProfile&&<div className=\"save-actions\">\n      <button type=\"button\" className=\"action secondary\" disabled={serverBusy} onClick={()=>void previewServer(false)}>Открыть облачную копию</button>\n      <button type=\"button\" className=\"action secondary\" disabled={serverBusy} onClick={()=>void previewServer(true)}>Предыдущая облачная копия</button>\n      {serverRevision!==undefined&&!useGame.getState().recoveryRequired&&<button type=\"button\" className=\"action secondary\"\n        disabled={serverBusy} onClick={()=>void saveServer()}>Сохранить в облаке</button>}\n    </div>}\n    {pasteOpen&&<label>Текст резервной копии\n      <textarea ref={paste} rows={3} spellCheck={false} autoComplete=\"off\"/>\n      <button type=\"button\" className=\"action\" onClick={previewText}>Проверить копию</button>\n    </label>}\n    <input ref={file} type=\"file\" accept=\"application/json\" hidden onChange={event=>void previewFile(event.currentTarget)}/>\n    {candidate&&<div className=\"import-preview\" ref={reveal}>\n      <h3>Восстановить сохранение?</h3>\n      <p>Последняя игра: {savedTime(candidate.player.playedAt??candidate.player.savedAt)??'—'}</p>\n      {!useGame.getState().recoveryRequired&&compareProgress(candidate.player,useGame.getState().p)<0&&<p role=\"alert\">Здесь прогресса меньше, чем сейчас.</p>}\n      <p>Уровень {candidate.player.level} · этап {stageLabel(candidate.player.stage)} · волна {candidate.player.wave}/5<br/>\n        Предметов: {candidate.player.inventory.length} · золото {number.format(candidate.player.gold)}<br/>\n        Самоцветы {number.format(candidate.player.gems)} · Хаосит {number.format(candidate.player.chaosite)}</p>\n      <p>Текущий прогресс сначала сохранится в резервную копию на этом устройстве.</p>\n      <button type=\"button\" className=\"action\" onClick={restore}>Восстановить этот прогресс</button>\n      <button type=\"button\" className=\"action secondary\" onClick={()=>setCandidate(undefined)}>Отмена</button>\n    </div>}\n","");
     code=exact(code,"    <p className=\"hint\">Прогресс сохраняется автоматически. {isolatedProfile?'Дополнительный герой хранится локально.':telegramProfile?'Прогресс Telegram хранится отдельно. Играйте на одном устройстве за раз. При расхождении копий выберите нужную вручную.':'Прогресс браузера хранится на этом устройстве.'} Для переноса используйте экспорт.</p>",release?"    <p className=\"hint\">Прогресс сохраняется автоматически.</p>":"    <p className=\"hint\">Прогресс сохраняется через Playgama Bridge. Дождитесь подтверждения записи перед закрытием игры. Экспорт содержит текущий черновик, а не подтверждение записи.</p>");
    }
    return code;
   }
   if(target==='crazygames'&&id.endsWith('/src/game/Battle.ts')){
    code=exact(code,'labels.map(f=>({...f,text:tr(f.text)}))','labels.map(f=>({...f,text:tr(f.text),size:Math.max(f.size,Math.ceil(11*864/Math.max(1,this.canvas.getBoundingClientRect().width)))}))');
   }
   if(id.endsWith('/src/game/Battle.ts'))return "import {portalHeld} from '../platform/realPortalGate';\n"+exact(exact(exact(code,
    "toggle(){if(useGame.getState().recoveryRequired)return;","toggle(){if(portalHeld()||useGame.getState().recoveryRequired)return;"),
    "resume(){const g=useGame.getState();","resume(){if(portalHeld())return;const g=useGame.getState();"),
    "update(dt:number,visualDt=dt/useGame.getState().speed){if(!this.running","update(dt:number,visualDt=dt/useGame.getState().speed){if(portalHeld()||!this.running");
   if(playerAssets&&id.endsWith('/src/game/AudioDirector.ts'))return "export {audio} from '../platform/portalAudio';";
   // GamePix pause/resume includes mute. Preserve player mute and independent visibility holds.
   // Telegram's payment names are only unused data here; a portal package carries none of them.
   if((hostPreview||guestPlayer)&&id.endsWith('/src/platform/plan.ts'))return exact(code,"live:['telegram_stars','ton']","live:[]");
   if((hostPreview||guestPlayer)&&id.endsWith('/config/test-balance.v1.json'))return exact(code,'telegram_stars_enabled','stars_enabled');
   if((gamepixPlayer||guestPlayer)&&id.endsWith('/src/platform/portalAudio.ts'))return exact(code,"import {portalMuted}","import {portalMuted,portalHeld}").replaceAll("!portalMuted()","!portalMuted()&&!portalHeld()");
   if(id.endsWith('/src/game/AudioDirector.ts'))return "import {portalMuted} from '../platform/realPortalGate';\n"+exact(exact(code,
    "unlock(enabled:boolean){","unlock(enabled:boolean){enabled=enabled&&!portalMuted();"),
    "frame(s:AudioFrame){","frame(s:AudioFrame){if(portalMuted())s={...s,enabled:false,hidden:true};");
  },
  transformIndexHtml:{order:'pre',handler(html){
   const telegram='<script src="https://telegram.org/js/telegram-web-app.js"></script>';
   if(target==='gamepix')html=exact(html,'maximum-scale=1,viewport-fit=cover','maximum-scale=1,user-scalable=no,viewport-fit=cover');
   const configScript=hostPreview||gamepixUpload?'<script>'+manualConfig+'</script><script src="'+urls.gamepix+'"></script>':target==='gamepix'?'<script defer src="./vvr-gamepix-config.js"></script>':'';
   if(release||upload)return exact(exact(exact(exact(exact(html,telegram,''),'<html lang="ru">','<html lang="en">'),'<title>Viking vs Rome · Lootborn Saga</title>','<title>VIKING VS ROME</title>'),
    'Сражайся в Ледяных вершинах. Добыча, герои и крылья — Viking vs Rome.','Fight the legions, collect gear and lead your Viking hero.'),'<head>','<head>'+configScript);
   if(hostPreview)html=exact(exact(html,'<html lang="ru">','<html lang="en">'),'Сражайся в Ледяных вершинах. Добыча, герои и крылья — Viking vs Rome.','Fight the legions, collect gear and lead your Viking hero.');
   return exact(exact(html,telegram,''),'<head>','<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">'+configScript)
    .replace(/<title>[^<]*/,title=>hostPreview?'<title>VIKING VS ROME · HOST-PREVIEW':title)
    .replace('<title>','<title>'+(hostPreview?'':itch?'ITCH.IO LOCAL QA ONLY':gamepixCandidate?'GAMEPIX LOCAL CANDIDATE ONLY':cabinet?'CABINET QA ONLY':'REAL SDK LOCAL TEST ONLY')+(hostPreview?'':' · '+target+' · '));
  }},
  closeBundle(){if(stripped){for(const file of ['tonconnect-manifest.json','tonconnect-icon.png','fonts/OFL-RobotoCondensed.txt'])rmSync(outDir+'/'+file,{force:true});}},
  generateBundle(){
   // Only immutable QA packages, never standard/live builds.
   if(stripped)for(const file of ['Apache-2.0.txt',...(playerAssets?['RobotoCondensed-NOTICE.txt','RobotoCondensed-OFL.txt']:['RobotoCondensed-QA-NOTICE.txt'])])
    this.emitFile({type:'asset',fileName:'fonts/'+file,source:readFileSync(new URL('./scripts/qa/font-notices/'+file,import.meta.url))});
   if(itch)this.emitFile({type:'asset',fileName:'vvr-itch-storage.js',source:readFileSync(new URL('./scripts/itch-storage-guard.js',import.meta.url),'utf8')});
   else this.emitFile({type:'asset',fileName:'vvr-sdk-bootstrap.js',source:readFileSync(new URL('./scripts/portal-sdk-bootstrap.js',import.meta.url),'utf8')});
   this.emitFile({type:'asset',fileName:'vvr-portal-loading.css',source:readFileSync(new URL('./scripts/portal-loading.css',import.meta.url),'utf8')});
   if(target==='gamepix'&&!hostPreview&&!gamepixUpload)this.emitFile({type:'asset',fileName:'vvr-gamepix-config.js',source:"window.GamePixConfig={lifecycle:'manual'};\n"});
   if(target==='playgama')this.emitFile({type:'asset',fileName:'playgama-bridge-config.json',source:'{}\n'});
   for(const name of [...audioFiles,...(audioFiles.length?['LICENSE.txt']:[])])
    this.emitFile({type:'asset',fileName:'audio/'+(name==='LICENSE.txt'?'PORTAL-LICENSE.txt':name),source:readFileSync(new URL(name,audioDir))});
  },
 },...(release?[{
  // Runs after the entry plugin: whatever still names browser storage gets memory of the visit instead.
  name:'vvr-release-no-browser-storage',enforce:'pre' as const,
  transform(code:string,id:string){
   if(!/\/src\/.*\.tsx?$/.test(id)||!/\b(?:localStorage|sessionStorage)\b/.test(code))return;
   return "import {sessionMemory} from '"+new URL('./src/platform/sessionMemory.ts',import.meta.url).pathname+"';\n"+code.replace(/\b(?:localStorage|sessionStorage)\b/g,'sessionMemory');
  },
 }]:[]),...(playerAssets?[{
  // Same hero ids, roles, damage and reach: only drawings and the points measured on them change.
  name:'vvr-release-heroes',enforce:'pre' as const,
  transform(code:string,id:string){
   if(/\/src\/.*\.(?:tsx?|json)$/.test(id))for(const [from,to] of heroWords)code=code.replaceAll(from,to);
   // The strongman throws a stone where the archer shot an arrow; flight, damage and enemy arrows stay.
   if(id.endsWith('/src/game/Battle.ts'))return exact(code,"c.rotate(angle);if(b.kind==='arrow'||","c.rotate(angle);if(b.kind==='arrow'&&b.source==='hero'){c.rotate(b.t*14);c.fillStyle=b.stun?'#ffe08a':'#7d7683';c.strokeStyle='#2b2430';c.lineWidth=3;c.beginPath();c.moveTo(-13,-4);c.lineTo(-5,-12);c.lineTo(8,-10);c.lineTo(14,1);c.lineTo(7,11);c.lineTo(-8,10);c.closePath();c.fill();c.stroke();c.fillStyle='#b5afba';c.beginPath();c.moveTo(-5,-8);c.lineTo(5,-7);c.lineTo(1,-1);c.lineTo(-8,-2);c.closePath();c.fill()}else if(b.kind==='arrow'||");
   const withArt=(from:string,to:string)=>"import portalArt from '"+heroArtData+"';\n"+exact(code,from,to);
   if(id.endsWith('/src/game/actorGeometry.ts'))return withArt('...registry,...runRegistry}','...registry,...runRegistry,...portalArt.clips}');
   if(id.endsWith('/src/game/Impact.ts'))return withArt('p=swordTips[poseFrame({attack,hurt})]','p=portalArt.tips.winged_helmet_warrior[poseFrame({attack,hurt})]');
   if(id.endsWith('/src/game/heroAttachments.ts'))return withArt('const sockets=backSockets[id];','const sockets=((portalArt.sockets as unknown as typeof backSockets)[id]??backSockets[id]);');
   // The old recolouring boxes fit the old silhouettes; the rarity glow of the weapon stays.
   if(id.endsWith('/src/game/animation.ts'))return withArt("if(id!==heroArt[p.heroClass]||","if(id in portalArt.clips||id!==heroArt[p.heroClass]||");
   if(id.endsWith('/src/game/weaponAura.ts')){
    // Steel is also on the helmet and the shield rim: take the piece the measured blade point lies on.
    code=exact(code,'function buildMask(img:HTMLImageElement,id:string,','function buildMask(img:HTMLImageElement,id:string,frame:number,');
    // A radius marks a weapon that is one round piece, the stone hammer.
    code=exact(code,' const hit=new Uint8Array(w*h);',' const hit=new Uint8Array(w*h),blade=(portalArt.blades as Record<string,number[][]>)[id]?.[frame];');
    code=exact(code,'weaponPixel(id,px[n],px[n+1],px[n+2],x/w,y/h))','(blade?.[2]?Math.hypot(x-blade[0],y-blade[1])<blade[2]:weaponPixel(id,px[n],px[n+1],px[n+2],x/w,y/h)))');
    code=exact(code,'m=buildMask(img,id,sx','m=buildMask(img,id,frame,sx');
    return withArt(' const out=c.createImageData(w,h)',` if(blade&&!blade[2]){let near=0,best=144;for(let i=0;i<label.length;i++){if(!label[i]||sizes[label[i]]<12)continue;const d=(i%w-blade[0])**2+((i-i%w)/w-blade[1])**2;if(d<best){best=d;near=label[i]}}for(let k=0;k<keep.length;k++)keep[k]=k>0&&k===near}
 const out=c.createImageData(w,h)`);
   }
   return code;
  },
  closeBundle:{order:'post' as const,handler(){
   for(const name of readdirSync(heroArtDir).filter(name=>name.endsWith('.webp')))copyFileSync(new URL(name,heroArtDir),outDir+'/art/'+name);
  }},
 },{
  name:'vvr-portal-without-guest',enforce:'pre' as const,
  transform(code:string,id:string){
   if(id.endsWith('/src/game/Battle.ts'))return cut(cut(code," if(!dark&&this.phase==='walk'&&!this.director.hidesResident()){"," const actors:Array<")," if(!dark&&this.phase==='victory'&&this.boss)actors.push(",' for(const u of this.units){');
   if(id.endsWith('/src/game/WorldDirector.ts'))return exact(exact(cut(code,"  list.push({y:742,paint:()=>b.character('"+guest+"'",'  for(const [n,id] of (raiders'),
    "    else if(ev.kind==='caravan'){b.brain.emote('spot','!',1.8,this.sx(-70),640)}\n",''),"brain.emote('spot','♥',1.6,this.sx(-70),640);",'');
   if(id.endsWith('/src/data/characters.json')){
    const all=JSON.parse(code) as {id:string}[],rest=all.filter(c=>c.id!==guest);if(rest.length!==all.length-1)throw Error('Road guest changed: characters');return JSON.stringify(rest);
   }
   for(const [file,keys] of [['/src/data/animation-frames.json',[guest]],['/src/i18n/en.json',guestLines]] as const)if(id.endsWith(file)){
    const all=JSON.parse(code) as Record<string,unknown>;for(const key of keys){if(!(key in all))throw Error('Road guest changed: '+key);delete all[key]}return JSON.stringify(all);
   }
  },
  closeBundle:{order:'post' as const,handler(){rmSync(outDir+'/art/'+guest+'.webp')}},
 }]:[]),{
  // «Полночь 2027» is a Telegram event: its window, the greeting link and the Troll's drawings stay out of portal packages.
  name:'vvr-portal-without-midnight',enforce:'pre' as const,
  transform(code:string,id:string){
   if(id.endsWith('/src/ui/midnight/MidnightEntry.tsx'))return "export const midnightName='';export const MidnightEntry=()=>null;export const MidnightTitle=()=>null;export const MidnightArchive=()=>null;";
   if(id.endsWith('/src/ui/App.tsx'))return exact(cut(code," {panel==='midnight'&&<MidnightPanel"," {panel==='events'&&"),"import {MidnightPanel} from './midnight/MidnightPanel';","");
  },
  closeBundle:{order:'post' as const,handler(){for(const name of ['snow_troll','bosses/snow_troll'])rmSync(outDir+'/art/'+name+'.webp')}},
 },{
  name:'vvr-sdk-gated-module-entry',enforce:'post',
  transformIndexHtml:{order:'post',handler(html){
   // Portals show their own loader until the SDK is ready; the still title of the Telegram page would stay under it.
   const rootBegin=html.indexOf('<div id="root">'),still='VIKING<br>VS ROME</div></div>',rootEnd=html.indexOf(still,rootBegin);
   if(rootBegin<0||rootEnd<rootBegin)throw Error('Loading page changed');
   html=html.slice(0,rootBegin)+'<div id="root"></div>'+html.slice(rootEnd+still.length);
   const pattern=/<script\b(?=[^>]*type="module")(?=[^>]*src="([^"]+)")[^>]*><\/script>/g;
   const found=[...html.matchAll(pattern)];if(found.length!==1)throw Error('Expected one built static game module, found '+found.length);
   const entry=found[0][1];if(!entry.startsWith('./assets/'))throw Error('Unexpected built module path: '+entry);
   const loader='<div id="vvr-portal-loading" class="vvr-portal-loading" data-phase="sdk"><div class="vvr-portal-loading-inner"><h1>VIKING VS ROME</h1><div class="vvr-portal-spinner" aria-hidden="true"></div><p id="vvr-portal-loading-message" role="status" aria-live="polite">Loading game services…</p></div></div>';
   if(itch)return html.replace('<title>','<script src="./vvr-itch-storage.js"></script><title>').replace('</head>','<link rel="stylesheet" href="./vvr-portal-loading.css"></head>')
    .replace('<div id="root"></div>',loader.replace('Loading game services…',upload?'Loading game…':'Local QA only · Loading…')+'<div id="root" inert aria-busy="true"></div>');
   if(release){
    // Playgama required steps: Bridge is the first script of <head>, and nothing of the game loads or shows before initialize().
    const style=/<link rel="stylesheet"[^>]*href="(\.\/assets\/[^"]+\.css)"[^>]*>/g,styles=[...html.matchAll(style)];
    if(styles.length!==1)throw Error('Expected one built stylesheet, found '+styles.length);
    return exact(exact(exact(html.replace(pattern,'').replace(style,''),'<head>','<head><script src="'+urls[target]+'"></script>'),
     '</head>','<link rel="stylesheet" href="./vvr-portal-loading.css"></head>'),'<div id="root"></div>',loader.replace(' data-phase="sdk"',' data-phase="sdk" hidden')+'<div id="root" inert aria-busy="true"></div>')
     .replace('</body>','<script defer src="./vvr-sdk-bootstrap.js" data-target="'+target+'" data-mode="'+mode+'" data-sdk="'+urls[target]+'" data-version="'+releaseVersion+'" data-style="'+styles[0][1]+'" data-entry="'+entry+'"></script></body>');
   }
   return html.replace(pattern,'').replace('</head>','<link rel="stylesheet" href="./vvr-portal-loading.css"></head>')
    .replace('<div id="root"></div>',loader+'<div id="root" inert aria-busy="true"></div>')
    .replace('</body>','<script defer src="./vvr-sdk-bootstrap.js" data-target="'+target+'" data-mode="'+mode+'" data-sdk="'+urls[target]+'" data-entry="'+entry+'"></script></body>');
  }},
 },...(stripped?[portalThirdPartyNotices({root:process.cwd(),target})]:[])],
}));
