// Local release build. No DEV profile or game hooks. Restore an older player against a newer itinerary.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fixture=require('./ui-fixture.cjs');
const key='lootborn-codex-v1',route=key+':expedition-v1',url='http://127.0.0.1:18812/';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const lang of ['ru','en'])for(const width of [320,360,390,430,1280]){
   const ctx=await b.newContext({viewport:{width,height:width===320?568:780},hasTouch:true,isMobile:width<500,timezoneId:'Pacific/Auckland'});
   await ctx.route('https://**',r=>r.abort());
   const page=await ctx.newPage();
   const old=fixture(13);
   const first={campaign:9000,bosses:30,dungeon:50};
   const day=new Date().toISOString().slice(0,10);
   const newer={v:1,route:'forest',first,day,choice:'scout',second:{...first,campaign:9003}};
   await page.addInitScript(({key,old,route,newer,lang})=>{
    if(!sessionStorage.getItem('seed')){
     localStorage.setItem(key,JSON.stringify(old));localStorage.setItem(route,JSON.stringify(newer));
     sessionStorage.setItem('seed','1');localStorage.setItem('vvr-lang',lang);
    }
   },{key,old,route,newer,lang});
   const open=async()=>{
    await page.goto(url);await page.locator('.side').nth(1).tap();await page.locator('[data-expedition-preview]').tap();
    assert.equal(await page.evaluate(()=>!!window.__lootborn),false);
   };
   const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),route);
   await open();
   await page.locator('[data-expedition-restart]').tap();
   await page.locator('[data-expedition-phase=return]').waitFor();
   const reset=await read();assert.equal(reset.choice,'scout');assert.ok(reset.restart.campaign<9000);
   await open();await page.locator('[data-expedition-phase=return]').waitFor();
   assert.deepEqual(await read(),reset);
   await page.evaluate(k=>localStorage.setItem(k,'{'),route);await open();
   const dialog=page.locator('dialog').last();
   await page.locator('[data-expedition-clear]').waitFor();
   assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   if(process.env.OUT)await page.screenshot({path:process.env.OUT+'/'+lang+'-'+width+'-reset.png'});
   await page.locator('[data-expedition-clear]').tap();
   await page.locator('[data-expedition-route=forest]').tap();
   await page.locator('[data-expedition-phase=outbound]').waitFor();
   const active=await read();assert.equal(active.route,'forest');
   await page.evaluate(k=>{const x=JSON.parse(localStorage.getItem(k));x.day='2020-01-01';localStorage.setItem(k,JSON.stringify(x))},route);
   await open();await page.locator('[data-expedition-new]').tap();
   await page.locator('[data-expedition-route=bridge]').tap();
   await page.locator('[data-expedition-phase=outbound]').waitFor();
   assert.equal((await read()).route,'bridge');
   await ctx.close();console.log(lang,width,'restored, corrupt, new day PASS');
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
