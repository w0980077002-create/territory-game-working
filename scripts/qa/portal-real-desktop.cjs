// Real official SDK, same-origin LOCAL iframe; does not impersonate or contact portal hosts.
const startBattle=require('./start-battle.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {budget}=require('./portal-real-budget.cjs');
const target=process.env.VVR_PORTAL_PREVIEW;
const urls={crazygames:'https://sdk.crazygames.com/crazygames-sdk-v3.js',gamepix:'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',playgama:'https://bridge.playgama.com/v2/stable/playgama-bridge.js'};
assert.ok(urls[target]);
const origin='http://127.0.0.1:18797',base=origin+'/'+target+'/',sdkUrl=urls[target],sdkOrigin=new URL(sdkUrl).origin;
const host='<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:8px}iframe{display:block;border:0;width:640px;height:480px}</style><button id="outside">Host control outside game</button><iframe src="/'+target+'/?useLocalSdk=true"></iframe>';
async function layout(frame,width,height){
 // The window's dimensions update before observeTelegramViewport's RAF and React's commit.
 // Wait for the actual fitted game, not just innerWidth/innerHeight, with a bounded deadline.
 await frame.waitForFunction(({width,height})=>{
  if(innerWidth!==width||innerHeight!==height)return false;
  const shell=document.querySelector('.viewport'),game=document.querySelector('.game'),button=document.querySelector('button.central');
  if(!shell||!game||!button)return false;
  const style=getComputedStyle(shell),n=value=>parseFloat(value)||0;
  const w=shell.clientWidth-n(style.paddingLeft)-n(style.paddingRight);
  const h=shell.clientHeight-n(style.paddingTop)-n(style.paddingBottom);
  const landscape=window.__VVR_SDK_BOOT__?.target==='crazygames'&&matchMedia('(min-aspect-ratio: 4/3)').matches;
  const logicalW=landscape?1728:864,logicalH=landscape?960:1536;
  const scale=Math.min(w/logicalW,h/logicalH),g=game.getBoundingClientRect(),b=button.getBoundingClientRect();
  return Math.abs(g.width-logicalW*scale)<=1&&Math.abs(g.height-logicalH*scale)<=1
   &&b.width>0&&b.height>0&&b.x>=-1&&b.y>=-1&&b.right<=width+1&&b.bottom<=height+1
   &&button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
 },{width,height},{timeout:2000});
 const geometry=await frame.evaluate(()=>{
  const button=document.querySelector('button.central'),canvas=document.querySelector('canvas');
  const b=button?.getBoundingClientRect(),c=canvas?.getBoundingClientRect();
  return {width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
   button:b&&{x:b.x,y:b.y,width:b.width,height:b.height},canvas:c&&{x:c.x,y:c.y,width:c.width,height:c.height},
   hit:!!b&&button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))};
 });
 console.log('PORTAL_LAYOUT '+JSON.stringify({target,...geometry}));
 assert.ok(geometry.scrollWidth<=width+1,'Horizontal document overflow');
 assert.ok(geometry.canvas?.width>0&&geometry.canvas.height>0,'No visible canvas');
 assert.ok(geometry.canvas.x>=-1&&geometry.canvas.y>=-1&&geometry.canvas.x+geometry.canvas.width<=width+1&&geometry.canvas.y+geometry.canvas.height<=height+1,'Canvas outside settled iframe');
 const b=geometry.button;
 assert.ok(b&&b.width>0&&b.height>0&&b.x>=-1&&b.y>=-1&&b.x+b.width<=width+1&&b.y+b.height<=height+1,'Battle control outside iframe');
 assert.ok(geometry.hit,'Battle control obstructed');
}
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:1024}});
  try{
   const blocked=[],errors=[],sdkResponses=[],localFailures=[];
   await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===origin){
     if(u.pathname==='/__portal_host')return route.fulfill({contentType:'text/html',body:host});
     return route.continue();
    }
    if(u.origin===sdkOrigin)return route.continue();
    blocked.push(u.origin);return route.abort();
   });
   const page=await context.newPage();
   const measure=budget(page,base,target,sdkUrl);
   page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
   page.on('response',r=>{
    if(r.url()===sdkUrl)sdkResponses.push(r.status());
    if(new URL(r.url()).origin===origin&&r.status()>=400)localFailures.push(new URL(r.url()).pathname+': '+r.status());
   });
   page.on('requestfailed',r=>console.error('desktop request failed:',new URL(r.url()).origin+new URL(r.url()).pathname,r.failure()?.errorText));
   await page.goto(origin+'/__portal_host',{timeout:60000});
   const frame=await page.locator('iframe').elementHandle().then(el=>el.contentFrame());assert.ok(frame);
   try{
    await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__?.().interactive||window.__VVR_SDK_BOOT__?.error,{},{timeout:45000});
    const state=await frame.evaluate(()=>({boot:window.__VVR_SDK_BOOT__,game:window.__VVR_PORTAL_TEST__?.()}));
    assert.equal(state.boot.error,null);assert.equal(state.game?.realSdk,true);assert.equal(state.game?.target,target);
    assert.equal(state.game.auth,null);assert.deepEqual(state.game.payments,[]);assert.equal(state.game.ads,null);
    assert.ok(sdkResponses.some(s=>s>=200&&s<300),'Actual SDK CDN response required in iframe');
    await layout(frame,640,480);
    await startBattle(frame);
    await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__().running,{},{timeout:15000});
    if(target!=='playgama')await frame.waitForFunction(event=>window.__VVR_PORTAL_TEST__().events.includes(event),target==='gamepix'?'gameStart':'gameplayStart',{timeout:15000});
    measure('desktop iframe 640x480 first gameplay, nested bundle');
    await frame.waitForFunction(()=>window.__VVR_PORTAL_TEST__().kills>0,{},{timeout:90000});
    const kills=await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().kills);
    // Only GamePix explicitly requires play to survive clicks outside its visible iframe.
    // Playgama can legitimately send pause on focus loss; don't conflate host pause with layout.
    if(target==='gamepix'){
     await page.locator('#outside').click();
     await page.waitForTimeout(500);
     assert.equal(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().running),true,'Visible GamePix iframe stopped after host click');
    }
    // Controlled document visibility event with the actual SDK loaded. Not evidence
    // of physical-phone backgrounding; provider events are covered separately.
    const visibility=async hidden=>frame.evaluate(hidden=>{
     if(hidden){Object.defineProperty(document,'hidden',{configurable:true,value:true});Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});}
     else{delete document.hidden;delete document.visibilityState;}
     document.dispatchEvent(new Event('visibilitychange'));
    },hidden);
    await visibility(true);
    await frame.waitForFunction(()=>{const s=window.__VVR_PORTAL_TEST__();return s.paused&&!s.running&&!s.error},{},{timeout:10000});
    if(target==='crazygames')assert.equal(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().events.at(-1)),'gameplayStop');
    const beforeHidden=await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().kills);
    await page.waitForTimeout(400);
    assert.equal(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().kills),beforeHidden,'Background visibility advanced combat');
    await visibility(false);
    await frame.waitForFunction(()=>{const s=window.__VVR_PORTAL_TEST__();return !s.paused&&s.running&&!s.error},{},{timeout:10000});
    if(target==='crazygames')assert.equal(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().events.at(-1)),'gameplayStart');
    console.log(target,'controlled document visibility pause/resume with real SDK PASS');
    for(const [width,height] of (target==='crazygames'?[[800,450],[907,510],[1216,684],[1280,720],[1024,768],[390,844],[640,480]]:[[1024,768],[390,844],[640,480]])){

     await page.locator('iframe').evaluate((el,{width,height})=>{el.style.width=width+'px';el.style.height=height+'px'},{width,height});
     await layout(frame,width,height);
     if(target==='crazygames'&&width===800&&height===450){
      const measurements=await frame.evaluate(()=>{
       const game=document.querySelector('.game'),scale=game.getBoundingClientRect().width/game.offsetWidth;
       const selectors=['.currency b','.stage h1','.stage h1 strong','.side>span:last-child','.hud-mail>span','.battle-status','.hp-track>b','.gear-face>span','.mission b','.mission span','.bottom>button>span','.horn-counter small'];
       const results=[];
       for(const selector of selectors)for(const e of document.querySelectorAll(selector)){
        if(!e.textContent.trim()||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden')continue;
        const font=parseFloat(getComputedStyle(e).fontSize)*scale,rect=e.getBoundingClientRect();
        results.push({selector,text:e.textContent.trim().slice(0,80),font:Math.round(font*100)/100,within:rect.left>=0&&rect.top>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1});
       }
       const controls=['.side-menu','.hud-mail','.orb.blue','.orb.red','.bottom .central',...Array.from(document.querySelectorAll('.equipment .gear'),e=>'.equipment .'+Array.from(e.classList).find(s=>/^gear-/.test(s)))];
       const hits=controls.map(selector=>{const e=document.querySelector(selector);const r=e?.getBoundingClientRect();return {selector,hit:!!r&&r.width>0&&r.height>0&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}});
       return {scale,results,hits,gearCount:document.querySelectorAll('.equipment .gear').length};
      });
      console.log('CG_READABILITY '+JSON.stringify(measurements));
      require('node:fs').mkdirSync('.tmp/crazygames-layout',{recursive:true});
      await page.locator('iframe').screenshot({path:'.tmp/crazygames-layout/800x450.png'});
      assert.ok(measurements.results.length>=20,'Readability audit missing HUD text');
      assert.ok(measurements.results.every(x=>x.font>=10.99&&x.within),'HUD text below 11px or outside iframe');
      assert.equal(measurements.gearCount,13,'All twelve equipment slots and wings must remain');
      assert.ok(measurements.hits.every(x=>x.hit),'A primary control is covered or inaccessible');
      await frame.locator('button.side-menu').click();
      await frame.locator('[data-panel="menu"]').waitFor();
      await page.locator('iframe').screenshot({path:'.tmp/crazygames-layout/800x450-menu.png'});
      await frame.locator('[data-panel="menu"] button.close').click();
     }
     assert.ok(await frame.evaluate(kills=>window.__VVR_PORTAL_TEST__().kills>=kills,kills),'Resize reset progress');
    }
    if(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().running))await frame.locator('button.central').click();
    await visibility(true);await visibility(false);
    assert.equal(await frame.evaluate(()=>window.__VVR_PORTAL_TEST__().running),false,'Visibility restored a manually paused game');
    await frame.locator('button.side-menu').click();
    const menu=frame.locator('[data-panel="menu"]');await menu.waitFor();
    assert.equal(await menu.locator('.menu-heroes').count(),0);
    const external=await menu.locator('a[href]:visible').evaluateAll(links=>links.map(a=>a.href).filter(h=>/^https?:/i.test(h)&&new URL(h).origin!==location.origin));
    assert.deepEqual(external,[],'External navigations visible in portal menu');
    await menu.locator('button.close').click();
    assert.deepEqual(localFailures,[],'HTTP failure for local iframe assets');assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
    console.log(target,'REAL SDK local iframe/nested path + 640x480/1024x768/390x844 resize and first combat PASS; cabinet QA remains required');
   }catch(e){
    console.error('Desktop iframe diagnostic',await frame.evaluate(()=>({url:location.href,boot:window.__VVR_SDK_BOOT__,game:window.__VVR_PORTAL_TEST__?.()})).catch(()=>null),{blocked,errors,sdkResponses,localFailures});throw e;
   }
  }finally{await context.close()}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
