/* Classic script, generated only into dedicated SDK test output. No game code is
 * loaded before the selected real SDK is available/initialized. Never use as a release. */
(function(){
 const script=document.currentScript;
 const target=script.dataset.target, entry=script.dataset.entry, sdkUrl=script.dataset.sdk;
 const root=document.getElementById('root');
 const overlay=document.getElementById('vvr-portal-loading'),message=document.getElementById('vvr-portal-loading-message');
 const status={target,initialized:false,events:[],error:null};
 let moduleDeadline,finished=false,language=navigator.language;
 function display(phase){
  const ru=/^ru(?:[-_]|$)/i.test(language||'');
  const labels=ru?{sdk:'Подключение игровых сервисов…',game:'Загрузка игры…',failed:finished?'Игра остановлена для защиты прогресса. Последние изменения могли не сохраниться.':'Не удалось запустить игру. Попробуйте обновить страницу.'}:{sdk:'Loading game services…',game:'Loading game…',failed:finished?'Game stopped to protect progress. Recent changes may not be saved.':'Unable to start the game. Try reloading the page.'};
  overlay.hidden=false;overlay.dataset.phase=phase;message.setAttribute('role',phase==='failed'?'alert':'status');message.textContent=labels[phase];
 }
 window.__VVR_PORTAL_LOADING__={
  finish(){clearTimeout(moduleDeadline);if(status.error)return;finished=true;overlay.hidden=true;root.setAttribute('aria-busy','false');},
  fail(){clearTimeout(moduleDeadline);root.inert=true;root.setAttribute('aria-busy','false');display('failed');}
 };
 display('sdk');
 window.__VVR_SDK_BOOT__=status;
 function fail(error){
  status.error=String(error instanceof Error?error.message:error);
  window.__VVR_PORTAL_LOADING__.fail();
  console.error('Real SDK bootstrap:',status.error);
 }
 function timeout(promise){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error('SDK initialization timed out')),18000))]).finally(()=>clearTimeout(timer));
 }
 async function loadSdk(){
  const provider=document.createElement('script');provider.src=sdkUrl;provider.async=true;
  try{
   await timeout(new Promise((resolve,reject)=>{
    provider.onload=resolve;provider.onerror=()=>reject(Error('Official SDK CDN unavailable'));
    document.head.appendChild(provider);
   }));
  }catch(e){provider.remove();throw e}
 }
 async function boot(){
  if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw Error('SDK TEST ONLY: not a submission or production build');
  root.inert=true;
  if(!['crazygames','gamepix','playgama'].includes(target))throw Error('Unknown portal');
  if(target==='gamepix'&&window.GamePixConfig?.lifecycle!=='manual')throw Error('GamePix manual lifecycle config unavailable');
  await loadSdk();
  if(target==='crazygames'){
   const sdk=window.CrazyGames?.SDK;
   if(!sdk)throw Error('CrazyGames v3 CDN unavailable');
   await timeout(sdk.init());
   if(sdk.environment!=='local'&&sdk.environment!=='crazygames')throw Error('CrazyGames SDK environment is '+sdk.environment);
   status.events.push('init');status.language=navigator.language;sdk.game.loadingStart();status.events.push('loadingStart');
  }else if(target==='gamepix'){
   const sdk=window.GamePix;
   if(!sdk?.lifecycle||!sdk?.events)throw Error('GamePix v3 CDN unavailable');
   if(sdk.lifecycle.loading(0)!==0)throw Error('GamePix rejected initial progress');
   status.events.push('loading:0');status.language=sdk.lang?.();
  }else if(target==='playgama'){
   const sdk=window.bridge;
   if(!sdk)throw Error('Playgama Bridge v2 CDN unavailable');
   if(['hero','testProfile','carnivalDay'].some(k=>new URLSearchParams(location.search).has(k)))throw Error('Alternative test profiles are disabled for Bridge storage');
   await timeout(sdk.initialize());
   status.events.push('initialize');sdk.setGameLoadingProgress(0);status.events.push('loading:0');status.language=sdk.platform.language;
   if(!sdk.storage?.get||!sdk.storage?.set)throw Error('Actual Playgama storage unavailable');
   const stored=await timeout(sdk.storage.get(['vvr_sdk_test_progress_v1'],false));
   if(!Array.isArray(stored)||stored.length!==1||!(stored[0]===null||(typeof stored[0]==='string'&&stored[0].length>0)))throw Error('Bridge storage returned invalid result');
   window.__VVR_PLAYGAMA_STORAGE_INITIAL__=stored[0];status.events.push('storage:read');
  }else throw Error('Unknown portal');
  language=status.language||language;
  display('game');
  status.initialized=true;
  moduleDeadline=setTimeout(()=>fail(Error('Game did not become ready')),45000);
  const mod=document.createElement('script');
  mod.type='module';mod.src=entry;
  mod.onerror=()=>fail(new Error('Game module failed'));
  document.head.appendChild(mod);
 }
 boot().catch(fail);
})();
