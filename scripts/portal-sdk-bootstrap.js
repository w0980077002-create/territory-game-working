/* Classic script, generated only into dedicated SDK test output. No game code is
 * loaded before the selected real SDK is available/initialized. Cabinet QA only, not a release. */
(function(){
 const script=document.currentScript;
 const target=script.dataset.target, entry=script.dataset.entry, sdkUrl=script.dataset.sdk;
 const mode=script.dataset.mode||'local',release=mode==='release',hostPreview=mode==='host-preview',player=release||hostPreview;
 const root=document.getElementById('root');
 const overlay=document.getElementById('vvr-portal-loading'),message=document.getElementById('vvr-portal-loading-message');
 const status={target,initialized:false,events:[],error:null};
 let moduleDeadline,finished=false,language=target==='crazygames'||player?'en':navigator.language;
 function display(phase){
  const ru=/^ru(?:[-_]|$)/i.test(language||''),late=phase==='late';
  const labels=ru?{sdk:'Подключение игровых сервисов…',game:'Загрузка игры…',late:'Игра загружается дольше обычного…',failed:finished?'Игра остановлена для защиты прогресса. Последние изменения могли не сохраниться.':'Не удалось запустить игру. Попробуйте обновить страницу.'}:{sdk:'Loading game services…',game:'Loading game…',late:'Loading takes longer than usual…',failed:finished?'Game stopped to protect progress. Recent changes may not be saved.':'Unable to start the game. Try reloading the page.'};
  overlay.hidden=false;overlay.dataset.phase=phase;message.setAttribute('role',phase==='failed'?'alert':'status');message.textContent=labels[phase];
  if(player&&(phase==='failed'||late))retryButton(ru);
 }
 // Players need a way back in: the last confirmed copy is kept by Bridge.
 function retryButton(ru){
  if(document.getElementById('vvr-portal-retry'))return;
  const button=document.createElement('button');button.id='vvr-portal-retry';button.type='button';
  button.textContent=ru?'Обновить':'Reload';button.addEventListener('click',()=>location.reload());
  message.after(button);
 }
 window.__VVR_PORTAL_LOADING__={
  finish(){clearTimeout(moduleDeadline);if(status.error)return;finished=true;overlay.hidden=true;root.setAttribute('aria-busy','false');},
  fail(){clearTimeout(moduleDeadline);root.inert=true;root.setAttribute('aria-busy','false');display('failed');}
 };
 if(!release)display('sdk'); // Playgama: no game screen before Bridge is initialized
 window.__VVR_SDK_BOOT__=status;
 function fail(error){
  status.error=String(error instanceof Error?error.message:error);
  window.__VVR_PORTAL_LOADING__.fail();
  console.error('Real SDK bootstrap:',status.error);
 }
 function timeout(promise){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error('SDK initialization timed out')),release?40000:18000))]).finally(()=>clearTimeout(timer));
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
 async function loadSdk(){
  if(player)return; // first script of <head>, already executed
  const provider=document.createElement('script');provider.src=sdkUrl;provider.async=true;
  try{
   await timeout(new Promise((resolve,reject)=>{
    provider.onload=resolve;provider.onerror=()=>reject(Error('Official SDK CDN unavailable'));
    document.head.appendChild(provider);
   }));
  }catch(e){provider.remove();throw e}
 }
 async function boot(){
  if(!['local','cabinet','release','host-preview'].includes(mode))throw Error('Unknown portal build mode');
  if(mode==='local'){
   if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw Error('SDK TEST ONLY: not a submission or production build');
  }else if(hostPreview){
   // GamePix may serve the files from its own CDN: either the page or the page around it must be GamePix.
   const own=host=>host==='gamepix.com'||host.endsWith('.gamepix.com'),around=Array.from(location.ancestorOrigins||[]);
   if(target!=='gamepix'||location.protocol!=='https:'||window.top===window||!(own(location.hostname.toLowerCase())||around.some(o=>o.startsWith('https://')&&own(new URL(o).hostname))))throw Error('GAMEPIX HOST-PREVIEW ONLY: GamePix Player required');
   if(['hero','testProfile','carnivalDay','launch'].some(k=>new URLSearchParams(location.search).has(k)))throw Error('Test overrides are forbidden in host preview');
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
  await loadSdk();
  if(target==='crazygames'){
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
   await timeout(sdk.initialize());
   if(mode==='cabinet'&&!['qa_tool','playgama_sandbox'].includes(sdk.platform?.id))throw Error('Playgama QA platform not confirmed');
   status.events.push('initialize');sdk.setGameLoadingProgress(0);status.events.push('loading:0');status.language=sdk.platform.language;
   if(!sdk.storage?.get||!sdk.storage?.set)throw Error('Actual Playgama storage unavailable');
   const stored=await timeout(sdk.storage.get([release?'vvr_progress_v1':mode==='cabinet'?'vvr_cabinet_progress_v1':'vvr_sdk_test_progress_v1'],false));
   if(!Array.isArray(stored)||stored.length!==1||!(stored[0]===null||(typeof stored[0]==='string'&&stored[0].length>0)))throw Error('Bridge storage returned invalid result');
   window.__VVR_PLAYGAMA_STORAGE_INITIAL__=stored[0];status.events.push('storage:read');
  }else throw Error('Unknown portal');
  language=status.language||language;
  display('game');
  status.initialized=true;
  if(player)waitForGame(45);
  else moduleDeadline=setTimeout(()=>fail(Error('Game did not become ready')),45000);
  if(release)await new Promise((resolve,reject)=>{
   const style=document.createElement('link');style.rel='stylesheet';style.href=script.dataset.style;
   style.onload=resolve;style.onerror=()=>reject(Error('Game styles failed'));document.head.appendChild(style);
  });
  const mod=document.createElement('script');
  mod.type='module';mod.src=entry;
  mod.onerror=()=>fail(new Error('Game module failed'));
  document.head.appendChild(mod);
 }
 boot().catch(fail);
})();
