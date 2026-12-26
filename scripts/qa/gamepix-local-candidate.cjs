// Local-only GamePix candidate smoke. The real SDK's documented localhost simulation is not live ads or host-cloud acceptance.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const dir=path.resolve('.tmp/portal-gamepix-candidate/gamepix'),shots=path.resolve('.tmp/gamepix-local-shots');
fs.mkdirSync(shots,{recursive:true});
const sdkUrl='https://integration.gamepix.com/sdk/v3/gamepix.sdk.js';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg'};
const server=http.createServer((q,r)=>{
 const url=new URL(q.url,'http://local'),p=url.pathname;
 if(p==='/host'){r.writeHead(200,{'content-type':'text/html'});return r.end('<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><button id="outside">Host</button><iframe style="display:block;border:0;width:640px;height:480px" src="/?gpx_user=guest&gpx_ad=nofill"></iframe>')}
 const f=path.resolve(dir,'.'+decodeURIComponent(p).replace(/\/$/,'/index.html'));
 if(!f.startsWith(dir+path.sep)||!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]??'application/octet-stream'});fs.createReadStream(f).pipe(r);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:950},locale:'en-US'});
  const blocked=[],errors=[],missing=[],sdk=[];
  await ctx.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===base||u.protocol==='data:'||u.protocol==='blob:')return route.continue();
   if(u.href===sdkUrl)return process.env.GAMEPIX_SDK_FILE?route.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.GAMEPIX_SDK_FILE)}):route.continue();
   if(u.origin===new URL(sdkUrl).origin)return route.continue();
   blocked.push(u.origin);return route.abort();
  });
  await ctx.addInitScript(()=>{
   window.__audio=[];window.__synth=0;const C=window.AudioContext;
   window.AudioContext=class extends C{constructor(...a){try{super(...a);window.__audio.push(this)}catch(e){window.__audioError=String(e);throw e}}createOscillator(){window.__synth++;return super.createOscillator()}};
   const conn=AudioNode.prototype.connect;AudioNode.prototype.connect=function(to,...a){if(to instanceof AudioDestinationNode){const m=window.__meter=this.context.createAnalyser();m.fftSize=2048;conn.call(this,m)}return conn.call(this,to,...a)};
  });
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(['error','warning'].includes(m.type()))console.log('CONSOLE',m.text().slice(0,500))});p.on('response',r=>{if(r.url()===sdkUrl)sdk.push(r.status());if(r.status()>=400&&new URL(r.url()).origin===base&&new URL(r.url()).pathname!=='/favicon.ico')missing.push(r.url())});
  await p.goto(base+'/host');const el=p.locator('iframe');let f=await el.elementHandle().then(a=>a.contentFrame());
  const ready=()=>f.waitForFunction(()=>{const b=window.__VVR_SDK_BOOT__;if(b?.error)throw Error(b.error);return window.__VVR_PORTAL_TEST__?.().interactive},{},{timeout:45000});
  await ready();assert.ok(sdk.some(s=>s===200),'Official SDK unavailable');let state=await f.evaluate(()=>window.__VVR_PORTAL_TEST__());
  console.log('BOOT',JSON.stringify(state));assert.equal(state.saveKey,'lootborn-gamepix-candidate-v1:gamepix');assert.equal(state.auth,null);assert.deepEqual(state.payments,[]);
  assert.deepEqual(state.events,['loading:0','loading:100','loaded']);await f.locator('button.central').click();
  await f.waitForFunction(()=>window.__VVR_PORTAL_TEST__().kills>0,{},{timeout:90000});
  console.log('FIRST_KILL',JSON.stringify(await f.evaluate(()=>({state:window.__VVR_PORTAL_TEST__(),sound:JSON.parse(localStorage.getItem(window.__VVR_PORTAL_TEST__().saveKey)||'{}').sound,audio:window.__audio.map(c=>({state:c.state,sampleRate:c.sampleRate})),audioError:window.__audioError,activation:navigator.userActivation.hasBeenActive}))));await el.screenshot({path:shots+'/first-kill.png'});
  await f.waitForFunction(()=>window.__audio.some(c=>c.state==='running'),{},{timeout:10000});
  await p.locator('#outside').click();assert.equal(await f.evaluate(()=>window.__VVR_PORTAL_TEST__().running),true);
  for(const [w,h] of [[640,480],[390,844],[844,390],[320,568],[640,480]]){
   await el.evaluate((e,{w,h})=>{e.style.width=w+'px';e.style.height=h+'px'},{w,h});await f.waitForFunction(({w,h})=>innerWidth===w&&innerHeight===h,{w,h});
   await p.waitForTimeout(300);const geom=await f.evaluate(()=>{const b=document.querySelector('button.central').getBoundingClientRect(),g=document.querySelector('.game').getBoundingClientRect();return {w:innerWidth,h:innerHeight,scrollW:document.documentElement.scrollWidth,scrollH:document.documentElement.scrollHeight,b:{x:b.x,y:b.y,r:b.right,d:b.bottom},fit:g.width>0&&g.height>0&&g.right<=innerWidth+1&&g.bottom<=innerHeight+1,hit:document.querySelector('button.central').contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}});
   assert.ok(geom.fit&&geom.hit&&geom.scrollW<=w+1&&geom.scrollH<=h+1,'Frame not fitted '+JSON.stringify(geom));console.log('LAYOUT',JSON.stringify(geom));await el.screenshot({path:shots+'/'+w+'x'+h+'.png'});
  }
  // Actual SDK no-fill simulation does not hold the battle; no external ad traffic is sent.
  const nofill=await f.evaluate(()=>window.GamePix.ads.interstitial());console.log('NOFILL',JSON.stringify(nofill));assert.equal(nofill.success,false);assert.equal(await f.evaluate(()=>window.__VVR_PORTAL_TEST__().running),true);
  // A plain local iframe is not a GamePix Player and has no host storage sync. Test documented standalone save/reopen separately.
  const standalone=await browser.newContext({viewport:{width:390,height:844},locale:'en-US'});
  await standalone.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===base||u.protocol==='data:'||u.protocol==='blob:')return route.continue();if(u.href===sdkUrl)return process.env.GAMEPIX_SDK_FILE?route.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.GAMEPIX_SDK_FILE)}):route.continue();if(u.origin===new URL(sdkUrl).origin)return route.continue();blocked.push(u.origin);return route.abort()});
  await standalone.addInitScript(()=>{window.__audio=[];window.__synth=0;const C=window.AudioContext;window.AudioContext=class extends C{constructor(...a){super(...a);window.__audio.push(this)}createOscillator(){window.__synth++;return super.createOscillator()}}});
  const q=await standalone.newPage();q.on('pageerror',e=>errors.push(e.message));await q.goto(base+'/?gpx_user=guest&gpx_ad=error');
  const standaloneReady=()=>q.waitForFunction(()=>{const b=window.__VVR_SDK_BOOT__;if(b?.error)throw Error(b.error);return window.__VVR_PORTAL_TEST__?.().interactive},{},{timeout:45000});
  await standaloneReady();await q.locator('button.central').click();await q.waitForFunction(()=>window.__VVR_PORTAL_TEST__().kills>0,{},{timeout:90000});
  await q.locator('button.central').click();
  const before=await q.evaluate(()=>{const s=window.__VVR_PORTAL_TEST__(),v=localStorage.getItem(s.saveKey);return {kills:s.kills,key:s.saveKey,savedKills:JSON.parse(v??'{}').kills,bytes:new TextEncoder().encode(v??'').length}});
  console.log('BEFORE_STANDALONE_RELOAD',JSON.stringify(before));assert.ok(before.savedKills>=1);
  await q.reload();await standaloneReady();const after=await q.evaluate(()=>window.__VVR_PORTAL_TEST__());console.log('AFTER_STANDALONE_RELOAD',JSON.stringify(after));
  assert.ok(after.kills>=before.savedKills&&!after.recoveryRequired,'Standalone reload lost confirmed kill or restored into recovery');
  await q.locator('button.central').click();await q.waitForFunction(()=>window.__VVR_PORTAL_TEST__().running,{},{timeout:10000});
  const error=await q.evaluate(()=>window.GamePix.ads.interstitial());console.log('AD_ERROR',JSON.stringify(error));assert.equal(error.success,false);assert.equal(await q.evaluate(()=>window.__VVR_PORTAL_TEST__().running),true);
  await q.goto(base+'/?gpx_user=guest&gpx_ad=success');await standaloneReady();await q.locator('button.central').click();
  await q.waitForFunction(()=>window.__VVR_PORTAL_TEST__().running&&window.__audio.some(c=>c.state==='running'),{},{timeout:10000});
  const adPromise=q.evaluate(()=>window.GamePix.ads.interstitial());await q.waitForFunction(()=>window.__VVR_PORTAL_TEST__().paused,{},{timeout:5000});
  await q.waitForTimeout(350);assert.equal(await q.evaluate(()=>window.__VVR_PORTAL_TEST__().running),false);
  assert.ok(await q.evaluate(()=>window.__audio.every(c=>c.state!=='running')),'Audio context did not suspend for ad');
  const ad=await adPromise;console.log('AD_SUCCESS',JSON.stringify(ad));assert.equal(ad.success,true);
  await q.waitForFunction(()=>window.__VVR_PORTAL_TEST__().running&&!window.__VVR_PORTAL_TEST__().paused&&window.__audio.some(c=>c.state==='running'),{},{timeout:8000});
  assert.equal(await q.evaluate(()=>window.__synth),0);await standalone.close();
  assert.equal(await f.evaluate(()=>window.__synth),0);
  assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);assert.deepEqual(blocked,[]);
  await ctx.close();console.log('PASS: exact local player-assets candidate, official SDK simulation, save/reopen, rotations, sound and ad outcomes.');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
