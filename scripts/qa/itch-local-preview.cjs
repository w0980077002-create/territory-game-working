// No actual itch.io submission. Separate loopback origins simulate an embedded web guest.
// All internet requests are aborted before transmission; no real player data.
const startBattle=require('./start-battle.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const http=require('node:http');
const base='http://127.0.0.1:18802/',origin=new URL(base).origin,host='http://127.0.0.1:18803';
// Serve the enclosing document from a real loopback address, not a route-fulfilled
// synthetic document (Chromium's Local Network Access checks reject that iframe).
const hostHtml='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>body{margin:0}iframe{width:100vw;height:100vh;border:0;display:block}</style><iframe sandbox="allow-scripts allow-same-origin" src="'+base+'?hero=malicious-fixture"></iframe>';
const hostServer=http.createServer((req,res)=>{
 if(req.method!=='GET'||req.url!=='/preview'){res.writeHead(404);res.end();return}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(hostHtml);
});
function listenHost(){return new Promise((resolve,reject)=>{hostServer.once('error',reject);hostServer.listen(18803,'127.0.0.1',resolve)})}
async function scenario(browser,width,height,locale){
 const context=await browser.newContext({viewport:{width,height},locale,isMobile:width<500,hasTouch:width<500});
 const external=[],errors=[],failed=[],consoleErrors=[],requestFailures=[];
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin===host&&u.pathname==='/preview')return route.continue();
  if(u.origin===origin)return route.continue();
  if(u.protocol==='data:'||u.protocol==='blob:')return route.continue();
  external.push(u.origin);return route.abort();
 });
 await context.addInitScript(o=>{
  if(location.origin!==o)return;
  if(!sessionStorage.getItem('itch-qa-seeded')){
   localStorage.setItem('lootborn-codex-v1','unmodified-fixture');
   localStorage.setItem('lootborn-codex-v1:telegram:42','unmodified-account-fixture');
   sessionStorage.setItem('itch-qa-seeded','1');
  }
  window.Telegram={WebApp:{initData:'user=%7B%22id%22%3A42%7D&hash=synthetic-fixture',ready(){throw Error('Telegram bridge invoked')},expand(){throw Error('Telegram bridge invoked')}}};
  window.Capacitor={getPlatform:()=> 'android'};
 },origin);
 try{
  const page=await context.newPage();
  page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.stack??e.message)});
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'){consoleErrors.push(m.text().slice(0,500));console.error('BROWSER '+m.type(),m.text().slice(0,500))}});
  page.on('requestfailed',r=>{const u=new URL(r.url());requestFailures.push(u.origin+u.pathname+': '+r.failure()?.errorText);console.error('REQUEST FAILED',requestFailures.at(-1))});
  page.on('response',r=>{if(r.status()>=400)failed.push(new URL(r.url()).pathname+':'+r.status())});
  await page.goto(host+'/preview');
  const frame=await page.locator('iframe').elementHandle().then(el=>el.contentFrame());
  try{await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive,{},{timeout:45000,polling:100})}catch(error){
   console.error('ITCH STARTUP DIAGNOSTICS',JSON.stringify({width,height,locale,external,errors,failed,consoleErrors,requestFailures,frame:await frame.evaluate(()=>({href:location.href,title:document.title,hidden:document.hidden,readyState:document.readyState,scripts:[...document.scripts].map(s=>({src:s.src,type:s.type})),rootChildren:document.querySelector('#root')?.childElementCount,canvas:!!document.querySelector('canvas'),central:!!document.querySelector('button.central'),loading:document.querySelector('#vvr-portal-loading-message')?.textContent,qa:window.__VVR_PORTAL_TEST__?.()})).catch(e=>({evaluationError:e.message}))}));throw error;
  }
  const start=await frame.evaluate(()=>window.__VVR_PORTAL_TEST__());
  assert.equal(start.target,'itchio');assert.equal(start.id,'web');assert.equal(start.realSdk,false);
  assert.equal(start.auth,null);assert.deepEqual(start.payments,[]);assert.equal(start.ads,null);
  assert.equal(start.saveKey,'lootborn-itch-local-qa-v1:itchio');assert.equal(start.recoveryRequired,false);
  assert.deepEqual(start.events,[]);assert.equal(await frame.evaluate(()=>typeof window.__lootborn),'undefined');
  assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await startBattle(frame);
  await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__().running);
  await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__().kills>0,{},{timeout:90000});
  if(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().running))await frame.locator('button.central').click();
  const before=await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().kills);
  // A manual pause survives a controlled visibility round trip.
  await frame.evaluate(()=>{
   let hidden=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
   for(const value of [true,false]){hidden=value;document.dispatchEvent(new Event('visibilitychange'))}
   delete document.hidden;
  });
  assert.equal(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().running),false);
  await frame.waitForFunction(key=>!!localStorage.getItem(key),start.saveKey);
  assert.equal(await frame.evaluate(()=>localStorage.getItem('lootborn-codex-v1')),'unmodified-fixture');
  assert.equal(await frame.evaluate(()=>localStorage.getItem('lootborn-codex-v1:telegram:42')),'unmodified-account-fixture');
  await frame.goto(frame.url());await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive,{},{timeout:45000});
  assert.ok(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().kills)>=before);
  assert.equal(await frame.evaluate(()=>localStorage.getItem('lootborn-codex-v1')),'unmodified-fixture');
  assert.equal(await frame.evaluate(()=>localStorage.getItem('lootborn-codex-v1:telegram:42')),'unmodified-account-fixture');
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);assert.deepEqual(requestFailures,[]);
  console.log('Local itch guest: first battle, manual pause, reload, isolated save, no external requests PASS',width,height,locale);
 }finally{await context.close()}
}
// The browser may forbid storage inside itch.io's frame: the game still opens, says so, and plays from memory.
async function forbidden(browser,width,height,locale,words){
 const context=await browser.newContext({viewport:{width,height},locale,isMobile:true,hasTouch:true}),errors=[];
 await context.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===host||u.origin===origin||u.protocol==='data:'||u.protocol==='blob:'?route.continue():route.abort()});
 await context.addInitScript(o=>{if(location.origin!==o)return;for(const name of ['localStorage','sessionStorage'])Object.defineProperty(window,name,{configurable:true,get(){throw new DOMException('Access is denied for this document.','SecurityError')}})},origin);
 try{
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(host+'/preview');
  const frame=await page.locator('iframe').elementHandle().then(el=>el.contentFrame());
  await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive,{},{timeout:45000,polling:100});
  const note=frame.locator('#vvr-portal-unsaved');await note.waitFor();assert.match(await note.innerText(),words);
  const box=await note.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width&&box.y>=0,'Note outside the screen');
  assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/itch-forbidden-'+width+'.png'});
  await note.locator('button').last().click();assert.equal(await note.count(),0);
  await startBattle(frame);
  await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__().kills>0,{},{timeout:90000});
  assert.equal(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().recoveryRequired),false);assert.deepEqual(errors,[]);
  console.log('Local itch guest: storage forbidden, visit in memory, said openly PASS',width,height,locale);
 }finally{await context.close()}
}
(async()=>{await listenHost();let browser;try{browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 await scenario(browser,390,844,'en-US');
 await scenario(browser,800,450,'ru-RU');
 await Promise.all([forbidden(browser,320,568,'ru-RU',/не сохранится/),forbidden(browser,390,844,'en-US',/will not be saved/)]);
}finally{await browser?.close();await new Promise(resolve=>hostServer.close(resolve))}})().catch(err=>{console.error(err);process.exitCode=1});
