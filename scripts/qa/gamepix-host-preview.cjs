// GamePix HOST-PREVIEW package inside a page that stands for the GamePix Player.
// The official SDK runs unmodified. The Player itself cannot be reproduced here, so a double written after the public SDK v3 guide
// answers two things only: ad outcomes (pause handlers, then resume handlers, then the Promise) and the saved storage of a returning guest.
// It proves our side of the contract. It is not the real GamePix Preview.
const startBattle=require('./start-battle.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
// VVR_PORTAL_MODE=player checks the clean package for players the same way.
const clean=process.env.VVR_PORTAL_MODE==='player';
const dir=path.resolve(clean?'.tmp/portal-player/gamepix':'.tmp/portal-gamepix-host-preview/gamepix'),shots=path.resolve(clean?'.tmp/gamepix-upload-shots':'.tmp/gamepix-host-preview-shots');fs.mkdirSync(shots,{recursive:true});
const sdkUrl='https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',KEY=clean?'lootborn-portal-release-v1:gamepix':'lootborn-gamepix-host-preview-v1:gamepix';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg','.txt':'text/plain'};
const progress=fs.readFileSync('.tmp/qa/gamepix-progress.json','utf8'); // npx tsx scripts/qa/gamepix-progress-fixture.ts
const player='https://www.gamepix.com/preview',game='https://games.gamepix.com/vvr/index.html';
// Served in front of the package's own loader: after the SDK, before the game reads anything.
const double=`(()=>{const g=window.GamePix;if(!g||window.__double)return;window.__double=true;const hooks={pause:[],resume:[]},state=window.__gpx={asks:[],log:[],mode:'show',hooks,fire:n=>{state.log.push(n);for(const f of [...hooks[n]])f()}};
const seed=window.__seed;if(seed)try{for(const k in seed)localStorage.setItem(k,seed[k])}catch{/* storage forbidden */}
window.GamePix={...g,lifecycle:{loading:n=>g.lifecycle.loading(n),loaded:async()=>{state.log.push('loaded');return g.lifecycle.loaded()},gameStart:()=>{state.log.push('gameStart');return g.lifecycle.gameStart()}},
events:{on(n,f){hooks[n]&&hooks[n].push(f);return g.events.on(n,f)},off:(n,f)=>g.events.off(n,f)},
ads:{interstitial:async()=>{state.asks.push({at:Date.now(),loaded:state.log.includes('loaded')});if(state.mode==='reject')throw Error('refused');state.fire('pause');
 if(state.mode==='show')await new Promise(r=>state.close=r);else await new Promise(r=>setTimeout(r,250));state.fire('resume');return {success:state.mode==='show'}}}}})();\n`;
async function open(browser,{width=640,height=480,seed,url=game,outer=player,mode,lang='en-US',phone,forbid}={}){
 const context=await browser.newContext({viewport:{width:Math.max(width,320),height:Math.max(height,320)},locale:lang,...(phone?{isMobile:true,hasTouch:true}:{})}),errors=[],outside=[],missing=[],asked=[];
 await context.route('**/*',route=>{const u=new URL(route.request().url());
  if(u.href===sdkUrl)return process.env.GAMEPIX_SDK_FILE?route.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.GAMEPIX_SDK_FILE)}):route.continue();
  if(outer&&u.href===outer)return route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>body{margin:0}iframe{border:0;display:block;width:100vw;height:100vh}</style><script>window.__sent=[];addEventListener('message',e=>__sent.push(e.data))</script><iframe src="${url}"></iframe>`});
  const own=new URL(url);
  if(u.origin===own.origin){const base=own.pathname.slice(0,own.pathname.lastIndexOf('/')+1),f=path.join(dir,decodeURIComponent(u.pathname.slice(base.length))||'index.html');asked.push(u.pathname);
   if(!u.pathname.startsWith(base)||!f.startsWith(dir+path.sep)||!fs.existsSync(f)){if(u.pathname!=='/favicon.ico')missing.push(u.href);return route.fulfill({status:404,body:''})}
   const body=fs.readFileSync(f);return route.fulfill({contentType:types[path.extname(f)]??'application/octet-stream',body:path.basename(f)==='vvr-sdk-bootstrap.js'?double+body:body})}
  outside.push(u.origin);return route.abort()});
 await context.addInitScript(({seed})=>{window.__seed=seed;window.__audio=[];window.__synth=0;const C=window.AudioContext;window.AudioContext=class extends C{constructor(...a){super(...a);window.__audio.push(this)}createOscillator(){window.__synth++;return super.createOscillator()}}},{seed});
 if(forbid)await context.addInitScript(()=>{for(const k of ['localStorage','sessionStorage'])Object.defineProperty(window,k,{configurable:true,get(){throw new DOMException('Access is denied for this document.','SecurityError')}})});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(outer??url);
 const frame=outer?await (await page.waitForSelector('iframe')).contentFrame():page.mainFrame();
 if(mode)await frame.waitForFunction(()=>window.__gpx,{},{timeout:30000}).then(()=>frame.evaluate(m=>{window.__gpx.mode=m},mode));
 return {context,page,frame,errors,outside,missing,asked};
}
const ready=f=>f.waitForFunction(()=>{const b=window.__VVR_SDK_BOOT__;if(b?.error)throw Error(b.error);return b?.events.includes('loaded')&&document.querySelector('#vvr-portal-loading')?.hidden&&!document.querySelector('#root').inert},{},{timeout:60000});
const save=f=>f.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),KEY);
async function until(s,check,ms,what){const end=Date.now()+ms;for(;;){const p=await save(s.frame);if(p&&check(p))return p;if(Date.now()>end)throw Error(what+': '+JSON.stringify(p&&{stage:p.stage,wave:p.wave,kills:p.kills}));await s.page.waitForTimeout(500)}}
const held=f=>f.evaluate(()=>document.querySelector('#root').inert),audio=f=>f.evaluate(()=>window.__audio.map(c=>c.state)),asks=f=>f.evaluate(()=>window.__gpx.asks);
const hide=(f,hidden)=>f.evaluate(hidden=>{if(hidden)Object.defineProperty(document,'hidden',{configurable:true,value:true});else delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))},hidden);
const tap=async f=>startBattle(f);
// What the Player received: the SDK sends the whole storage of the game under its path.
const sent=page=>page.evaluate(()=>{const m=window.__sent.filter(x=>x&&x.type==='UPDATE_LOCALSTORAGE').at(-1);return m?JSON.parse(JSON.parse(m.object).value):null});
// A message the real Player sends to the real SDK, and what the SDK reported back about our integration.
const tell=(s,type)=>s.page.evaluate(type=>document.querySelector('iframe').contentWindow.postMessage({type},'*'),type);
const reports=page=>page.evaluate(()=>(window.__sent||[]).filter(x=>x&&(x.type==='WARNING'||x.type==='ERROR')).map(x=>x.code+' '+x.label+' '+(x.method||'')));
const silent=async s=>{await s.page.waitForTimeout(700);return (await audio(s.frame)).every(x=>x!=='running')};
async function finish(s){assert.deepEqual(await reports(s.page),[],'The SDK complained');assert.equal(await s.frame.evaluate(()=>window.__synth),0,'Synthesized sound');assert.deepEqual(s.errors,[]);assert.deepEqual(s.missing,[]);assert.deepEqual(s.outside,[],'Unexpected external hosts');await s.context.close()}
// The package opens only in GamePix; also when its files come from a CDN under another name.
async function fence(browser){
 if(clean){
  // Publishers show GamePix games on their own sites, so the package has no host fence; no label of ours may be seen there.
  const s=await open(browser,{outer:'https://example.org/page',url:'https://cdn.example.net/files/42/index.html'});await ready(s.frame);
  assert.equal(await s.frame.title(),'VIKING VS ROME');assert.ok(!/preview|\bQA\b|test only/i.test(await s.frame.evaluate(()=>document.body.innerText)),'A label of ours');
  assert.equal(await s.frame.evaluate(()=>'__VVR_PORTAL_TEST__' in window),false);await finish(s);console.log("clean package: opens on a publisher's page, no label of ours PASS");return;
 }
 for(const o of [{outer:null},{outer:'https://example.org/page',url:'https://example.net/vvr/index.html'},{outer:'https://gamepix.com.example.org/x',url:'https://fakegamepix.com/vvr/index.html'},{url:game+'?hero=admin'}]){
  const s=await open(browser,o);await s.frame.waitForFunction(()=>window.__VVR_SDK_BOOT__?.error,{},{timeout:20000});await s.page.waitForTimeout(300);
  assert.ok(!s.asked.some(p=>/\/(art|audio)\/|\/assets\/index-[^/]+\.js$/.test(p)),'Game loaded outside GamePix');await s.context.close();
 }
 const s=await open(browser,{url:'https://cdn.example.net/files/42/index.html'});await ready(s.frame);await finish(s);
 console.log('fence: opens only inside a GamePix page PASS');
}
// A new guest plays the first stage for as long as it takes: progress is written, one ad is asked, battle and sound stop under it.
async function newGuest(browser){
 const s=await open(browser,{lang:'de-DE'}),{page,frame}=s;await ready(frame);
 const text=await frame.evaluate(()=>document.body.innerText);assert.ok(!/[а-яё]/i.test(text),'Russian text for another language');assert.ok(!/Telegram|Playgama|USDT|\bTON\b/i.test(text),text);
 assert.equal(await frame.evaluate(()=>[...document.querySelectorAll('a[href]')].filter(a=>/^https?:/.test(a.href)).length),0,'External link');
 await tap(frame);await until(s,p=>p.kills>0,90000,'No first victory');assert.ok((await audio(frame)).includes('running'),'No sound for a new guest');assert.deepEqual(await asks(frame),[],'Ad at the start');
 await page.screenshot({path:shots+'/first-battle-640x480.png'});
 await frame.evaluate(()=>{window.__holds=[];const root=document.querySelector('#root');new MutationObserver(()=>window.__holds.push(root.inert)).observe(root,{attributes:true,attributeFilter:['inert']})});
 await frame.waitForFunction(()=>window.__gpx.asks.length===1,{},{timeout:240000});const at=await save(frame);
 assert.ok(at.stage>=2,'Ad before the finished stage was saved');assert.equal((await asks(frame))[0].loaded,true);assert.equal(await held(frame),true);
 await page.waitForTimeout(600);assert.ok((await audio(frame)).every(x=>x!=='running'),'Sound under the ad');await page.waitForTimeout(2000);assert.equal((await save(frame)).kills,at.kills,'Battle under the ad');
 await hide(frame,true);await frame.evaluate(()=>window.__gpx.close());await page.waitForTimeout(400);assert.equal(await held(frame),true,'A closed ad must not wake a hidden page');
 await hide(frame,false);assert.equal(await held(frame),false);assert.deepEqual(await frame.evaluate(()=>window.__holds.filter((x,i,a)=>x!==a[i-1])),[true,false],'One pause, one resume');
 await frame.waitForFunction(()=>window.__audio.some(c=>c.state==='running'),{},{timeout:5000});const next=await until(s,p=>p.kills>at.kills,90000,'Battle did not go on');
 assert.equal((await asks(frame)).length,1,'Second request');assert.deepEqual((await frame.evaluate(()=>window.__gpx.log)).filter(x=>x!=='pause'&&x!=='resume'),['loaded','gameStart']);
 assert.ok((await page.evaluate(()=>window.__sent.map(x=>JSON.stringify(x)))).some(x=>/level_complete/.test(x)),'The Player did not hear about the finished stage');
 const cloud=await sent(page);assert.ok(JSON.parse(cloud[KEY]).stage>=2,'The Player did not receive the progress');assert.ok(Object.keys(cloud).every(k=>/gamepix/.test(k)||/^vvr|^lootborn/.test(k)),Object.keys(cloud).join());
 await finish(s);
 // The same guest comes back on a clean device: the SDK hands over what the Player kept.
 const back=await open(browser,{seed:cloud,phone:true,width:390,height:844});await ready(back.frame);const p=await save(back.frame);
 assert.ok(p.stage>=2&&p.kills>=JSON.parse(cloud[KEY]).kills,'Progress lost after reopening');await tap(back.frame);await until(back,x=>x.kills>p.kills,90000,'No battle after reopening');
 assert.deepEqual(await asks(back.frame),[],'Ad on restoring');await finish(back);
 console.log('new guest: stage',next.stage,', progress sent to the Player, one natural request, battle and sound frozen and back once, reopened guest keeps stage',p.stage,'PASS');
}
// No ad or a refused one never stops the battle, quick stages do not ask in a row, the player's own mute stays.
async function outcome(browser,raw,mode){
 const all=p=>p.inventory.length+(p.pendingLoot?.length??0),given=JSON.parse(raw),s=await open(browser,{seed:{[KEY]:raw},mode}),{frame,page}=s;await ready(frame);const first=await save(frame),items=all(first);assert.equal(items,all(given),'Large save was cut');assert.ok(first.stage>=given.stage&&first.level>=given.level);
 if(mode==='nofill'){await frame.locator('button.side-menu').click();await frame.locator('[data-panel="menu"] .menu-settings button').first().click();await frame.locator('[data-panel="menu"] button.close').click()}
 await tap(frame);await frame.waitForFunction(()=>window.__gpx.asks.length===1,{},{timeout:120000});await page.waitForTimeout(700);assert.equal(await held(frame),false,mode+' stopped the game');
 const at=await save(frame);await until(s,p=>p.kills>at.kills,60000,mode+': battle stopped');
 await until(s,p=>p.stage>at.stage,150000,mode+': no next stage');const times=(await asks(frame)).map(a=>a.at);for(let i=1;i<times.length;i++)assert.ok(times[i]-times[i-1]>=60000,'Requests in a row');
 if(mode==='nofill'){assert.equal((await save(frame)).sound,false);assert.ok((await audio(frame)).every(x=>x!=='running'),'The ad cycle turned a muted game on');await tell(s,'soundOff');await tell(s,'soundOn');assert.ok(await silent(s),'The Player turned a muted game on')}
 const kept=await save(frame);assert.ok(all(kept)>=items,'Items lost');const cloud=await sent(page),bytes=Buffer.byteLength(cloud[KEY]);await finish(s);
 const back=await open(browser,{seed:cloud});await ready(back.frame);const p=await save(back.frame);assert.ok(p.stage>=JSON.parse(cloud[KEY]).stage&&all(p)>=items,'Large save lost after reopening');await back.context.close();
 console.log('ad',mode,': battle goes on, requests',times.length,', save',bytes,'bytes PASS');
}
async function sizes(browser){
 const s=await open(browser,{}),{page,frame}=s;await ready(frame);
 for(const [width,height] of [[640,480],[390,844],[844,390],[320,568],[768,1024],[1280,720]]){await page.setViewportSize({width,height});await frame.waitForFunction(w=>innerWidth===w,width);await page.waitForTimeout(350);
  const g=await frame.evaluate(()=>{const b=document.querySelector('button.central').getBoundingClientRect(),q=document.querySelector('.game').getBoundingClientRect(),d=document.documentElement;return {in:q.width>0&&q.right<=innerWidth+1&&q.bottom<=innerHeight+1&&d.scrollWidth<=innerWidth+1&&d.scrollHeight<=innerHeight+1,hit:document.querySelector('button.central').contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}});
  assert.deepEqual(g,{in:true,hit:true},width+'x'+height);await page.screenshot({path:shots+'/'+width+'x'+height+'.png'})}
 await tap(frame);await until(s,p=>p.kills>0,90000,'No battle');await frame.evaluate(()=>window.__gpx.fire('pause'));await frame.evaluate(()=>window.__gpx.fire('pause'));assert.equal(await held(frame),true);
 await frame.evaluate(()=>window.__gpx.fire('resume'));assert.equal(await held(frame),false);
 // The Player's sound button silences the game, not the battle, and an ad in between does not switch it back on.
 await frame.waitForFunction(()=>window.__audio.some(c=>c.state==='running'),{},{timeout:5000});await tell(s,'soundOff');assert.ok(await silent(s),'Sound after the Player switched it off');
 const muted=await save(frame);assert.equal(muted.sound,true,'The Player changed the setting of the game');await until(s,p=>p.kills>muted.kills,90000,'Battle stopped with the sound');
 await frame.evaluate(()=>window.__gpx.fire('pause'));await frame.evaluate(()=>window.__gpx.fire('resume'));assert.ok(await silent(s),'A pause switched the sound on');
 await tell(s,'soundOn');await frame.waitForFunction(()=>window.__audio.some(c=>c.state==='running'),{},{timeout:5000});await finish(s);
 console.log('six sizes, Player pause, resume and sound button PASS');
}
// The game is open twice: one writer only. The second one waits, says why and keeps the victory until the first is closed.
async function twoTabs(browser){
 const s=await open(browser,{seed:{[KEY]:progress},mode:'nofill',width:320,height:568});await ready(s.frame);
 const page=await s.context.newPage();page.on('pageerror',e=>s.errors.push(e.message));await page.goto(player);const frame=await (await page.waitForSelector('iframe')).contentFrame(),second={...s,page,frame};await ready(frame);
 const before=await save(frame);await tap(frame);await frame.waitForFunction(()=>/close the other game tab/i.test(document.body.innerText),{},{timeout:90000});await page.screenshot({path:shots+'/two-tabs-320x568.png'});
 assert.equal((await save(frame)).kills,before.kills,'Two tabs wrote the same save');await s.page.close();await page.waitForTimeout(1000);await tap(frame);
 const after=await until(second,p=>p.kills>before.kills,60000,'The kept victory was lost');assert.ok(after.stage>=before.stage&&after.level>=before.level);await finish(second);
 console.log('two tabs: one writer, a plain hint, the victory is kept PASS');
}
// The browser forbids storage to an embedded game: it still opens and plays, says so, and what the Player kept is not replaced.
async function forbidden(browser){
 const s=await open(browser,{seed:{[KEY]:progress},forbid:true,phone:true,width:390,height:844}),{page,frame}=s;await ready(frame);
 const own=await frame.evaluate(()=>window.__VVR_SDK_BOOT__.unsaved===true),note=frame.locator('#vvr-portal-unsaved');assert.equal(await note.count(),own?1:0,'Unsaved visit without a note');
 if(own){await page.screenshot({path:shots+'/storage-forbidden.png'});await note.locator('button').last().click()}
 const start=(await save(frame))?.kills??0;await tap(frame);await until(s,p=>p.kills>start,90000,'No battle without storage');
 const cloud=await sent(page);if(own)assert.ok(!cloud||!(KEY in cloud),'An unsaved visit reached the Player');else assert.ok(JSON.parse(cloud[KEY]).level>=JSON.parse(progress).level,'The Player copy went back');
 await finish(s);console.log('storage forbidden by the browser:',own?'plays with an open note, nothing sent to the Player':'the SDK keeps the progress itself','PASS');
}
(async()=>{const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{const done=await Promise.allSettled([fence(browser),newGuest(browser),forbidden(browser),sizes(browser),twoTabs(browser),...['nofill','reject'].map(m=>outcome(browser,progress,m))]);
  for(const r of done)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}}
 finally{await browser.close()}})();
