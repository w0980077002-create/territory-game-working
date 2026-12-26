// Public Playgama package: real Bridge, no test hook. Plays the way a new guest does.
// BRIDGE_FILE=<official npm dist file> replaces only the CDN download where that host is unreachable.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const dir=path.resolve('.tmp/portal-release/playgama'),shots=path.resolve('.tmp/portal-release-shots');fs.mkdirSync(shots,{recursive:true});
const cdn='https://bridge.playgama.com/v2/stable/playgama-bridge.js',platformSdk='https://playgama.com/platform-sdk/v1.js',KEY='vvr_progress_v1';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg'};
const server=http.createServer((q,r)=>{const f=path.join(dir,decodeURIComponent(new URL(q.url,'http://x').pathname).replace(/\/$/,'/index.html'));
 if(!f.startsWith(dir)||!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]??'application/octet-stream'});fs.createReadStream(f).pipe(r)});
// Contract double of Playgama's own page SDK, written after Bridge 2.5.3. The cloud lives in this process, outside the browser,
// so a second context is a clean device. It proves our side of the contract, not the live cabinet.
const platformDouble=`(()=>{let cb=()=>{};window.__ads=[];window.__adMode=window.__adMode||'show';
window.PLAYGAMA_SDK={advService:{subscribeToAdStateChanges(f){cb=f},showInterstitial(){__ads.push(__adMode);
 if(__adMode==='throw')throw Error('sdk refused');if(__adMode==='empty')return cb('interstitial','empty');
 cb('interstitial','open');window.__closeAd=()=>cb('interstitial','close')}},
platformService:{isReady:Promise.resolve(),getLanguage:()=>window.__lang||'de'},gameService:{gameReady(){window.__ready=true;
 const q=s=>document.querySelector(s),c=q('#root canvas');let drawn=false;try{drawn=[...c.getContext('2d').getImageData(0,0,c.width,c.height).data].some(v=>v)}catch{}
 (window.__readyCalls=window.__readyCalls||[]).push({loader:!q('#vvr-portal-loading').hidden,inert:q('#root').inert,button:!!q('button.central'),drawn})}},
userService:{getUser:async()=>({isAuthorized:true,id:'guest-double'}),authorizeUser:async()=>{}},
cloudSaveApi:{getState:()=>__cloudGet(),setItems:v=>__cloudSet(v)}}})()`;
async function open(browser,url,options,cloud,{lang,mute,sdkGate}={}){
 const context=await browser.newContext(options),errors=[],outside=new Set(),missing=[];
 if(cloud){await context.exposeFunction('__cloudGet',()=>({...cloud.data}));await context.exposeFunction('__cloudSet',v=>{cloud.data={...v}})}
 await context.addInitScript(()=>{const C=window.AudioContext;window.__audio=[];window.__synth=0;window.__direct=[];
  window.AudioContext=class extends C{constructor(...a){super(...a);window.__audio.push(this)}createOscillator(){window.__synth++;return super.createOscillator()}createBuffer(...a){window.__synth++;return super.createBuffer(...a)}};
  // Bridge may use browser storage itself; the game's own scripts may not.
  for(const name of ['getItem','setItem','removeItem']){const real=Storage.prototype[name];Storage.prototype[name]=function(...a){if(/\/assets\/|vvr-sdk-bootstrap/.test(Error().stack.split('\n')[2]))window.__direct.push(name+':'+a[0]);return real.apply(this,a)}}});
 if(lang)await context.addInitScript(lang=>{window.__lang=lang},lang);
 if(mute)await context.addInitScript(()=>{let real;Object.defineProperty(window,'bridge',{configurable:true,get:()=>real,set(value){real=value;const init=value.initialize.bind(value);value.initialize=async(...a)=>{const r=await init(...a);Object.defineProperty(value.platform,'isAudioEnabled',{configurable:true,get:()=>false});return r}}})});
 await context.route('**/*',route=>{const u=new URL(route.request().url());
  if(u.hostname==='127.0.0.1')return route.continue();
  if(u.origin===new URL(cdn).origin)return process.env.BRIDGE_FILE?route.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.BRIDGE_FILE)}):route.continue();
  if(cloud&&u.href.split('?')[0]===platformSdk)return Promise.resolve(sdkGate).then(()=>route.fulfill({contentType:'text/javascript',body:platformDouble}));
  outside.add(u.origin);return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&new URL(r.url()).hostname==='127.0.0.1')missing.push(r.url())});
 if(sdkGate)return {context,page,errors,outside,missing,opened:page.goto(url)};
 await page.goto(url);await ready(page);return {context,page,errors,outside,missing};
}
const ready=page=>page.waitForFunction(()=>{const b=window.__VVR_SDK_BOOT__;if(b?.error)throw Error(b.error);return b?.events.includes('game_ready')&&document.querySelector('#vvr-portal-loading')?.hidden},{},{timeout:60000});
const saved=async page=>{const raw=(await page.evaluate(k=>window.bridge.storage.get([k],false),KEY))[0];return raw?JSON.parse(JSON.parse(raw).player):null};
async function until(page,check,ms){const end=Date.now()+ms;for(;;){const p=await saved(page);if(p&&check(p))return p;if(Date.now()>end)throw Error('Save did not reach the expected state: '+JSON.stringify(p&&{stage:p.stage,wave:p.wave,kills:p.kills}));await page.waitForTimeout(700)}}
const text=page=>page.evaluate(()=>document.body.innerText);
const clean=t=>assert.ok(!/QA|TEST ONLY|Playgama:|Telegram|Телеграм|\bStars\b(?! and talents)|USDT|\bTON\b/i.test(t),'Service or Telegram text visible: '+t.match(/.{0,60}(QA|TEST ONLY|Playgama:|Telegram|Телеграм|\bStars\b|USDT|\bTON\b).{0,60}/i)?.[0]);
async function finish(s){assert.deepEqual(await s.page.evaluate(()=>window.__direct),[],'Game wrote past Bridge');assert.equal(await s.page.evaluate(()=>window.__synth),0,'Synthesized sound');assert.deepEqual(s.errors,[]);assert.deepEqual(s.missing,[]);assert.deepEqual([...s.outside].filter(o=>o!=='https://api.playgama.com'),[],'Unexpected external hosts');await s.context.close()}
const phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ru-RU'},portal='?platform_id=playgama';
const held=page=>page.evaluate(()=>document.querySelector('#root').inert);
const hide=(page,hidden)=>page.evaluate(hidden=>{if(hidden)Object.defineProperty(document,'hidden',{configurable:true,value:true});else delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))},hidden);
const watchHolds=page=>page.evaluate(()=>{window.__holds=[];const root=document.querySelector('#root');new MutationObserver(()=>window.__holds.push(root.inert)).observe(root,{attributes:true,attributeFilter:['inert']})});
const audio=page=>page.evaluate(()=>window.__audio.map(c=>c.state));
// A new guest: nothing is shifted or seeded, the first stage takes as long as it takes.
async function newGuest(browser,base){
 const cloud={data:{}},s=await open(browser,base+portal,phone,cloud),{page}=s;
 assert.equal(await page.evaluate(()=>window.bridge.platform.id),'playgama');await page.waitForTimeout(500);assert.deepEqual(await page.evaluate(()=>window.__readyCalls),[{loader:false,inert:false,button:true,drawn:true}],'game_ready: once, on a drawn and playable game');
 assert.equal(await page.title(),'VIKING VS ROME');const first=await text(page);clean(first);assert.ok(!/[а-яё]/i.test(first),'Russian text for a German player: '+first.match(/.*[а-яё].*/i)?.[0]);
 await page.locator('button.central').click();await until(page,p=>p.kills>0,60000);await page.screenshot({path:shots+'/phone-battle.png'});
 assert.deepEqual(await page.evaluate(()=>window.__ads),[],'No ad at the start');await watchHolds(page);
 const next=await until(page,p=>p.stage>=2,200000);
 await page.waitForFunction(()=>window.__ads.length===1,{},{timeout:5000});assert.equal(await held(page),true,'Game must stop for the ad');
 const frozen=await saved(page);await page.waitForTimeout(2500);assert.equal((await saved(page)).kills,frozen.kills,'Battle went on under the ad');
 await page.evaluate(()=>window.__closeAd());await page.waitForTimeout(300);assert.deepEqual(await page.evaluate(()=>window.__holds),[true,false],'One pause and one resume');
 await until(page,p=>p.kills>frozen.kills,60000);
 for(let i=0;i<20&&!(cloud.data[KEY]&&JSON.parse(JSON.parse(cloud.data[KEY]).player).stage>=2);i++)await page.waitForTimeout(500);
 await finish(s);
 const other=await open(browser,base+portal,phone,cloud);assert.ok((await saved(other.page)).stage>=next.stage,'Clean device did not get the cloud copy');await finish(other);
 console.log('new guest: stage',next.stage,', one natural ad, battle frozen under it, clean device restores from the platform contract PASS');
}
// Nothing of the game before Bridge answers; the platform language wins over the browser; a muted platform stays silent.
async function startOrder(browser,base){
 let let_go;const sdkGate=new Promise(resolve=>let_go=resolve),s=await open(browser,base+portal,{...phone,locale:'en-US'},{data:{}},{lang:'ru',mute:true,sdkGate}),{page}=s;
 await s.opened;await page.waitForTimeout(2500);
 assert.deepEqual(await page.evaluate(()=>({canvas:document.querySelectorAll('canvas').length,loader:!document.querySelector('#vvr-portal-loading').hidden,game:performance.getEntriesByType('resource').filter(r=>/\/(assets|art|fonts)\//.test(r.name)).length,ready:window.__readyCalls})),{canvas:0,loader:false,game:0,ready:undefined},'Game started before Bridge');
 let_go();await ready(page);assert.ok(/[а-яё]/i.test(await text(page)),'Platform language ru ignored');
 await page.locator('button.central').click();await until(page,p=>p.kills>0,60000);assert.ok((await audio(page)).every(state=>state!=='running'),'Sound on a muted platform');
 await finish(s);
 const context=await browser.newContext(phone);await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 const page2=await context.newPage();await page2.goto(base+portal);await page2.locator('#vvr-portal-retry').waitFor({timeout:30000});assert.equal(await page2.locator('canvas').count(),0);await context.close();
 console.log('start order: no game before Bridge, platform language, muted platform, unreachable Bridge PASS');
}
// The same save with a strong hero, so stage ends come quickly; only the ad outcome differs.
async function adOutcome(browser,base,seed,mode){
 const cloud={data:{[KEY]:seed}},s=await open(browser,base+portal,phone,cloud),{page}=s,opened=Date.now();
 await page.evaluate(mode=>{window.__adMode=mode},mode);
 await page.locator('button.side-menu').click();await page.locator('[data-panel="menu"] .menu-settings button').first().click();await page.locator('[data-panel="menu"] button.close').click();
 await page.locator('button.central').click();
 let stage=(await saved(page)).stage,early=0;
 while(!await page.evaluate(()=>window.__ads.length)){
  const p=await saved(page);if(p.stage>stage){if(Date.now()-opened<25000){early++;assert.equal(await held(page),false,'An early refusal must not stop the game')}stage=p.stage}
  if(Date.now()-opened>150000)throw Error(mode+': no ad request, stage '+stage);await page.waitForTimeout(400);
 }
 if(mode==='show'){
  assert.equal(await held(page),true);await page.waitForTimeout(700);assert.deepEqual(await audio(page),['suspended'],'Sound must stop under the ad');
  await hide(page,true);await page.evaluate(()=>window.__closeAd());assert.equal(await held(page),true,'Closed ad must not wake a hidden page');
  await hide(page,false);assert.equal(await held(page),false);await page.waitForFunction(()=>window.__audio[0].state==='running',{},{timeout:3000});
  // The player's own mute survives a reload and keeps the platform's silence.
  await page.locator('button.side-menu').click();const sound=page.locator('[data-panel="menu"] .menu-settings button').first();await sound.click();await page.locator('[data-panel="menu"] button.close').click();
  await page.waitForFunction(()=>window.__audio[0].state==='suspended',{},{timeout:3000});
 }else{await page.waitForTimeout(500);assert.equal(await held(page),false,mode+' must not stop the game')}
 const at=await saved(page);await until(page,p=>p.kills>at.kills,45000);
 await page.reload();await ready(page);assert.ok((await saved(page)).kills>=at.kills,mode+': progress lost after reload');
 if(mode==='show'){ // Same mute after the reload, also once a tap would have woken the sound.
  assert.equal((await saved(page)).sound,false,'Mute not saved');await page.locator('button.central').click();const n=(await saved(page)).kills;await until(page,p=>p.kills>n,45000);
  assert.ok((await audio(page)).every(state=>state!=='running'),'Sound came back after reload');
 }
 await finish(s);console.log('ad outcome',mode,': early stage ends without an ad',early,', battle goes on, progress kept PASS');
}
// Taken from a real first save of this build.
async function strongSave(browser,base){
 const cloud={data:{}},s=await open(browser,base+portal,phone,cloud);await s.page.locator('button.central').click();await until(s.page,p=>p.kills>0,60000);
 const raw=JSON.parse((await s.page.evaluate(k=>window.bridge.storage.get([k],false),KEY))[0]),p=JSON.parse(raw.player);await s.context.close();
 delete p.encounter;p.level=60;p.wave=5;for(const item of Object.values(p.equipment))if(item?.stats)for(const k of Object.keys(item.stats))item.stats[k]*=20;
 return JSON.stringify({...raw,player:JSON.stringify(p)});
}
// Bridge without a portal around it, desktop window, reload, a damaged copy and the way out for the player.
async function desktopPlayer(browser,base){
 const s=await open(browser,base,{viewport:{width:1280,height:720},locale:'ru-RU'}),{page}=s;
 const box=await page.locator('.game').boundingBox();assert.ok(box.height>=715&&box.y>=-1&&box.x>=0,'Game must fill the window height');
 clean(await text(page));await page.screenshot({path:shots+'/desktop.png'});
 await page.locator('button.central').click();const before=await until(page,p=>p.kills>0,60000);
 await hide(page,true);
 assert.equal(await page.evaluate(()=>document.querySelector('#root').inert),true,'Hidden page must pause');
 await hide(page,false);
 assert.equal(await page.evaluate(()=>document.querySelector('#root').inert),false);
 await page.waitForTimeout(1500);await page.reload();await ready(page);const after=await saved(page);assert.ok(after.kills>=before.kills,'Progress lost after reload');
 for(const [width,height] of [[1920,1080],[320,568],[430,932],[844,390]]){await page.setViewportSize({width,height});await page.waitForTimeout(350);
  const b=await page.locator('button.central').boundingBox();assert.ok(b&&b.x>=-1&&b.y>=-1&&b.x+b.width<=width+1&&b.y+b.height<=height+1,'Battle button outside '+width+'x'+height)}
 await page.evaluate(k=>window.bridge.storage.set([k],['{"version":1,"player":"{}","language":null}']),KEY);await page.waitForTimeout(500);
 await page.reload();await page.locator('#vvr-portal-retry').waitFor({timeout:30000});
 await finish(s);console.log('standalone Bridge: reload keeps progress, pause, sizes, readable failure with a Reload button PASS');
}
server.listen(0,'127.0.0.1',async()=>{const base='http://127.0.0.1:'+server.address().port+'/';const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{const done=await Promise.allSettled([newGuest(browser,base),startOrder(browser,base),desktopPlayer(browser,base),strongSave(browser,base).then(async seed=>{const all=await Promise.allSettled(['show','empty','throw'].map(mode=>adOutcome(browser,base,seed,mode)));for(const r of all)if(r.status==='rejected')throw r.reason})]);for(const r of done)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}}
 finally{await browser.close();server.close()}});
