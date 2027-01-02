// Unsupported WebViews must never use a lock-free route writer.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fixture=require('./ui-fixture.cjs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/';
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/);
const key='lootborn-codex-v1:test:expedition',route=key+':expedition-preview-v1';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const lang of ['ru','en'])for(const width of [320,360,390,430]){
   const page=await browser.newPage({viewport:{width,height:680},hasTouch:true});
   await page.route('https://**',r=>r.abort());
   const raw=width===320?null:width===360?'{':JSON.stringify({v:1,day:'2026-01-01',route:'bridge',first:{campaign:1,bosses:1,dungeon:0}});
   await page.addInitScript(({key,route,lang,p,raw})=>{
    Object.defineProperty(navigator,'locks',{value:undefined});
    localStorage.setItem(key,JSON.stringify(p));localStorage.setItem('vvr-lang',lang);
    if(raw!==null)localStorage.setItem(route,raw);
    window.writes=0;
    for(const op of ['setItem','removeItem','clear']){
     const orig=Storage.prototype[op];
     Storage.prototype[op]=function(...args){if(args[0]===route||op==='clear')window.writes++;return orig.apply(this,args)};
    }
   },{key,route,lang,p:fixture(13),raw});
   await page.goto(base+'?testProfile=expedition');
   await page.waitForFunction(()=>!!window.__lootborn?.battle);
   await page.locator('.side').nth(1).tap();await page.locator('[data-expedition-preview]').tap();
   const msg=page.locator('[data-expedition-unavailable]');
   await msg.waitFor();
   assert.match(await msg.innerText(),lang==='ru'?/недоступен/:/unavailable/);
   if(process.env.OUT)await page.screenshot({path:process.env.OUT+'/'+lang+'-'+width+'-no-locks.png'});
   await page.locator('[data-expedition-campaign]').tap();
   await page.locator('.route-campaign').tap();await page.locator('.central').tap();
   await page.waitForFunction(()=>window.__lootborn.battle.running);
   assert.deepEqual(await page.evaluate(k=>[window.writes,localStorage.getItem(k)],route),[0,raw]);
   await page.close();console.log(lang,width,'PASS campaign, no writes');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
