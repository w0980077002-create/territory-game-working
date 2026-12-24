// Record original gameplay from isolated REAL-SDK QA builds, no gameplay mutations.
// Only loopback and the selected official SDK CDN may be contacted.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const target=process.env.VVR_PORTAL_PREVIEW;
const format=process.env.VVR_CAPTURE_FORMAT;
assert.equal(target,'crazygames');assert.ok(['landscape','portrait'].includes(format));
const size=format==='landscape'?{width:1920,height:1080}:{width:1080,height:1620};
const urls={crazygames:'https://sdk.crazygames.com/crazygames-sdk-v3.js',gamepix:'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',playgama:'https://bridge.playgama.com/v2/stable/playgama-bridge.js'};
assert.ok(urls[target],'Unknown portal');
const base='http://127.0.0.1:18796/',origin=new URL(base).origin,sdkOrigin=new URL(urls[target]).origin;
const output=path.resolve('.tmp/gameplay-record',format),raw=path.join(output,'raw');
fs.mkdirSync(raw,{recursive:true});
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 let recorded,report;
 try{
  const ctx=await browser.newContext({viewport:size,deviceScaleFactor:1,isMobile:format==='portrait',hasTouch:format==='portrait',locale:'en-US',recordVideo:{dir:raw,size}});
  const blocked=[],errors=[],sdkResponses=[],assetErrors=[];
  await ctx.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===origin||u.origin===sdkOrigin)return route.continue();
   blocked.push(u.origin);return route.abort();
  });
  const start=Date.now(),page=await ctx.newPage();
  recorded=page.video();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{
   if(r.url()===urls[target])sdkResponses.push(r.status());
   if(new URL(r.url()).origin===origin&&r.status()>=400)assetErrors.push(new URL(r.url()).pathname+':'+r.status());
  });
  try{
   const ready=async()=>{
    await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive||window.__VVR_SDK_BOOT__?.error,null,{timeout:45000});
    const result=await page.evaluate(()=>({game:window.__VVR_PORTAL_TEST__?.(),boot:window.__VVR_SDK_BOOT__}));
    assert.equal(result.boot.error,null);assert.equal(result.game?.realSdk,true);assert.equal(result.game.target,target);
    assert.equal(result.game.auth,null);assert.deepEqual(result.game.payments,[]);assert.equal(result.game.ads,null);
    return result.game;
   };
   await page.goto(base+'?useLocalSdk=true',{timeout:60000});
   await ready();
   assert.ok(sdkResponses.some(s=>s>=200&&s<300),'Official CDN request must succeed');
   // Choose English by the existing visible game control, never by seeding a save.
   await page.locator('button.side-menu').click();
   const menu=page.locator('[data-panel="menu"]');
   await menu.waitFor();
   const lang=menu.locator('.menu-settings button').nth(2);
   const original=(await lang.innerText()).trim();
   if(original.includes('Русский')){
    await Promise.all([page.waitForEvent('load',{timeout:30000}),lang.click()]);
    await ready();
    await page.locator('button.side-menu').click();
    await menu.waitFor();
   }
   assert.match((await menu.locator('.menu-settings button').nth(2).innerText()).trim(),/English/i);
   await menu.locator('button.close').click();
   await menu.waitFor({state:'hidden'});
   await page.locator('button.central').waitFor();
   // Stabilize the viewport and real assets before starting the unbroken footage.
   await page.waitForTimeout(1000);
   const before=await page.evaluate(()=>window.__VVR_PORTAL_TEST__());
   assert.equal(before.kills,0,'Must be a fresh guest, not a staged save');
   const layout=await page.evaluate(()=>({width:document.querySelector('.game').offsetWidth,height:document.querySelector('.game').offsetHeight,language:window.__VVR_SDK_BOOT__?.language,gear:document.querySelectorAll('.equipment .gear').length}));
   assert.deepEqual([layout.width,layout.height],format==='landscape'?[1728,960]:[864,1536]);assert.equal(layout.gear,13);assert.equal(layout.language,'en');
   const clipStart=Date.now();
   await page.screenshot({path:path.join(output,'before-first-battle.png')});
   await page.waitForTimeout(1500);
   await page.locator('button.central').click();
   await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__().running,null,{timeout:15000});
   if(target!=='playgama')await page.waitForFunction(event=>window.__VVR_PORTAL_TEST__().events.includes(event),target==='gamepix'?'gameStart':'gameplayStart',{timeout:15000});
   await page.waitForFunction(()=>window.__VVR_PORTAL_TEST__().kills>0,null,{timeout:90000});
   const firstKillSeconds=(Date.now()-clipStart)/1000;
   await page.screenshot({path:path.join(output,'after-first-kill.png')});
   await page.waitForTimeout(Math.max(5000,25000-(Date.now()-clipStart)));
   const after=await page.evaluate(()=>window.__VVR_PORTAL_TEST__());
   assert.ok(after.kills>0&&!after.error);
   assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);assert.deepEqual(assetErrors,[]);
   report={target,kind:'actual continuous gameplay from a fresh test guest; silent browser capture; not a portal-hosted game',language:'en',format,frame:size,layout,firstKillSeconds,officialSdkHttp:sdkResponses,firstKill:true,kills:after.kills,events:after.events,unexpectedNetwork:blocked,pageErrors:errors,assetErrors,trimStartSeconds:Math.max(0,(clipStart-start)/1000-1),durationSeconds:(Date.now()-clipStart)/1000};
   console.log('GAMEPLAY_EVIDENCE '+JSON.stringify(report));
  }finally{await ctx.close()}
  await recorded.saveAs(path.join(output,'raw.webm'));
  fs.writeFileSync(path.join(output,'evidence.json'),JSON.stringify(report,null,2)+'\n');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
