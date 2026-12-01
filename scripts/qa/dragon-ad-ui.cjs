// The reward dragon with ads ready at 320/360/390/430 px against a preview build and a mocked vvr-community, with a
// Monetag SDK stub that draws its own ad layer in the page (as the real SDK does) and settles show() only when the
// player closes that layer. Checks: the ad layer is visible and can be closed (no window of ours above it), the
// reward comes once from the server receipt, a stalled SDK frees the game without a restart, and the next tap works.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const initData='user='+encodeURIComponent(JSON.stringify({id:92014,first_name:'Александр'}));
const sdk=`window.show_12389375=function(o){
 if(window.__stall)return new Promise(()=>{});
 return new Promise((resolve,reject)=>{
  const layer=document.createElement('div');layer.id='monetag-layer';
  layer.style.cssText='position:fixed;inset:0;z-index:2147483000;background:#000c;display:grid;place-items:center';
  const close=document.createElement('button');close.textContent='Закрыть рекламу';close.style.cssText='padding:20px;font-size:20px';
  close.onclick=()=>{layer.remove();window.__shown=(window.__shown||0)+1;resolve()};
  layer.append(close);document.body.append(layer);
 });
}`;

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
   const key='dragonad'+width,saveKey='lootborn-codex-v1:test:'+key;
   const seed=require('./ui-fixture.cjs')(34);seed.reducedMotion=false;
   const receipts=[],pending={};let n=0,used=0;
   await context.route('https://telegram.org/**',route=>route.abort());
   await context.route('https://libtl.com/**',route=>route.fulfill({contentType:'text/javascript',body:sdk}));
   await context.addInitScript(({initData,saveKey,seed})=>{
    window.Telegram={WebApp:{initData,ready(){},expand(){}}};
    window.__vvrAdShowTimeoutMs=4000;  // the test hook shortens the stalled-SDK guard
    if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
   },{initData,saveKey,seed});
   await context.route(endpoint,async route=>{
    const request=route.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const {action,body}=request.postDataJSON();
    let data={};
    if(action==='login')data={token:'dragon-session'};
    if(action==='assortment')data={open:false,adsReady:true,adTokens:0,owned:[],offers:[]};
    if(action==='rewarded_ad'){
     if(used>=2)data={status:'limit'};
     else{const attempt=`00000000-0000-4000-8000-${String(++n).padStart(12,'0')}`;pending[attempt]=body.place;data={status:'ok',attempt,zone:'12389375',sdk:'https://libtl.com/sdk.js'};}
    }
    if(action==='rewarded_done'){const place=pending[body.attempt];if(place){delete pending[body.attempt];used++;receipts.push({attempt:body.attempt,day:'2026-12-01',place,n:used});data={status:'given'}}else data={status:'unknown'}}
    if(action==='rewarded_claims')data={status:'ok',receipts,left:{dragon:2-used}};
    await route.fulfill({json:data,headers});
   });
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(site+'?hero='+key);
   await page.waitForFunction(()=>window.__lootborn);
   const fly=()=>page.evaluate(()=>window.dispatchEvent(new CustomEvent('vvr:dragon-test',{detail:{tappable:true}})));
   const tapDragon=async()=>{await page.locator('.ad-dragon').waitFor();const b=await page.locator('.ad-dragon').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
    const hit=await page.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y);return e?.closest('.ad-dragon')?'dragon':[e?.tagName,e?.className,e?.parentElement?.className,e?.textContent?.slice(0,40)].join(' | ')},[x,y]);
    if(hit!=='dragon')console.log('  tap target over the dragon:',hit);
    await page.touchscreen.tap(x,y)};
   const offer=page.getByRole('dialog',{name:'Дракон с подарком'});
   const gold=()=>page.evaluate(()=>window.__lootborn.useGame.getState().p.gold);
   // 1. A watched ad: our window closes, the ad layer is on top and can be closed, the reward comes once.
   const g0=await gold();
   await fly();await page.waitForTimeout(3300);await tapDragon();
   await offer.getByRole('button',{name:'Смотреть рекламу'}).tap();
   await page.locator('#monetag-layer button').click({timeout:10000});  // fails if a window of ours makes the ad inert
   await page.getByRole('dialog',{name:'Награда за просмотр'}).waitFor({timeout:20000});
   await page.getByRole('dialog',{name:'Награда за просмотр'}).getByRole('button',{name:'Забрать'}).tap();
   assert.equal(await gold(),g0+150,'dragon reward once');
   assert.equal(await page.locator('dialog[open]').count(),0);
   // 2. A stalled SDK (show() never settles): the game frees itself and explains; nothing is granted.
   await page.evaluate(()=>{window.__stall=true});
   await fly();await page.waitForTimeout(3300);await tapDragon();
   await offer.getByRole('button',{name:'Смотреть рекламу'}).tap();
   await page.getByText(/Реклама не ответила/).waitFor({timeout:15000});
   assert.equal(await page.locator('dialog[open]').count(),0,'nothing left blocking the game');
   await page.locator('.hud-mail').tap();  // the game answers touches
   await page.locator('[data-panel="mail"]').waitFor();
   await page.evaluate(()=>window.__lootborn.useGame.getState().open(null));
   assert.equal(await gold(),g0+150,'nothing granted for a stalled show');
   // 3. The next tap works again (the one-view lock was released).
   await page.evaluate(()=>{window.__stall=false});
   await page.locator('.toast').waitFor({state:'detached',timeout:20000}).catch(()=>{});
   await fly();await page.waitForTimeout(3300);await tapDragon();
   await offer.getByRole('button',{name:'Смотреть рекламу'}).tap();
   await page.locator('#monetag-layer button').click({timeout:10000});
   await page.getByRole('dialog',{name:'Награда за просмотр'}).waitFor({timeout:20000});
   assert.equal(receipts.length,2);
   assert.deepEqual(errors,[]);
   console.log(`${width} px: watched ad closes over the game, stalled SDK frees the game, next tap works`);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
