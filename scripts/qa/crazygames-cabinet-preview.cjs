// CrazyGames cabinet package inside a page of that domain. The SDK is a double written after the public v3 guide: it proves our side
// of the contract only (portal-real-*.cjs run the real SDK locally, the real Preview is in the CrazyGames cabinet).
const startBattle=require('./start-battle.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const player=process.env.VVR_PORTAL_MODE==='player';
const dir=path.resolve(player?'.tmp/portal-player/crazygames':'.tmp/portal-cabinet/crazygames'),shots=path.resolve('.tmp/crazygames-cabinet-shots');fs.mkdirSync(shots,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.mp3':'audio/mpeg'};
const game='https://games.crazygames.com/vvr/',host='https://www.crazygames.com/preview',KEY=player?'lootborn-portal-release-v1:crazygames':'lootborn-portal-cabinet-v1:crazygames';
const sdk=`(()=>{const log=window.__cg=[],listeners=new Set(),settings={muteAudio:false,disableChat:false},note=n=>()=>{log.push(n)};
window.__site=mute=>{settings.muteAudio=mute;for(const f of listeners)f({...settings})};
window.CrazyGames={SDK:{environment:'crazygames',init:async()=>{},user:{systemInfo:{locale:'en-US'}},game:{get settings(){return {...settings}},
addSettingsChangeListener:f=>{listeners.add(f)},removeSettingsChangeListener:f=>{listeners.delete(f)},
loadingStart:note('loadingStart'),loadingStop:note('loadingStop'),gameplayStart:note('gameplayStart'),gameplayStop:note('gameplayStop')}}}})();`;
// `without`: the SDK is blocked, never answers, is switched off, or refuses every call. `real`: the vendor's own file, needs its host.
const sdkCases={silent:"window.CrazyGames={SDK:{environment:'crazygames',init:()=>new Promise(()=>{}),game:{}}};",
 disabled:"(()=>{const no=()=>{throw Error('sdkDisabled')};window.CrazyGames={SDK:{environment:'disabled',init:async()=>{},get user(){return no()},game:{get settings(){return no()},loadingStart:no,loadingStop:no,gameplayStart:no,gameplayStop:no}}}})();",
 refusing:"(()=>{const no=()=>{throw Error('refused')};window.CrazyGames={SDK:{environment:'crazygames',init:async()=>{},user:{systemInfo:{locale:'en-US'}},game:{get settings(){return no()},addSettingsChangeListener:no,loadingStart:no,loadingStop:no,gameplayStart:no,gameplayStop:async()=>no()}}}})();"};
async function visit(browser,width,height,forbid,without,real){
 const tag=width+'x'+height+(forbid?'-storage-forbidden':'')+(without?'-sdk-'+without:'')+(real?'-real-sdk':''),phone=width<500,errors=[],outside=[];
 const context=await browser.newContext({viewport:{width,height},locale:'en-US',isMobile:phone,hasTouch:phone});
 await context.route('**/*',route=>{const u=new URL(route.request().url());
  if(u.href===host)return route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style><iframe src="${game}index.html"></iframe>`});
  if(u.href.startsWith(game)){const f=path.join(dir,u.pathname.slice(5)||'index.html');return fs.existsSync(f)?route.fulfill({contentType:types[path.extname(f)]??'application/octet-stream',body:fs.readFileSync(f)}):route.fulfill({status:404,body:''})}
  if(u.href==='https://sdk.crazygames.com/crazygames-sdk-v3.js')return real?route.continue():without==='blocked'?route.abort():route.fulfill({contentType:'text/javascript',body:without?sdkCases[without]:sdk});
  if(u.pathname==='/favicon.ico')return route.fulfill({status:404,body:''});outside.push(u.origin);return route.abort()});
 await context.addInitScript(()=>{window.__audio=[];const C=window.AudioContext;window.AudioContext=class extends C{constructor(...a){super(...a);window.__audio.push(this)}}});
 if(forbid)await context.addInitScript(()=>{for(const k of ['localStorage','sessionStorage'])Object.defineProperty(window,k,{configurable:true,get(){throw new DOMException('Access is denied for this document.','SecurityError')}})});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(host);const frame=await (await page.waitForSelector('iframe')).contentFrame();
 await frame.waitForFunction(()=>{const b=window.__VVR_SDK_BOOT__;if(b?.error)throw Error(b.error);return document.querySelector('#vvr-portal-loading')?.hidden&&!document.querySelector('#root').inert},{},{timeout:60000});
 assert.equal(await frame.evaluate(()=>innerWidth),width,tag+': the game is really this wide');
 const note=frame.locator('#vvr-portal-unsaved');assert.equal(await note.count(),forbid?1:0,tag+': unsaved visit and its note');if(forbid)await note.locator('button').last().click();
 await startBattle(frame);await frame.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'null')?.kills>0,KEY,{timeout:90000});await page.screenshot({path:shots+'/'+tag+'.png'});
 if(without||real){
  const boot=await frame.evaluate(()=>({events:window.__VVR_SDK_BOOT__.events,error:window.__VVR_SDK_BOOT__.error,environment:window.CrazyGames?.SDK?.environment,running:window.__audio.some(c=>c.state==='running')}));
  assert.equal(boot.error,null,tag);assert.equal(boot.running,true,tag+': no sound');if(without)assert.equal(boot.events.includes('sdk:absent'),without!=='refusing',tag);
  assert.ok(!/[а-яё]/i.test(await frame.evaluate(()=>document.body.innerText)),tag+': Russian text in English');assert.deepEqual(errors,[]);
  await context.close();console.log('crazygames',tag,'the game opens and fights',real?JSON.stringify({...boot,outside:[...new Set(outside)]}):'','PASS');return;
 }
 assert.deepEqual((await frame.evaluate(()=>window.__cg)).slice(0,3),['loadingStart','loadingStop','gameplayStart'],tag);
 const running=want=>frame.waitForFunction(want=>window.__audio.length>0&&window.__audio.some(c=>c.state==='running')===want,want,{timeout:8000});
 await running(true);await frame.evaluate(()=>window.__site(true));await running(false);
 // The game's own button must not bring back the sound the player switched off on the site.
 const button=frame.locator('button.sound-chip');await button.click();await button.click();assert.equal(await button.getAttribute('aria-pressed'),'true');
 await page.waitForTimeout(700);assert.ok((await frame.evaluate(()=>window.__audio.map(c=>c.state))).every(s=>s!=='running'),tag+': sound came back');
 await frame.evaluate(()=>window.__site(false));await running(true);
 const seen=await frame.evaluate(()=>({text:document.body.innerText,over:document.documentElement.scrollWidth>innerWidth+1||document.documentElement.scrollHeight>innerHeight+1,links:[...document.querySelectorAll('a[href]')].filter(a=>/^https?:/.test(a.href)).length}));
 assert.ok(!/[а-яё]/i.test(seen.text),tag+': Russian text in English');assert.ok(!/Telegram|USDT|\bTON\b/i.test(seen.text),tag+': another platform is named');assert.equal(seen.over,false,tag+': page scrolls');assert.equal(seen.links,0,tag+': external link');
 if(player){assert.ok(!/\bQA\b|TEST ONLY/.test(seen.text+await frame.title()),tag+': QA label');assert.equal(await frame.evaluate(()=>typeof window.__VVR_PORTAL_TEST__),'undefined')}
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);await context.close();console.log('crazygames',tag,'start, first battle, site mute, no scroll PASS');
}
(async()=>{const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{const done=await Promise.allSettled([visit(browser,800,450),visit(browser,390,844),visit(browser,390,844,true)]);done.push(...await Promise.allSettled([visit(browser,1280,720),visit(browser,844,390)]));
  if(player)done.push(...await Promise.allSettled(['blocked','silent','disabled','refusing'].map(without=>visit(browser,390,844,false,without))));
  if(player&&process.env.CRAZYGAMES_REAL_SDK)done.push(...await Promise.allSettled([visit(browser,1280,720,false,undefined,true)]));
  for(const r of done)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}}
 finally{await browser.close()}})();
