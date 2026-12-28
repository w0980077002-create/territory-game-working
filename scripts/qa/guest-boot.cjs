// Built client, ordinary origin. No testProfile, SDK, gameplay injection or outbound analytics.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const out=process.env.OUT||'.tmp/boot',tag=process.argv[2]||'after';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const {preview}=await import('vite');
 const server=await preview({build:{outDir:process.argv[3]||'dist'},preview:{host:'127.0.0.1',port:18919,strictPort:true}});
 const url='http://127.0.0.1:18919/';
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 const rows=[];
 try{
  for(const lang of ['ru','en'])for(const width of [390,320,360,430,1280]){
   const slow=width===390,label=tag+'-'+lang+'-'+width;
   const ctx=await b.newContext({viewport:{width,height:width===320?568:844},hasTouch:true,isMobile:width<500,locale:lang});
   const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
   await cdp.send('Network.enable');
   await cdp.send('Network.setBlockedURLs',{urls:['https://*']});
   if(slow){
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:2});
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:1250000,uploadThroughput:312500});
   }
   await page.addInitScript(lang=>localStorage.setItem('vvr-lang',lang),lang);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const center=page.locator('button.central[aria-pressed=false]');
   await center.waitFor();
   const ready=await page.evaluate(()=>Math.round(performance.now()));
   assert.equal(await page.evaluate(()=>!!window.__lootborn||!!window.Telegram),false);
   await center.tap();await page.locator('button.central[aria-pressed=true]').waitFor();
   const tap=await page.evaluate(()=>Math.round(performance.now()));
   await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('/world-mountains.webp')&&e.encodedBodySize>0));
   const trace=await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.startsWith(location.origin)).map(e=>[new URL(e.name).pathname,Math.round(e.startTime),Math.round(e.responseEnd),e.encodedBodySize]));
   fs.writeFileSync(out+'/'+label+'.json',JSON.stringify(trace));
   const mountains=trace.find(r=>r[0].endsWith('world-mountains.webp')),fallback=trace.filter(r=>r[0].endsWith('/ice-world.webp'));
   assert.equal(trace.filter(r=>r[0].endsWith('/world-mountains.webp')).length,1);
   const entry={lang,width,ready,tap,mountains:mountains[2],reserve:fallback.length,bytes:fallback[0]?.[3]||0};
   console.log(entry);rows.push(entry);
   await page.screenshot({path:out+'/'+label+'.png'});
   if(slow){
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('lootborn-codex-v1'))?.kills>0);
    const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('lootborn-codex-v1')).kills);
    const kills=await read();console.log('kills',kills);
    await cdp.send('Page.setWebLifecycleState',{state:'frozen'});
    await cdp.send('Page.setWebLifecycleState',{state:'active'});
    await page.reload();await page.locator('button.central').waitFor();
    assert.ok(await read()>=kills);
   }
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  fs.writeFileSync(out+'/'+tag+'.json',JSON.stringify(rows,null,2));
  assert.ok(rows.every(r=>!r.reserve),'backup requested on successful load');
 }finally{await b.close();await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
