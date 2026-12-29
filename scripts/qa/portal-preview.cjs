// Offline iframe acceptance, real game with mock provider. No real external navigation or backend traffic.
const startBattle=require('./start-battle.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.BASE_URL||'http://127.0.0.1:18795/';
const target=process.env.VVR_PORTAL_PREVIEW;
assert.ok(['crazygames','gamepix','playgama'].includes(target),'expected portal preview target');
const origin=new URL(base).origin;
async function scenario(browser,width,height,mobile){
 const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
 const blocked=[],errors=[];
 // Capture and abort any unexpected external request, including popups; no live API calls.
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin){blocked.push(url.origin);return route.abort()}
  if(url.pathname==='/__portal-host')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><style>html,body{margin:0}iframe{border:0;width:100vw;height:100vh}</style><iframe src="/"></iframe></html>'});
  return route.continue();
 });
 await context.addInitScript(()=>{
  if(localStorage.getItem('lootborn-codex-v1')===null)localStorage.setItem('lootborn-codex-v1','untouched-fixture');
  // Even a fabricated Telegram bridge must not switch an offline portal to Telegram.
  window.Telegram={WebApp:{initData:'user=%7B%22id%22%3A42%7D&hash=fixture',ready(){throw Error('wrong platform')},expand(){}}};
 });
 try{
  const page=await context.newPage();
  page.on('pageerror',e=>{errors.push(e.message);console.error(target,width+' browser error:',e.stack??e.message)});
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.error(target,width+' console '+m.type()+':',m.text().slice(0,500))});
  page.on('requestfailed',r=>console.error(target,width+' request failed:',new URL(r.url()).origin+new URL(r.url()).pathname,r.failure()?.errorText));
  page.on('response',r=>{if(r.status()>=400)console.error(target,width+' HTTP '+r.status()+':',new URL(r.url()).pathname)});
  await page.goto(origin+'/__portal-host');
  const frame=await page.locator('iframe').elementHandle().then(el=>el.contentFrame());
  assert.ok(frame);
  // Fail with browser evidence instead of an opaque timeout.
  try{await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive,{},{timeout:45000})}catch(e){
   console.error('Startup diagnostics',await frame.evaluate(()=>({url:location.href,title:document.title,scripts:[...document.scripts].map(s=>s.src),root:document.querySelector('#root')?.childElementCount,central:!!document.querySelector('button.central'),canvas:!!document.querySelector('canvas'),state:window.__VVR_PORTAL_TEST__?.()})).catch(()=>null));throw e;
  }
  const initial=await frame.evaluate(()=>window.__VVR_PORTAL_TEST__());
  assert.equal(initial.id,target);assert.equal(initial.target,target);assert.equal(initial.auth,null);
  assert.deepEqual(initial.payments,[]);assert.equal(initial.ads,null);
  assert.equal(initial.saveKey,'lootborn-portal-preview-v1:'+target);assert.equal(initial.recoveryRequired,false);
  assert.ok(!initial.events.includes('gameplayStart')&&!initial.events.includes('gameStart'));
  if(target==='playgama')assert.deepEqual(initial.events,['initialize','game_ready']);
  assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await startBattle(frame);
  await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__().running,{},{timeout:10000});
  if(target!=='playgama'){
   const event=target==='crazygames'?'gameplayStart':'gameStart';
   await frame.waitForFunction(e=>window.__VVR_PORTAL_TEST__().events.includes(e),event);
  }
  await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__().kills>0,{},{timeout:90000});
  // Checkpoint by pausing, then use the regular reload; do not mutate player state in tests.
  if(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().running))await frame.locator('button.central').click();
  const saved=await frame.evaluate(()=>{
   const state=window.__VVR_PORTAL_TEST__();return {kills:JSON.parse(localStorage.getItem(state.saveKey)).kills,old:localStorage.getItem('lootborn-codex-v1')};
  });
  assert.ok(saved.kills>0);assert.equal(saved.old,'untouched-fixture');
  await page.reload();
  const again=await page.locator('iframe').elementHandle().then(el=>el.contentFrame());
  await again.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive,{},{timeout:45000});
  assert.ok((await again.evaluate(()=>window.__VVR_PORTAL_TEST__())).kills>=saved.kills,'progress survives reload');
  assert.equal(await again.evaluate(()=>localStorage.getItem('lootborn-codex-v1')),'untouched-fixture');
  assert.deepEqual(blocked,[],'no external requests from the isolated portal');assert.deepEqual(errors,[]);
  console.log(target,width+'x'+height,'first fight, save/reload, offline requests, platform capabilities OK');
 }finally{await context.close()}
}
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{await Promise.all([scenario(browser,390,844,true),scenario(browser,1024,768,false)])}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
