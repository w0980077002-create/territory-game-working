// Clean itch.io package inside a page of that site. No real itch.io request: every address is served from the built folder.
// itch.io adds its own small script to a game page; a double of it proves the package does not block it.
const startBattle=require('./start-battle.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=path.resolve('.tmp/portal-player/itchio'),shots=path.resolve('.tmp/itch-player-shots');fs.mkdirSync(shots,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.mp3':'audio/mpeg'};
const game='https://html-classic.itch.zone/html/1/',host='https://studio.itch.io/viking-vs-rome',own='https://static.itch.io/htmlgame.js',KEY='lootborn-portal-release-v1:itchio';
async function visit(browser,width,height,locale,forbid){
 const tag=width+'x'+height+'-'+locale+(forbid?'-storage-forbidden':''),phone=width<500,errors=[],outside=[],ru=locale==='ru-RU';
 const context=await browser.newContext({viewport:{width,height},locale,isMobile:phone,hasTouch:phone});
 await context.route('**/*',route=>{const u=new URL(route.request().url());
  if(u.href===host)return route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style><iframe allow="autoplay; fullscreen" src="${game}index.html"></iframe>`});
  if(u.href.startsWith(game)){const f=path.join(dir,u.pathname.slice('/html/1/'.length));if(!fs.existsSync(f)){errors.push('missing '+u.pathname);return route.fulfill({status:404,body:''})}
   const body=fs.readFileSync(f);return route.fulfill({contentType:types[path.extname(f)]??'application/octet-stream',body:f.endsWith('index.html')?String(body).replace('</body>',`<script src="${own}"></script></body>`):body})}
  if(u.href===own)return route.fulfill({contentType:'text/javascript',body:'window.__itchOwn=1'});
  if(u.pathname==='/favicon.ico')return route.fulfill({status:404,body:''});if(u.protocol==='data:'||u.protocol==='blob:')return route.continue();outside.push(u.origin);return route.abort()});
 if(forbid)await context.addInitScript(()=>{for(const k of ['localStorage','sessionStorage'])Object.defineProperty(window,k,{configurable:true,get(){throw new DOMException('Access is denied for this document.','SecurityError')}})});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const open=async()=>{await page.goto(host);const frame=await (await page.waitForSelector('iframe')).contentFrame();
  await frame.waitForFunction(()=>document.querySelector('#vvr-portal-loading')?.hidden&&!document.querySelector('#root').inert,{},{timeout:60000});return frame};
 let frame=await open();
 assert.equal(await frame.evaluate(()=>innerWidth),width);assert.equal(await frame.evaluate(()=>window.__itchOwn),1,tag+": itch.io's own script was blocked");
 const note=frame.locator('#vvr-portal-unsaved');assert.equal(await note.count(),forbid?1:0,tag+': unsaved visit and its note');if(forbid)await note.locator('button').last().click();
 const kills=()=>frame.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null')?.kills??0,KEY);
 await startBattle(frame);await frame.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'null')?.kills>0,KEY,{timeout:90000});
 await page.screenshot({path:shots+'/'+tag+'.png'});
 const seen=await frame.evaluate(()=>({text:document.body.innerText,title:document.title,hook:typeof window.__VVR_PORTAL_TEST__,over:document.documentElement.scrollWidth>innerWidth+1,links:[...document.querySelectorAll('a[href]')].filter(a=>/^https?:/.test(a.href)).length}));
 assert.equal(/[а-яё]/i.test(seen.text),ru,tag+': language');assert.ok(!/\bQA\b|TEST ONLY|Telegram|USDT|\bTON\b/i.test(seen.text+seen.title),tag+': QA label or another platform');
 assert.equal(seen.title,'VIKING VS ROME');assert.equal(seen.hook,'undefined');assert.equal(seen.over,false,tag+': page scrolls');assert.equal(seen.links,0,tag+': external link');
 if(!forbid){const before=await kills();frame=await open();assert.ok(await kills()>=before,tag+': progress after reopening')}
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);await context.close();console.log('itch.io player',tag,'start, battle',forbid?'memory visit':'progress kept','PASS');
}
(async()=>{const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{const done=await Promise.allSettled([visit(browser,390,844,'en-US'),visit(browser,320,568,'ru-RU'),visit(browser,390,844,'en-US',true)]);done.push(...await Promise.allSettled([visit(browser,960,640,'en-US'),visit(browser,844,390,'ru-RU')]));
  for(const r of done)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}}
 finally{await browser.close()}})();
