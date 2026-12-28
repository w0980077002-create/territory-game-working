const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const out=process.env.OUT||'.tmp/boot';
fs.mkdirSync(out,{recursive:true});
const previous=fs.readFileSync(process.argv[2],'utf8'),old=JSON.parse(previous);
assert.ok(old.stage>1&&old.kills>0);
(async()=>{
 const {preview}=await import('vite'),server=await preview({preview:{host:'127.0.0.1',port:18919,strictPort:true}});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 try{
  for(const lang of ['ru','en'])for(const width of [320,360,390,430,1280]){
   const ctx=await browser.newContext({viewport:{width,height:width===320?568:844},hasTouch:true,isMobile:width<500});
   const page=await ctx.newPage(),key='lootborn-codex-v1';
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(({key,lang,previous})=>{
    if(!localStorage.getItem(key)&&!sessionStorage.getItem('seeded')){
     localStorage.setItem(key,previous);sessionStorage.setItem('seeded','1');
    }
    localStorage.setItem('vvr-lang',lang);
   },{key,lang,previous});
   const cdp=await ctx.newCDPSession(page);
   await cdp.send('Network.enable');
   await cdp.send('Network.setBlockedURLs',{urls:['https://*','*world-mountains.webp*']});
   await page.goto('http://127.0.0.1:18919/');
   await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/ice-world.webp')&&r.encodedBodySize>0));
   await page.locator('button.central').waitFor();
   assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/ice-world.webp')).length),1);
   await page.screenshot({path:out+'/fallback-'+lang+'-'+width+'.png'});
   await ctx.setOffline(true);
   await page.locator('button.central').tap();
   await page.locator('button.central[aria-pressed=true]').waitFor();
   await ctx.setOffline(false);
   await cdp.send('Network.setBlockedURLs',{urls:['https://*']});
   await page.reload();await page.locator('button.central').waitFor();
   await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/world-mountains.webp')&&r.decodedBodySize>0));
   const save=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   assert.ok(save.kills>=old.kills&&save.stage>=old.stage);
   assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/ice-world.webp'))),false);
   assert.deepEqual(errors,[]);await ctx.close();console.log(lang,width,'PASS');
  }
 }finally{await browser.close();await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
