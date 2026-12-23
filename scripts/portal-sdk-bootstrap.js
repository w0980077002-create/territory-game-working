/* Classic script, generated only into dedicated SDK test output. No game code is
 * loaded before the selected real SDK is available/initialized. Never use as a release. */
(function(){
 const script=document.currentScript;
 const target=script.dataset.target, entry=script.dataset.entry;
 const root=document.getElementById('root');
 const status={target,initialized:false,events:[],error:null};
 window.__VVR_SDK_BOOT__=status;
 function fail(error){
  status.error=String(error instanceof Error?error.message:error);
  root.textContent='SDK test unavailable: '+status.error;
  root.inert=false;
  console.error('Real SDK bootstrap:',status.error);
 }
 function timeout(promise){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error('SDK initialization timed out')),18000))]).finally(()=>clearTimeout(timer));
 }
 async function boot(){
  if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw Error('SDK TEST ONLY: not a submission or production build');
  root.inert=true;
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
  status.initialized=true;
  const mod=document.createElement('script');
  mod.type='module';mod.src=entry;
  mod.onerror=()=>fail(new Error('Game module failed'));
  document.head.appendChild(mod);
 }
 boot().catch(fail);
})();
