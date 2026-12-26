// Public Playgama package: real Bridge, no test hook. Plays the way a new guest does.
// BRIDGE_FILE=<official npm dist file> replaces only the CDN download where that host is unreachable.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const dir=path.resolve('.tmp/portal-release/playgama'),shots=path.resolve('.tmp/portal-release-shots');fs.mkdirSync(shots,{recursive:true});
const cdn='https://bridge.playgama.com/v2/stable/playgama-bridge.js',platformSdk='https://playgama.com/platform-sdk/v1.js',KEY='vvr_progress_v1';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg'};
const server=http.createServer((q,r)=>{const f=path.join(dir,decodeURIComponent(new URL(q.url,'http://x').pathname).replace(/\/$/,'/index.html'));
 if(!f.startsWith(dir)||!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]??'application/octet-stream'});fs.createReadStream(f).pipe(r)});
// Contract double of Playgama's own page SDK (cloud save + ads). It is not proof of the live cabinet.
const platformDouble=`(()=>{let cb=()=>{};const cloud=()=>JSON.parse(localStorage.getItem('double-cloud')||'{}');window.__ads=[];
window.PLAYGAMA_SDK={advService:{subscribeToAdStateChanges(f){cb=f},showInterstitial(){__ads.push(Date.now());cb('interstitial','open');setTimeout(()=>cb('interstitial','close'),1500)}},
platformService:{isReady:Promise.resolve(),getLanguage:()=>'de'},gameService:{gameReady(){window.__ready=true}},
userService:{getUser:async()=>({isAuthorized:true,id:'guest-double'}),authorizeUser:async()=>{}},
cloudSaveApi:{getState:async()=>cloud(),setItems:async v=>localStorage.setItem('double-cloud',JSON.stringify(v))}}})()`;
async function open(browser,url,options,platform){
 const context=await browser.newContext(options),errors=[],outside=new Set(),missing=[];
 await context.addInitScript(()=>{const real=Date.now.bind(Date);let shift=0;Date.now=()=>real()+shift;window.__skip=ms=>{shift+=ms}});
 await context.route('**/*',route=>{const u=new URL(route.request().url());
  if(u.hostname==='127.0.0.1')return route.continue();
  if(u.origin===new URL(cdn).origin)return process.env.BRIDGE_FILE?route.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.BRIDGE_FILE)}):route.continue();
  if(platform&&u.href.split('?')[0]===platformSdk)return route.fulfill({contentType:'text/javascript',body:platformDouble});
  outside.add(u.origin);return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&new URL(r.url()).hostname==='127.0.0.1')missing.push(r.url())});
 await page.goto(url);await ready(page);return {context,page,errors,outside,missing};
}
const ready=page=>page.waitForFunction(()=>{const b=window.__VVR_SDK_BOOT__;if(b?.error)throw Error(b.error);return b?.events.includes('game_ready')&&document.querySelector('#vvr-portal-loading')?.hidden},{},{timeout:60000});
const saved=async page=>{const raw=(await page.evaluate(k=>window.bridge.storage.get([k],false),KEY))[0];return raw?JSON.parse(JSON.parse(raw).player):null};
async function until(page,check,ms){const end=Date.now()+ms;for(;;){const p=await saved(page);if(p&&check(p))return p;if(Date.now()>end)throw Error('Save did not reach the expected state: '+JSON.stringify(p&&{stage:p.stage,wave:p.wave,kills:p.kills}));await page.waitForTimeout(700)}}
const text=page=>page.evaluate(()=>document.body.innerText);
const clean=t=>assert.ok(!/QA|TEST ONLY|Playgama:|Telegram|Телеграм|\bStars\b(?! and talents)|USDT|\bTON\b/i.test(t),'Service or Telegram text visible: '+t.match(/.{0,60}(QA|TEST ONLY|Playgama:|Telegram|Телеграм|\bStars\b|USDT|\bTON\b).{0,60}/i)?.[0]);
async function finish(s){assert.deepEqual(s.errors,[]);assert.deepEqual(s.missing,[]);assert.deepEqual([...s.outside].filter(o=>o!=='https://api.playgama.com'),[],'Unexpected external hosts');await s.context.close()}
// Playgama host path: cloud save, English fallback, pause for the ad between stages, second visit on a clean device.
async function portalPlayer(browser,base){
 const s=await open(browser,base+'?platform_id=playgama',{viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'de-DE'},true),{page}=s;
 assert.equal(await page.evaluate(()=>window.bridge.platform.id),'playgama');assert.equal(await page.evaluate(()=>window.__ready),true);
 assert.equal(await page.title(),'VIKING VS ROME');const first=await text(page);clean(first);assert.ok(!/[а-яё]/i.test(first),'Russian text for a German player: '+first.match(/.*[а-яё].*/i)?.[0]);
 await page.locator('button.central').click();await until(page,p=>p.kills>0,60000);await page.screenshot({path:shots+'/phone-battle.png'});
 assert.deepEqual(await page.evaluate(()=>window.__ads),[],'No ad at the start');
 await page.evaluate(()=>window.__skip(181000));
 const next=await until(page,p=>p.stage>=2,200000);
 await page.waitForFunction(()=>window.__ads.length===1,{},{timeout:8000});
 await page.waitForFunction(()=>document.querySelector('#root').inert,{},{timeout:3000}).catch(()=>{throw Error('Game did not pause for the ad')});
 await page.waitForFunction(()=>!document.querySelector('#root').inert,{},{timeout:6000});
 await page.waitForTimeout(6500);const cloud=await page.evaluate(()=>localStorage.getItem('double-cloud'));assert.ok(cloud?.includes(KEY),'Progress must reach the platform cloud');
 await page.reload();await ready(page);assert.ok((await saved(page)).stage>=next.stage,'Second visit lost progress');
 await finish(s);
 console.log('playgama platform id: first battle, stage',next.stage,', one ad with pause, cloud save, English fallback PASS');
}
// Bridge without a portal around it, desktop window, reload, a damaged copy and the way out for the player.
async function desktopPlayer(browser,base){
 const s=await open(browser,base,{viewport:{width:1280,height:720},locale:'ru-RU'}),{page}=s;
 const box=await page.locator('.game').boundingBox();assert.ok(box.height>=715&&box.y>=-1&&box.x>=0,'Game must fill the window height');
 clean(await text(page));await page.screenshot({path:shots+'/desktop.png'});
 await page.locator('button.central').click();const before=await until(page,p=>p.kills>0,60000);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});
 assert.equal(await page.evaluate(()=>document.querySelector('#root').inert),true,'Hidden page must pause');
 await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 assert.equal(await page.evaluate(()=>document.querySelector('#root').inert),false);
 await page.waitForTimeout(1500);await page.reload();await ready(page);const after=await saved(page);assert.ok(after.kills>=before.kills,'Progress lost after reload');
 for(const [width,height] of [[1920,1080],[320,568],[430,932],[844,390]]){await page.setViewportSize({width,height});await page.waitForTimeout(350);
  const b=await page.locator('button.central').boundingBox();assert.ok(b&&b.x>=-1&&b.y>=-1&&b.x+b.width<=width+1&&b.y+b.height<=height+1,'Battle button outside '+width+'x'+height)}
 await page.evaluate(k=>window.bridge.storage.set([k],['{"version":1,"player":"{}","language":null}']),KEY);await page.waitForTimeout(500);
 await page.reload();await page.locator('#vvr-portal-retry').waitFor({timeout:30000});
 await finish(s);console.log('standalone Bridge: reload keeps progress, pause, sizes, readable failure with a Reload button PASS');
}
server.listen(0,'127.0.0.1',async()=>{const base='http://127.0.0.1:'+server.address().port+'/';const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{const done=await Promise.allSettled([portalPlayer(browser,base),desktopPlayer(browser,base)]);for(const r of done)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}}
 finally{await browser.close();server.close()}});
