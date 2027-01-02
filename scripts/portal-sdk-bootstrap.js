/* Classic script, generated only into dedicated SDK test output. No game code is
 * loaded before the selected real SDK is available/initialized. Cabinet QA only, not a release. */
(function(){
 const script=document.currentScript;
 const target=script.dataset.target, entry=script.dataset.entry, sdkUrl=script.dataset.sdk;
 const mode=script.dataset.mode||'local',release=mode==='release',hostPreview=mode==='host-preview',player=release||hostPreview||mode==='player'&&target==='gamepix';
 // CrazyGames upload: real players on the site, but its SDK is still loaded here and not in <head>.
 const upload=mode==='player',forPlayers=player||upload;
 const root=document.getElementById('root');
 const overlay=document.getElementById('vvr-portal-loading'),message=document.getElementById('vvr-portal-loading-message');
 const status={target,initialized:false,events:[],error:null};
 let styles,moduleDeadline,finished=false,language=target==='crazygames'||forPlayers?'en':navigator.language;
 function display(phase){
  const ru=/^ru(?:[-_]|$)/i.test(language||''),late=phase==='late';
  const labels=ru?{sdk:'Подключение игровых сервисов…',game:'Загрузка игры…',late:'Игра загружается дольше обычного…',failed:finished?'Игра остановлена для защиты прогресса. Последние изменения могли не сохраниться.':'Не удалось запустить игру. Попробуйте обновить страницу.'}:{sdk:'Loading game services…',game:'Loading game…',late:'Loading takes longer than usual…',failed:finished?'Game stopped to protect progress. Recent changes may not be saved.':'Unable to start the game. Try reloading the page.'};
  overlay.hidden=false;overlay.dataset.phase=phase;message.setAttribute('role',phase==='failed'?'alert':'status');message.textContent=labels[phase];
  if(forPlayers&&(phase==='failed'||late))retryButton(ru);
 }
 // Players need a way back in: the last confirmed copy is kept by Bridge.
 function retryButton(ru){
  if(document.getElementById('vvr-portal-retry'))return;
  const button=document.createElement('button');button.id='vvr-portal-retry';button.type='button';
  button.textContent=ru?'Обновить':'Reload';button.addEventListener('click',()=>location.reload());
  message.after(button);
 }
 // Playing without saving is said openly, over a game that already works.
 function unsavedNote(){
  const ru=/^ru(?:[-_]|$)/i.test(language||''),note=document.createElement('div'),text=document.createElement('p');
  note.id='vvr-portal-unsaved';note.setAttribute('role','status');
  text.textContent=ru?'Сохранения сейчас недоступны: этот поход не сохранится. Прежний прогресс не тронут.':'Saves are unavailable right now: this visit will not be saved. Your earlier progress is untouched.';
  const add=(label,act)=>{const button=document.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',act);note.append(button)};
  note.append(text);add(ru?'Обновить':'Reload',()=>location.reload());add(ru?'Играть так':'Play anyway',()=>note.remove());
  document.body.append(note);
 }
 window.__VVR_PORTAL_LOADING__={
  finish(){clearTimeout(moduleDeadline);if(status.error)return;finished=true;overlay.hidden=true;root.setAttribute('aria-busy','false');if(status.unsaved)unsavedNote();},
  fail(){clearTimeout(moduleDeadline);root.inert=true;root.setAttribute('aria-busy','false');display('failed');}
 };
 if(!release)display('sdk'); // Playgama: no game screen before Bridge is initialized
 window.__VVR_SDK_BOOT__=status;
 function fail(error){
  status.error=String(error instanceof Error?error.message:error);
  window.__VVR_PORTAL_LOADING__.fail();
  console.error('Real SDK bootstrap:',status.error);
 }
 function timeout(promise,ms=release?40000:18000){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error('SDK initialization timed out')),ms))]).finally(()=>clearTimeout(timer));
 }
 // Players: a tab opened in the background draws nothing until it is shown, and a slow line is not a failure.
 // Count only visible seconds, then offer a reload; the game still opens by itself once it is ready.
 function waitForGame(seconds){
  moduleDeadline=setTimeout(()=>{
   if(!document.hidden)seconds--;
   if(seconds>0)return waitForGame(seconds);
   display('late');console.error('Real SDK bootstrap: Game did not become ready');
  },1000);
 }
 // Playgama refuses a read after 5 s of silence, or at once where the browser blocks storage. One refusal is not the end:
 // ask three times, then let the player in without saving. Nothing is written in such a visit, so an earlier copy stays whole.
 // Damaged stored data is a different case and still stops the start.
 async function readSave(storage,key){
  if(!release)return timeout(storage.get([key],false));
  for(let attempt=1;;attempt++){
   try{return await timeout(storage.get([key],false))}
   catch(error){
    const reason=[error?.message,error?.originalError?.name,error?.originalError?.message].filter(Boolean).join(': ')||String(error);
    if(attempt<3&&reason!=='SDK initialization timed out'){language=status.language||language;display('sdk');await new Promise(resolve=>setTimeout(resolve,attempt*1000));continue}
    status.unsaved=true;status.events.push('storage:unavailable');
    console.error('Real SDK bootstrap: playing without saving:',reason);return [null];
   }
  }
 }
 // GamePix and CrazyGames play from the browser's own storage. Where the browser forbids it, even looking at it throws and
 // the game never opened. Such a visit gets a memory of its own and an open note. Its list of keys stays empty: GamePix's SDK
 // walks through that list and would send this visit to the Player over the copy kept there.
 function guardStorage(){
  try{window.localStorage.getItem('vvr');return}catch{/* forbidden by the browser */}
  const kept=new Map(),memory={getItem:k=>kept.get(String(k))??null,setItem:(k,v)=>void kept.set(String(k),String(v)),removeItem:k=>void kept.delete(String(k)),clear:()=>kept.clear(),key:()=>null,length:0};
  Object.defineProperty(window,'localStorage',{configurable:true,value:memory});
  status.unsaved=true;status.events.push('storage:unavailable');
 }
 async function loadSdk(ms){
  if(player)return; // first script of <head>, already executed
  const provider=document.createElement('script');provider.src=sdkUrl;provider.async=true;
  try{
   await timeout(new Promise((resolve,reject)=>{
    provider.onload=resolve;provider.onerror=()=>reject(Error('Official SDK CDN unavailable'));
    document.head.appendChild(provider);
   }),ms);
  }catch(e){provider.remove();throw e}
 }
 // CrazyGames players: its SDK is optional there. Blocked, silent or switched off, it must not take the game away;
 // the game talks to it only through this face, and a call that fails is dropped.
 async function crazyGamesForPlayers(){
  let sdk,live=false;
  try{
   await loadSdk(8000);sdk=window.CrazyGames?.SDK;
   if(!sdk)throw Error('CrazyGames v3 CDN unavailable');
   await timeout(sdk.init(),8000);
   if(sdk.environment==='disabled')throw Error('CrazyGames SDK is off on this site');
   live=true;status.events.push('init');
  }catch(e){status.events.push('sdk:absent');console.warn('CrazyGames SDK:',e instanceof Error?e.message:e)}
  const call=name=>(...args)=>{if(live)try{Promise.resolve(sdk.game[name]?.(...args)).catch(()=>{})}catch(e){console.warn('CrazyGames SDK:',name,e?.message)}};
  status.crazygames={init:async()=>{},game:{get settings(){try{return live?sdk.game.settings:undefined}catch{return undefined}}}};
  for(const name of ['loadingStart','loadingStop','gameplayStart','gameplayStop','addSettingsChangeListener','removeSettingsChangeListener'])status.crazygames.game[name]=call(name);
  let locale;try{locale=live?sdk.user?.systemInfo?.locale:navigator.language}catch{/* not offered here */}
  status.language=typeof locale==='string'&&/^ru(?:[-_]|$)/i.test(locale.trim())?'ru':'en';
  status.crazygames.game.loadingStart();status.events.push('loadingStart');
 }
 async function boot(){
  if(!['local','cabinet','release','host-preview','player'].includes(mode))throw Error('Unknown portal build mode');
  if(mode==='local'){
   if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw Error('SDK TEST ONLY: not a submission or production build');
  }else if(hostPreview){
   // GamePix may serve the files from its own CDN: either the page or the page around it must be GamePix.
   const own=host=>host==='gamepix.com'||host.endsWith('.gamepix.com'),around=Array.from(location.ancestorOrigins||[]);
   if(target!=='gamepix'||location.protocol!=='https:'||window.top===window||!(own(location.hostname.toLowerCase())||around.some(o=>o.startsWith('https://')&&own(new URL(o).hostname))))throw Error('GAMEPIX HOST-PREVIEW ONLY: GamePix Player required');
   if(['hero','testProfile','carnivalDay','launch'].some(k=>new URLSearchParams(location.search).has(k)))throw Error('Test overrides are forbidden in host preview');
  }else if(upload){
   if(!['crazygames','gamepix'].includes(target))throw Error('Unknown portal');
  }else if(!release){
   const domains={crazygames:'crazygames.com',gamepix:'gamepix.com',playgama:'playgama.com'};
   const domain=domains[target],host=location.hostname.toLowerCase(),params=new URLSearchParams(location.search);
   if(!domain||location.protocol!=='https:'||!(host===domain||host.endsWith('.'+domain))||window.top===window)throw Error('CABINET QA ONLY: verified vendor iframe required');
   if(['hero','testProfile','carnivalDay','useLocalSdk','mock'].some(k=>params.has(k)))throw Error('Test overrides are forbidden in cabinet QA');
   if(params.has('platform_id')&&(target!=='playgama'||!['qa_tool','playgama_sandbox'].includes(params.get('platform_id'))))throw Error('Unverified platform override');
  }
  root.inert=true;
  if(release&&target!=='playgama')throw Error('Unknown portal');
  if(!['crazygames','gamepix','playgama'].includes(target))throw Error('Unknown portal');
  if(target==='gamepix'&&window.GamePixConfig?.lifecycle!=='manual')throw Error('GamePix manual lifecycle config unavailable');
  const crazyPlayers=upload&&target==='crazygames';
  if(crazyPlayers)await crazyGamesForPlayers();else await loadSdk();
  if(target!=='playgama')guardStorage(); // after the SDK: GamePix puts its own synchronized storage here
  if(crazyPlayers){/* ready above */}
  else if(target==='crazygames'){
   const sdk=window.CrazyGames?.SDK;
   if(!sdk)throw Error('CrazyGames v3 CDN unavailable');
   await timeout(sdk.init());
   if(mode==='cabinet'?sdk.environment!=='crazygames':sdk.environment!=='local'&&sdk.environment!=='crazygames')throw Error('CrazyGames SDK environment is '+sdk.environment);
   status.events.push('init');
   // v3 exposes locale in systemInfo. Do not infer it from the browser for this portal.
   let locale;try{locale=sdk.user?.systemInfo?.locale}catch{/* unavailable in local / restricted hosts */}
   status.language=typeof locale==='string'&&/^ru(?:[-_]|$)/i.test(locale.trim())?'ru':'en';
   sdk.game.loadingStart();status.events.push('loadingStart');
  }else if(target==='gamepix'){
   const sdk=window.GamePix;
   if(!sdk?.lifecycle||!sdk?.events)throw Error('GamePix v3 CDN unavailable');
   if(sdk.lifecycle.loading(0)!==0)throw Error('GamePix rejected initial progress');
   status.events.push('loading:0');status.language=sdk.lang?.();
  }else if(target==='playgama'){
   const sdk=window.bridge;
   if(!sdk)throw Error('Playgama Bridge v2 CDN unavailable');
   if(!release&&['hero','testProfile','carnivalDay'].some(k=>new URLSearchParams(location.search).has(k)))throw Error('Alternative test profiles are disabled for Bridge storage');
   // Error reports carry the version only when it is known before the start.
   if(release)try{sdk.gameVersion=script.dataset.version}catch{/* reports stay without a version */}
   await timeout(sdk.initialize());
   if(mode==='cabinet'&&!['qa_tool','playgama_sandbox'].includes(sdk.platform?.id))throw Error('Playgama QA platform not confirmed');
   // Playgama forbids loading anything of the game before Bridge. From here on everything is fetched at once.
   if(release){
    styles=new Promise((resolve,reject)=>{
     const style=document.createElement('link');style.rel='stylesheet';style.href=script.dataset.style;
     style.onload=resolve;style.onerror=()=>reject(Error('Game styles failed'));document.head.appendChild(style);
    });
    styles.catch(()=>{/* reported where it is awaited */});
    const ahead=document.createElement('link');ahead.rel='modulepreload';ahead.href=entry;document.head.appendChild(ahead);
   }
   status.events.push('initialize');sdk.setGameLoadingProgress(0);status.events.push('loading:0');status.language=sdk.platform.language;
   if(!sdk.storage?.get||!sdk.storage?.set)throw Error('Actual Playgama storage unavailable');
   const stored=await readSave(sdk.storage,release?'vvr_progress_v1':mode==='cabinet'?'vvr_cabinet_progress_v1':'vvr_sdk_test_progress_v1');
   if(!Array.isArray(stored)||stored.length!==1||!(stored[0]===null||(typeof stored[0]==='string'&&stored[0].length>0)))throw Error('Bridge storage returned invalid result');
   window.__VVR_PLAYGAMA_STORAGE_INITIAL__=stored[0];status.events.push('storage:read');
  }else throw Error('Unknown portal');
  language=status.language||language;
  // Bridge already shows its own loading screen: a second one over it made the player wait twice.
  if(!release||!document.querySelector('.pg-loader-overlay'))display('game');
  status.initialized=true;
  if(forPlayers)waitForGame(45);
  else moduleDeadline=setTimeout(()=>fail(Error('Game did not become ready')),45000);
  if(release)await styles;
  const mod=document.createElement('script');
  mod.type='module';mod.src=entry;
  mod.onerror=()=>fail(new Error('Game module failed'));
  document.head.appendChild(mod);
 }
 boot().catch(fail);
})();
