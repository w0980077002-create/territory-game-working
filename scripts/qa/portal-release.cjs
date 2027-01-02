// Public Playgama package: real Bridge, no test hook. Plays the way a new guest does.
// BRIDGE_FILE=<official npm dist file> replaces only the CDN download where that host is unreachable.
const startBattle=require('./start-battle.cjs');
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
async function open(browser,url,options,cloud,{lang,mute,sdkGate,before}={}){
 const context=await browser.newContext(options),errors=[],outside=new Set(),missing=[];
 if(cloud){await context.exposeFunction('__cloudGet',()=>{if(cloud.refuse>0){cloud.refuse--;throw Error('Timeout')}return {...cloud.data}});await context.exposeFunction('__cloudSet',v=>{cloud.writes=(cloud.writes||0)+1;cloud.data={...v}})}
 await context.addInitScript(()=>{const C=window.AudioContext;window.__audio=[];window.__synth=0;window.__direct=[];
  window.AudioContext=class extends C{constructor(...a){super(...a);window.__audio.push(this)}createOscillator(){window.__synth++;return super.createOscillator()}createBuffer(...a){window.__synth++;return super.createBuffer(...a)}
   // What really starts and what really comes out: every started file by length, and the level before the speakers.
   createBufferSource(){const s=super.createBufferSource(),start=s.start.bind(s),stop=s.stop.bind(s);s.start=(...a)=>{(window.__played=window.__played||[]).push({s,loop:s.loop,length:+s.buffer.duration.toFixed(2)});return start(...a)};s.stop=(...a)=>{s.__stopped=true;return stop(...a)};return s}};
  const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(to,...a){if(to instanceof AudioDestinationNode){const m=window.__meter=this.context.createAnalyser();m.fftSize=2048;connect.call(this,m)}return connect.call(this,to,...a)};
  // Bridge may use browser storage itself; the game's own scripts may not.
  for(const name of ['getItem','setItem','removeItem']){const real=Storage.prototype[name];Storage.prototype[name]=function(...a){if(/\/assets\/|vvr-sdk-bootstrap/.test(Error().stack.split('\n')[2]))window.__direct.push(name+':'+a[0]);return real.apply(this,a)}}});
 if(before)await context.addInitScript(before);
 if(lang)await context.addInitScript(lang=>{window.__lang=lang},lang);
 if(mute)await context.addInitScript(()=>{let real;Object.defineProperty(window,'bridge',{configurable:true,get:()=>real,set(value){real=value;const init=value.initialize.bind(value);value.initialize=async(...a)=>{const r=await init(...a);let enabled=false;Object.defineProperty(value.platform,'isAudioEnabled',{configurable:true,get:()=>enabled});let proto=value.platform;while(!Object.hasOwn(proto,'on'))proto=Object.getPrototypeOf(proto);const on=Object.getOwnPropertyDescriptor(proto,'on').value.bind(value.platform);Object.defineProperty(value.platform,'on',{configurable:true,value:(name,f)=>{if(name===value.EVENT_NAME.AUDIO_STATE_CHANGED)window.__unmute=()=>{enabled=true;f(true)};return on(name,f)}});return r}}})});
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
 assert.equal((await saved(page))?.sound??true,true,'A new guest starts with sound');
 await startBattle(page);await until(page,p=>p.kills>0,60000);assert.ok((await audio(page)).includes('running'),'No sound for a new guest');await page.screenshot({path:shots+'/phone-battle.png'});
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
 await page.evaluate(()=>{const own=document.querySelector('#vvr-portal-loading');window.__twice=0;new MutationObserver(()=>{if(!own.hidden&&document.querySelector('.pg-loader-overlay'))window.__twice++}).observe(own,{attributes:true})});
 let_go();await ready(page);assert.ok(/[а-яё]/i.test(await text(page)),'Platform language ru ignored');
 assert.equal(await page.evaluate(()=>window.__twice),0,'Our loading screen over the one of Bridge');
 await startBattle(page);await until(page,p=>p.kills>0,60000);assert.ok((await audio(page)).every(state=>state!=='running'),'Sound on a muted platform');
 // The host's own sound button is outside the game: no tap inside follows it.
 await page.evaluate(()=>window.__unmute());
 await page.waitForFunction(()=>window.__audio.some(c=>c.state==='running'),{},{timeout:5000});
 await finish(s);
 const context=await browser.newContext(phone);await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 const page2=await context.newPage();await page2.goto(base+portal);await page2.locator('#vvr-portal-retry').waitFor({timeout:30000});assert.equal(await page2.locator('canvas').count(),0);await context.close();
 console.log('start order: no game before Bridge, platform language, muted platform, unreachable Bridge PASS');
}
// The same save with a strong hero, so stage ends come quickly; only the ad outcome differs.
async function adOutcome(browser,base,seed,mode){
 const cloud={data:{[KEY]:seed}},s=await open(browser,base+portal,phone,cloud),{page}=s,opened=Date.now();
 await page.evaluate(mode=>{window.__adMode=mode},mode);
 await startBattle(page);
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
  assert.equal((await saved(page)).sound,false,'Mute not saved');await startBattle(page);const n=(await saved(page)).kills;await until(page,p=>p.kills>n,45000);
  assert.ok((await audio(page)).every(state=>state!=='running'),'Sound came back after reload');
 }
 await finish(s);console.log('ad outcome',mode,': early stage ends without an ad',early,', battle goes on, progress kept PASS');
}
// Recorded music in the running game: seams, all three moods with one track at a time, real level, and a file that never arrives.
const tracks={city:80,tense:60.95,boss:68.57};
const looping=page=>page.evaluate(()=>(window.__played||[]).filter(p=>p.loop&&!p.s.__stopped).map(p=>p.length));
const level=page=>page.evaluate(async()=>{let peak=0;const d=new Float32Array(2048);for(let i=0;i<40;i++){window.__meter.getFloatTimeDomainData(d);for(const v of d)peak=Math.max(peak,Math.abs(v));await new Promise(r=>setTimeout(r,50))}return peak});
async function music(browser,base,seed){
 if(!fs.existsSync(dir+'/audio/music_city.mp3')){console.log('music: no recordings in the package, skipped');return}
 const play=async(change,mood,broken)=>{
  const raw=JSON.parse(seed),p=JSON.parse(raw.player);change(p);
  const s=await open(browser,base+portal,phone,{data:{[KEY]:JSON.stringify({...raw,player:JSON.stringify(p)})}},{lang:'en'}),{page}=s;
  await page.evaluate(()=>{window.__adMode='empty'}); // On a slow machine a stage may end after the ad delay, and nobody here would close the ad.
  if(broken)await page.route('**/audio/music_*.mp3',route=>route.abort());
  await startBattle(page);
  if(broken){await page.waitForTimeout(3000);assert.deepEqual(await looping(page),[],'Broken music must be silence')}
  else for(const now of mood==='city'?['city','tense']:[mood]){
   await page.waitForFunction(length=>(window.__played||[]).some(p=>p.loop&&Math.abs(p.length-length)<.06),tracks[now],{timeout:60000}).catch(()=>{throw Error('No '+now+' music')});
   assert.equal((await looping(page)).length,1,'One track at a time');await page.waitForTimeout(1200);
   const peak=await level(page);assert.ok(peak>.005&&peak<.99,now+': level '+peak);console.log('music',now,'level',peak.toFixed(3),'started',JSON.stringify(await page.evaluate(()=>window.__played.filter(p=>p.loop).map(p=>p.length))));
  }
  // Progress is saved once a wave. A processor slowed 8 to 20 times needs 42 s and more for one, and the battle still goes on.
  const at=await saved(page);await until(page,p=>p.kills>at.kills,150000);
  if(!broken&&mood==='city')for(const [name,length] of Object.entries(tracks)){
   const m=await page.evaluate(async name=>{const c=new OfflineAudioContext(2,44100,44100),b=await c.decodeAudioData(await (await fetch('./audio/music_'+name+'.mp3')).arrayBuffer()),out={length:b.duration,seam:0,usual:0,head:0};
    for(let n=0;n<2;n++){const d=b.getChannelData(n),steps=[];for(let i=1;i<d.length;i+=7)steps.push(Math.abs(d[i]-d[i-1]));steps.sort((a,b)=>a-b);out.usual=Math.max(out.usual,steps[Math.floor(steps.length*.99)]);out.seam=Math.max(out.seam,Math.abs(d[0]-d[d.length-1]));
     let e=0,t=0;for(let i=0;i<2205;i++){e+=d[i]**2;t+=d[d.length-1-i]**2}out.head=Math.max(out.head,Math.sqrt(e/2205));out.tail=Math.max(out.tail||0,Math.sqrt(t/2205))}return out},name);
   console.log('loop',name,JSON.stringify(m));assert.ok(Math.abs(m.length-length)<.06,name+': length');assert.ok(m.seam<=m.usual,name+': click at the seam');assert.ok(m.head>.001&&m.tail>.001,name+': silence at the seam');
  }
  if(broken)s.missing.length=0;await finish(s);
 };
 const done=await Promise.allSettled([play(p=>{p.wave=1},'city'),play(()=>{},'boss'),play(p=>{p.wave=1},'city',true)]);
 for(const r of done)if(r.status==='rejected')throw r.reason;
 console.log('music: three moods, seams, one track at a time, missing files do not stop the game PASS');
}
// Taken from a real first save of this build.
async function strongSave(browser,base){
 const cloud={data:{}},s=await open(browser,base+portal,phone,cloud);await startBattle(s.page);await until(s.page,p=>p.kills>0,60000);
 const raw=JSON.parse((await s.page.evaluate(k=>window.bridge.storage.get([k],false),KEY))[0]),p=JSON.parse(raw.player);await s.context.close();
 delete p.encounter;p.level=60;p.wave=5;for(const item of Object.values(p.equipment))if(item?.stats)for(const k of Object.keys(item.stats))item.stats[k]*=20;
 return JSON.stringify({...raw,player:JSON.stringify(p)});
}
// Bridge without a portal around it, desktop window, reload, a damaged copy and the way out for the player.
async function desktopPlayer(browser,base){
 const s=await open(browser,base,{viewport:{width:1280,height:720},locale:'ru-RU'}),{page}=s;
 const box=await page.locator('.game').boundingBox();assert.ok(box.height>=710&&box.y>=-1&&box.x>=-1,'Game must fill the window');
 // Most guests come from a computer: the battle and the controls stand side by side and nothing covers a control.
 assert.ok(box.width>=1275,'Narrow strip on a wide screen: '+JSON.stringify(box));
 for(const [width,height] of [[1920,1080],[1000,600],[800,450],[1280,720]]){await page.setViewportSize({width,height});await page.waitForTimeout(350);await page.waitForFunction(()=>{const b=document.querySelector('.game').getBoundingClientRect();return b.x>=-1&&b.y>=-1&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1},{},{timeout:15000}).catch(()=>{}); // The assertion below names what is wrong.
  assert.deepEqual(await page.evaluate(()=>{const seen=e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,r}};
   return [...document.querySelectorAll('.game button')].filter(e=>e.offsetParent&&!e.closest('.world-card')).flatMap(e=>{const {x,y,r}=seen(e);
    return r.x>=-1&&r.y>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&e.contains(document.elementFromPoint(x,y))?[]:[(e.className||e.innerText).slice(0,40)+' '+[r.x,r.y,r.right,r.bottom].map(Math.round)]})}),[],'Covered or outside at '+width+'x'+height);
  assert.ok((await page.locator('.game').boundingBox()).height>=Math.min(height,width/1.8)-5,'Small game at '+width+'x'+height)}
 clean(await text(page));await page.screenshot({path:shots+'/desktop.png'});
 await startBattle(page);const before=await until(page,p=>p.kills>0,60000);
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
// The window spots Playgama's QA Tool failed: cut Collect button, pack counts over the name, words broken in the middle.
async function layout(browser,base,locale,[map,shop,ways,dark]){
 const s=await open(browser,base,{viewport:{width:640,height:640},locale}),{page}=s,bad=[],seen={collect:0,counts:0,hero:0};
 for(const [width,height] of [[640,640],[320,568],[390,844],[960,540],[1280,720]]){await page.setViewportSize({width,height});await page.waitForTimeout(300);
  for(const name of [map,shop,ways,dark]){await page.locator('.game button',{hasText:name===dark?map:name}).last().click();await page.waitForTimeout(500);
   if(name===dark){await page.locator('[data-panel] button',{hasText:name}).first().click();await page.waitForTimeout(500)}
   const {out,here}=await page.evaluate(()=>{const box=e=>e.getBoundingClientRect(),panel=document.querySelector('[data-panel]'),out=[],here={collect:0,counts:0,hero:0},range=document.createRange();
    const collect=panel.querySelector('.mine-collection .action');if(collect&&box(collect).height)here.collect++;if(collect&&box(collect).bottom>box(panel.querySelector('.modal-body')).bottom)out.push('cut button');
    const hero=panel.querySelector('.dark-core img');if(hero&&box(hero).height)here.hero++;if(hero&&box(hero).bottom>box(panel.querySelector('.altar-scene')).bottom)out.push('hero over the storage row');
    for(const item of panel.querySelectorAll('.shop-item')){range.selectNodeContents([...item.children].find(e=>e.tagName==='STRONG'));const label=box(range);
     for(const badge of item.querySelectorAll('.shop-item-picture strong')){const b=box(badge);here.counts++;if(b.right>label.left&&b.left<label.right&&b.bottom>label.top+1)out.push('count over '+item.innerText.trim())}}
    const walk=document.createTreeWalker(panel,NodeFilter.SHOW_TEXT);while(walk.nextNode())for(const word of walk.currentNode.data.matchAll(/[\p{L}]{4,}/gu)){range.setStart(walk.currentNode,word.index);range.setEnd(walk.currentNode,word.index+word[0].length);
     if(new Set([...range.getClientRects()].map(r=>Math.round(r.top))).size>1)out.push('broken word '+word[0])}
    return {out,here}});for(const key in here)seen[key]+=here[key];
   bad.push(...out.map(x=>width+'x'+height+' '+name+': '+x));await page.locator('[data-panel] button.close').first().click();await page.waitForTimeout(200)}}
 assert.deepEqual(bad,[]);assert.ok(seen.collect===5&&seen.hero===5&&seen.counts>=5,'Checked windows were empty: '+JSON.stringify(seen));await finish(s);console.log('windows',locale,'at five sizes: nothing cut, overlapped or broken PASS');
}
// An ad often opens the game in a background tab, where nothing is drawn: it must wait for the player. A slow line gets a message, not a dead end.
async function lateStart(browser,base){
 const start=async(prepare)=>{const context=await browser.newContext(phone),page=await context.newPage(),said=[];page.on('console',m=>{if(m.text().includes('did not become ready'))said.push(m.text())});
  await context.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname==='127.0.0.1'?route.continue():u.origin===new URL(cdn).origin?process.env.BRIDGE_FILE?route.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.BRIDGE_FILE)}):route.continue():route.abort()});
  const show=await prepare(page);await page.goto(base,{waitUntil:'commit'});await page.waitForFunction(()=>window.__VVR_SDK_BOOT__?.initialized,{},{timeout:30000,polling:200});await page.waitForTimeout(48000);
  const now=await page.evaluate(()=>({error:window.__VVR_SDK_BOOT__.error,phase:document.querySelector('#vvr-portal-loading').dataset.phase,retry:!!document.querySelector('#vvr-portal-retry')}));
  await show();await ready(page);await startBattle(page);await until(page,p=>p.kills>0,60000);await context.close();return {now,said:said.length}};
 const [background,slow]=await Promise.all([start(async page=>{await page.addInitScript(()=>{let hidden=true;const queue=[],raf=window.requestAnimationFrame.bind(window);Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
   window.requestAnimationFrame=f=>hidden?queue.push(f):raf(f);window.__show=()=>{hidden=false;document.dispatchEvent(new Event('visibilitychange'));for(const f of queue.splice(0))raf(f)}});return ()=>page.evaluate(()=>window.__show())}),
  start(async page=>{let go;const gate=new Promise(resolve=>go=resolve);await page.route('**/assets/index-*.js',route=>gate.then(()=>route.continue()));return go})]);
 assert.deepEqual(background,{now:{error:null,phase:'sdk',retry:false},said:0},'Background tab');assert.deepEqual(slow,{now:{error:null,phase:'late',retry:true},said:1},'Slow line');
 console.log('late start: a background tab waits for the player, a slow line offers a reload, both play afterwards PASS');
}
// A phone with an older browser has none of these. Every press used to throw there, so the game opened and could not be played.
const oldPhone=()=>{for(const [o,k] of [[window,'structuredClone'],[Object,'hasOwn'],[Array.prototype,'at'],[String.prototype,'at'],[Crypto.prototype,'randomUUID'],[AbortSignal,'timeout'],[AbortSignal,'any'],[CanvasRenderingContext2D.prototype,'roundRect'],[Navigator.prototype,'locks'],[window,'reportError'],[window,'requestIdleCallback']])delete o[k]};
async function olderBrowser(browser,base){
 const cloud={data:{}},s=await open(browser,base+portal,phone,cloud,{lang:'en',before:oldPhone}),{page}=s;
 assert.deepEqual(await page.evaluate(()=>[typeof AbortSignal.any,typeof navigator.locks,typeof reportError]),['undefined','undefined','undefined'],'The older browser is not imitated');
 await startBattle(page);await until(page,p=>p.kills>0,60000);
 await page.locator('button.side-menu').click();await page.locator('[data-panel="menu"] button.close').click();
 const at=await saved(page);await page.reload();await ready(page);assert.ok((await saved(page)).kills>=at.kills,'Progress lost on an older browser');await finish(s);
 console.log('older browser: first battle, menu, reload with progress PASS');
}
// Nobody touches anything: the first battle still starts by itself, once the platform lets it. English never depends on a second file.
async function untouched(browser,base){
 assert.deepEqual(fs.readdirSync(dir+'/assets').filter(f=>/^en[.-]/.test(f)),[],'The dictionary is a separate file again');
 const s=await open(browser,base+portal,phone,{data:{}},{lang:'en'}),{page}=s;assert.ok(!/[а-яё]/i.test(await text(page)),'Russian text for an English guest');
 await hide(page,true);await page.waitForTimeout(4500);assert.equal(await page.locator('button.central').getAttribute('aria-pressed'),'false','Started in a hidden tab');await hide(page,false);
 await until(page,p=>p.kills>0,60000);assert.deepEqual(await page.evaluate(()=>window.__ads),[],'Ad at the start');
 // The next launch: a large action, then the fight goes on by itself. A tap at that very moment must not stop it; a later pause stays.
 // The page itself watches every frame and taps, so a slow machine cannot miss the moment.
 const state=()=>page.evaluate(()=>({running:document.querySelector('button.central').getAttribute('aria-pressed')==='true',big:!!document.querySelector('.battle-status.first-start:not(.wear-finds)'),panel:!!document.querySelector('[role=dialog]')}));
 await page.addInitScript(()=>{window.__big=false;const look=()=>{const line=document.querySelector('.battle-row .battle-status'),axes=document.querySelector('button.central');if(axes?.getAttribute('aria-pressed')==='true'){window.__tapped=true;line.click();return}
  if(line?.matches('.first-start:not(.wear-finds)'))window.__big=true;requestAnimationFrame(look)};requestAnimationFrame(look)});
 await page.reload();await ready(page);await page.waitForFunction(()=>window.__tapped,{},{timeout:20000});await page.waitForTimeout(500);
 assert.equal(await page.evaluate(()=>window.__big),true,'A returning guest sees no large action');assert.deepEqual(await state(),{running:true,big:false,panel:false},'The late tap stopped the battle');
 await page.waitForTimeout(1500);await page.locator('button.central').tap();await page.waitForTimeout(5000);const own=await state();assert.ok(!own.running&&own.big,'Own pause was not kept');
 await finish(s);
 console.log('untouched: a hidden tab waits, then the first battle starts and is won without a tap; the next launch goes on by itself, own pause kept PASS');
}
// The platform refuses to read the save. One refusal is retried and nobody notices; when it never answers the guest still plays,
// is told that this visit is not saved, and the copy in the cloud stays byte for byte.
async function savesRefused(browser,base,seed){
 const once={data:{[KEY]:seed},refuse:1},a=await open(browser,base+portal,phone,once);
 assert.equal((await saved(a.page)).level,60,'One refusal must not lose the hero');assert.equal(await a.page.locator('#vvr-portal-unsaved').count(),0);await finish(a);
 const cloud={data:{[KEY]:seed},refuse:1e9},s=await open(browser,base+portal,{...phone,viewport:{width:320,height:568}},cloud,{lang:'ru'}),{page}=s;
 const note=page.locator('#vvr-portal-unsaved');await note.waitFor();assert.match(await note.innerText(),/не сохранится/);await page.screenshot({path:shots+'/saves-refused.png'});
 const box=await note.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=320,'Note outside the screen');
 await note.locator('button').last().click();assert.equal(await note.count(),0);
 await startBattle(page);await page.waitForTimeout(8000);
 assert.ok((await audio(page)).includes('running'),'The battle does not run');await hide(page,true);await page.waitForTimeout(500);await hide(page,false);
 assert.equal(cloud.writes||0,0,'A visit without a read save wrote to the cloud');assert.equal(cloud.data[KEY],seed);
 cloud.refuse=0;await page.reload();await ready(page);assert.equal((await saved(page)).level,60,'The earlier hero did not come back');assert.equal(await note.count(),0);await finish(s);
 console.log('saves refused: one refusal retried, a full refusal lets play without writing, the earlier hero returns PASS');
}
server.listen(0,'127.0.0.1',async()=>{const base='http://127.0.0.1:'+server.address().port+'/';const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{const done=await Promise.allSettled([newGuest(browser,base),untouched(browser,base),olderBrowser(browser,base),lateStart(browser,base),startOrder(browser,base),desktopPlayer(browser,base),layout(browser,base,'ru-RU',['Карта','Магазин','Приключения','Тёмная энергия']),layout(browser,base,'en-US',['Map','Shop','Adventures','Dark energy'])]); // Fourteen games at once starve a CI machine: the prepared hero's battles follow as a second group.
  done.push(...await Promise.allSettled([strongSave(browser,base).then(async seed=>{const all=await Promise.allSettled([...['show','empty','throw'].map(mode=>adOutcome(browser,base,seed,mode)),music(browser,base,seed),savesRefused(browser,base,seed)]);for(const r of all)if(r.status==='rejected')throw r.reason})]));for(const r of done)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}}
 finally{await browser.close();server.close()}});
