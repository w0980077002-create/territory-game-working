// The Android loss of 3 Dec: Telegram's invoice callback said «cancelled», the player closed the Mini App seconds later and
// the queued checkout event never left the phone (analytics went out only every 20 s). A signed Telegram player (the real
// sender, not a ?hero= profile) opens Наборы, cancels the invoice and closes the app: exactly one checkout must reach
// vvr-community for the order, within a second of the callback or with keepalive as the page goes away. No real payment.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const order='cc557d8f-edd2-4b8f-b53c-1c3b08df778c';
const user={id:92031,first_name:'Сигрид'};
const initData='user='+encodeURIComponent(JSON.stringify(user))+'&auth_date=1796000000&hash='+'a'.repeat(64);

async function run(browser,closeAfter){
 const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
 const tracked=[],invoices=[];let callbackAt=0;
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.addInitScript(({initData,seed,key})=>{
  window.Telegram={WebApp:{initData,initDataUnsafe:{},ready(){},expand(){},
   openInvoice(link,done){setTimeout(()=>{window.__callbackAt=Date.now();done('cancelled')},300)}}};
  // How each analytics request leaves the page: keepalive is what survives Telegram destroying the WebView.
  window.__trackFetches=[];
  const fetch0=window.fetch.bind(window);
  window.fetch=(url,init)=>{const body=String(init?.body??'');
   if(body.includes('"action":"track"'))window.__trackFetches.push({keepalive:!!init?.keepalive,hidden:document.hidden,checkout:body.includes('"checkout"')});
   return fetch0(url,init)};
  localStorage.setItem('vvr-lang','ru');
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(seed));
 },{initData,seed:require('./ui-fixture.cjs')(34),key:'lootborn-codex-v1:telegram:92031'});
 await context.route(endpoint,async route=>{
  const request=route.request();
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
  if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
  const {action,body}=request.postDataJSON();
  let data={};
  if(action==='login')data={token:'delivery-session'};
  if(action==='track')tracked.push({at:Date.now(),events:body.events});
  if(action==='assortment')data={open:true,adsReady:false,adTokens:0,owned:[],vipUntil:null,season:null,offers:[],stage:34,funds:[],
   caps:{seals:0,shards:0,maxSeals:200,maxShards:800},bundles:[{sku:'bundle-w-forge',stars:500,available:true}]};
  if(action==='assortment_invoice'){invoices.push(body.sku);data={status:'ok',link:'https://t.me/$stub',order};}
  if(action==='stars_offers')data={open:true,admin:false,balance:0,offers:[]};
  if(action==='mail_inbox')data=[];
  await route.fulfill({json:data,headers});
 });
 const page=await context.newPage();
 await page.goto(site);
 await page.waitForFunction(()=>document.querySelector('[data-panel], .hud, #root *'),null,{timeout:30000});
 // Let the first 3-second batch (enter) go, as on the phone.
 await page.waitForTimeout(4000);
 await page.getByRole('button',{name:'Магазин',exact:true}).first().tap();
 await page.locator('[data-panel="shop"]').waitFor({timeout:15000});
 await page.getByRole('button',{name:'Донат',exact:true}).first().tap();
 await page.getByRole('region',{name:'Telegram Stars'}).getByRole('button',{name:'Наборы',exact:true}).tap();
 const buy=page.locator('[data-sku="bundle-w-forge"] .bundle-buy');
 await buy.waitFor({timeout:15000});
 await buy.tap();
 await page.waitForFunction(()=>window.__callbackAt,null,{timeout:10000});
 callbackAt=await page.evaluate(()=>window.__callbackAt);
 await page.waitForTimeout(closeAfter);
 // The player closes the Mini App: Telegram hides the WebView (visibilitychange) and destroys it 50 ms later.
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});
  document.dispatchEvent(new Event('visibilitychange'))});
 await page.waitForTimeout(50);
 const fetches=await page.evaluate(()=>window.__trackFetches);
 await page.close({runBeforeUnload:true});
 await new Promise(r=>setTimeout(r,1500));
 await context.close();
 const checkouts=tracked.flatMap(t=>t.events.map(e=>({...e,at:t.at}))).filter(e=>e.kind==='checkout');
 assert.deepEqual(invoices,['bundle-w-forge']);
 assert.equal(checkouts.length,1,`exactly one checkout reached the server (closed ${closeAfter} ms after the callback): ${JSON.stringify(tracked)}`);
 assert.deepEqual((({sku,order,result})=>({sku,order,result}))(checkouts[0]),{sku:'bundle-w-forge',order,result:'cancelled'});
 const carrier=fetches.filter(f=>f.checkout);
 assert.equal(carrier.length,1,JSON.stringify(fetches));
 if(closeAfter>=1500)assert.ok(checkouts[0].at-callbackAt<=1500&&!carrier[0].hidden,
  `sent within a second of the callback while the app is still open, not on hide (${checkouts[0].at-callbackAt} ms)`);
 else assert.ok(carrier[0].hidden&&carrier[0].keepalive,'closed at once: sent on hide with keepalive '+JSON.stringify(carrier[0]));
 assert.ok(fetches.filter(f=>f.hidden).every(f=>f.keepalive),'every request on hide uses keepalive');
 assert.ok(!JSON.stringify(tracked).includes('92031')&&!JSON.stringify(tracked).includes('Сигрид'),'no Telegram id or name');
 console.log(`closed ${closeAfter} ms after «cancelled»: one checkout after ${checkouts[0].at-callbackAt} ms (${carrier[0].hidden?'on hide, keepalive':'app open'})`);
}

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{for(const closeAfter of [4000,1500,200])await run(browser,closeAfter);}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
