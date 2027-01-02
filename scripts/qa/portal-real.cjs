// Fetch the official SDK over HTTPS. No fake globals.
const startBattle=require('./start-battle.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {budget}=require('./portal-real-budget.cjs');
const target=process.env.VVR_PORTAL_PREVIEW;
const urls={crazygames:'https://sdk.crazygames.com/crazygames-sdk-v3.js',gamepix:'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',playgama:'https://bridge.playgama.com/v2/stable/playgama-bridge.js'};
const base='http://127.0.0.1:18796/',origin=new URL(base).origin,sdkUrl=urls[target],sdkOrigin=new URL(sdkUrl).origin;
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{
  const denied=await browser.newContext();
  await denied.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const down=await denied.newPage();await down.goto(base);
  await down.waitForFunction(()=>window.__VVR_SDK_BOOT__?.error,{},{timeout:30000});
  assert.equal(await down.locator('canvas').count(),0);
  assert.equal(await down.evaluate(()=>window.__VVR_PORTAL_TEST__),undefined);
  assert.equal(await down.locator('#vvr-portal-loading[data-phase="failed"]').isVisible(),true);
  assert.equal(await down.locator('#vvr-portal-loading-message').getAttribute('role'),'alert');
  console.log(target,'missing SDK fails closed');await denied.close();
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const blocked=[],errors=[],responses=[];
  let allowSdk;const sdkBarrier=new Promise(resolve=>allowSdk=resolve);
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.href===sdkUrl)await sdkBarrier;
   if(url.origin===origin||url.origin===sdkOrigin)return route.continue();
   blocked.push(url.origin);return route.abort();
  });
  const page=await context.newPage();
  const measure=budget(page,base,target,sdkUrl);
  page.on('response',r=>{if(r.url()===sdkUrl)responses.push(r.status())});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  page.on('console',m=>{if(['error','warning'].includes(m.type()))console.error(m.type(),m.text().slice(0,500))});
  page.on('requestfailed',r=>console.error('request failed:',new URL(r.url()).origin+new URL(r.url()).pathname,r.failure()?.errorText));
  try{
   // Hold the real network request (no mocked response) to prove the on-screen loader
   // exists while the official SDK has not arrived; release before testing actual gameplay.
   try{
    await page.goto(base+'?useLocalSdk=true',{waitUntil:'domcontentloaded',timeout:60000});
    await page.locator('#vvr-portal-loading[data-phase="sdk"]').waitFor({state:'visible',timeout:10000});
    assert.equal(await page.locator('canvas').count(),0);
    assert.equal(await page.locator('#root').getAttribute('inert'),'');
    console.log(target,'visible initial loading screen before official CDN response');
   }finally{allowSdk()}

   await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive||window.__VVR_SDK_BOOT__?.error,{},{timeout:45000});
   const state=await page.evaluate(()=>({boot:window.__VVR_SDK_BOOT__,game:window.__VVR_PORTAL_TEST__?.()}));
   assert.ok(responses.some(s=>s>=200&&s<300),'Real official CDN script HTTP success required');
   assert.equal(state.boot.error,null);assert.equal(state.game.realSdk,true);assert.equal(state.game.target,target);
   assert.equal(await page.locator('#vvr-portal-loading').isHidden(),true);
   assert.equal(await page.locator('#root').getAttribute('aria-busy'),'false');
   assert.equal(state.game.auth,null);assert.deepEqual(state.game.payments,[]);assert.equal(state.game.ads,null);
   assert.equal(state.game.saveKey,'lootborn-portal-sdk-test-v1:'+target);
   assert.ok(!state.game.events.includes('gameplayStart')&&!state.game.events.includes('gameStart'));
   if(target==='playgama')assert.deepEqual(state.game.events,['initialize','loading:0','storage:read','loading:100','game_ready']);
   // Keep portal UI free of Telegram referrals and payments; the regular in-game shop remains.
   assert.equal(await page.locator('button.side').filter({hasText:/Приглашение|Invite/i}).count(),0);
   await page.locator('button.side-menu').click();const menuPanel=page.locator('[data-panel="menu"]');
   await menuPanel.waitFor();assert.equal(await menuPanel.locator('.menu-heroes').count(),0);
   await menuPanel.locator('button.close').click();await menuPanel.waitFor({state:'hidden'});
   await page.locator('.bottom button').nth(4).click();
   const shop=page.locator('[data-panel="shop"]');await shop.waitFor();
   assert.ok(await shop.locator('.shop-tabs button').count()>0);
   assert.equal(await shop.locator('.shop-tabs button').filter({hasText:/Донат|Donate|Stars/i}).count(),0);
   assert.equal(await shop.getByText(/Telegram Stars/i).count(),0);
   assert.equal(await shop.locator('a[href*="t.me"]').count(),0);
   await shop.locator('button.close').click();await shop.waitFor({state:'hidden'});
   console.log(target,'portal-only menu and shop smoke OK');
   await startBattle(page);
   await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__().running,{},{timeout:10000});
   if(target!=='playgama')await page.waitForFunction(event=>window.__VVR_PORTAL_TEST__().events.includes(event),target==='gamepix'?'gameStart':'gameplayStart');
   measure('mobile 390x844 first gameplay (includes menu/shop smoke)');
   await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__().kills>0,{},{timeout:90000});
   if(target==='playgama'){
    const key='vvr_sdk_test_progress_v1',gameKey='lootborn-portal-sdk-test-v1:playgama';
    if(await page.evaluate(()=>window.__VVR_PORTAL_TEST__().running))await page.locator('button.central').click();
    await page.waitForFunction(()=>{const s=window.__VVR_PORTAL_TEST__();return s.storage?.phase==='saved'&&!s.storage.pending&&s.storage.confirmedKills>=s.kills&&s.kills>0},{},{timeout:30000});
    const stored=await page.evaluate(async({key,gameKey})=>({wire:(await window.bridge.storage.get([key],false))[0],direct:localStorage.getItem(gameKey)}),{key,gameKey});
    assert.equal(stored.direct,null,'game save must not be written directly to browser localStorage');
    const snapshot=JSON.parse(stored.wire),saved=JSON.parse(snapshot.player);
    assert.ok(saved.kills>0);
    await page.reload();
    await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive||window.__VVR_SDK_BOOT__?.error,{},{timeout:45000});
    const restored=await page.evaluate(()=>window.__VVR_PORTAL_TEST__());
    assert.equal(restored.kills,saved.kills);assert.equal(restored.storage.confirmedKills,saved.kills);assert.equal(restored.storage.loaded,true);
    // Real user setting is committed to Bridge before reload.
    await page.locator('button.side-menu').click();
    await Promise.all([page.waitForEvent('load',{timeout:30000}),page.locator('[data-panel="menu"] .menu-settings button').nth(2).click()]);
    await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive||window.__VVR_SDK_BOOT__?.error,{},{timeout:45000});
    const after=await page.evaluate(async key=>({state:window.__VVR_PORTAL_TEST__(),wire:(await window.bridge.storage.get([key],false))[0]}),key);
    const setting=JSON.parse(after.wire);assert.ok(['ru','en'].includes(setting.language));
    assert.equal(after.state.kills,saved.kills);assert.equal(JSON.parse(setting.player).kills,saved.kills);
    console.log('playgama real Bridge progress + language confirmed and restored after reload');
    // Simulate another writer visible to the same REAL SDK (fresh isolated browser context only).
    const other=JSON.stringify({...setting,language:setting.language==='ru'?'en':'ru'});
    await page.evaluate(async({key,other})=>window.bridge.storage.set([key],[other]),{key,other});
    await startBattle(page);
    await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().storage?.phase==='conflict'||window.__VVR_SDK_BOOT__?.error,{},{timeout:30000});
    const conflict=await page.evaluate(async key=>({state:window.__VVR_PORTAL_TEST__(),wire:(await window.bridge.storage.get([key],false))[0]}),key);
    assert.equal(conflict.state.storage.phase,'conflict');assert.equal(conflict.state.interactive,false);assert.equal(conflict.wire,other);
    console.log('playgama SDK-visible external change preserved, further gameplay blocked');
    // Invalid stored player must never start a fresh mutable save.
    const damaged=JSON.stringify({version:1,player:'{}',language:null});
    await page.evaluate(async({key,damaged})=>window.bridge.storage.set([key],[damaged]),{key,damaged});
    await page.reload();
    await page.waitForFunction(()=>window.__VVR_SDK_BOOT__?.error,{},{timeout:30000});
    assert.equal(await page.locator('canvas').count(),0);
    assert.equal(await page.locator('#vvr-portal-loading[data-phase="failed"]').isVisible(),true);
    assert.equal(await page.evaluate(async key=>(await window.bridge.storage.get([key],false))[0],key),damaged);
    console.log('playgama corrupt checkpoint retained, game boot blocked');
   }
   assert.deepEqual(errors,[],'unhandled game/SDK exceptions');
   assert.deepEqual(blocked,[],'unexpected external requests must be reviewed before packaging');
   console.log(target,'real SDK HTTP, lifecycle and first battle completed locally; not portal QA or moderation');
  }catch(e){
   console.error('SDK diagnostic',await page.evaluate(()=>({boot:window.__VVR_SDK_BOOT__,game:window.__VVR_PORTAL_TEST__?.(),title:document.title,scripts:[...document.scripts].map(s=>s.src)})).catch(()=>null),{responses,blocked,errors});throw e;
  }finally{await context.close()}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
