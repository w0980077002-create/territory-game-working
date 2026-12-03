// #81 measurements against a preview build and a mocked vvr-community, at 320/360/390/430 px in Russian and English:
// Царство тьмы shows the first-win bonus of a new floor (from the reward formula), the repeat of a cleared floor and the
// missing Chaosite (4 vs 5) without pushing «Вызов» off the screen; the Shop names the paid limit that holds an offer;
// the analytics facts carry realm_open once, offer views once per SKU, the invoice callback with its order id and no
// client-side «purchase»; a double tap creates one invoice. No real payment: openInvoice is a stub that declines.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const initData='user='+encodeURIComponent(JSON.stringify({id:92031,first_name:'Сигрид'}));
const saveKey='lootborn-codex-v1:test:measureqa';
const shots=process.env.QA_SHOTS;
const order='0f8e5a2c-1111-4222-8333-444455556666';
const text={
 ru:{first:'Первая победа: 2 тёмных предмета + гарантированный драгоценный камень',repeat:'Повтор · без бонуса первой победы',short:'(не хватает 1)',shards:'Предел осколков',challenge:/^Вызов/,sets:'Наборы'},
 en:{first:'First win: 2 dark items + a guaranteed gem',repeat:'Repeat · no first-win bonus',short:'(1 short)',shards:'Shard limit',challenge:/^Challenge/,sets:'Sets'},
};

(async()=>{
 if(shots)mkdirSync(shots,{recursive:true});
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  for(const lang of ['ru','en'])for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const t=text[lang];
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
   const tracked=[],invoices=[];
   const seed=require('./ui-fixture.cjs')(34);
   seed.darkFloor=3;seed.chaosite=4;
   await context.route('https://telegram.org/**',route=>route.abort());
   await context.addInitScript(({initData,saveKey,seed,lang})=>{
    window.Telegram={WebApp:{initData,ready(){},expand(){},openInvoice(link,done){window.__invoices=(window.__invoices||0)+1;setTimeout(()=>done('cancelled'),50)}}};
    localStorage.setItem('vvr-lang',lang);
    if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
   },{initData,saveKey,seed,lang});
   const bundles=['bundle-w-relic','bundle-w-forge','bundle-w-summon','bundle-w-treasury','bundle-p-ladya'].map((sku,i)=>
    i===0?{sku,stars:1000,available:false,reason:'cap',cap:'shards',availableAt:'2026-12-30T00:00:00Z'}:{sku,stars:500,available:true});
   await context.route(endpoint,async route=>{
    const request=route.request();
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const {action,body}=request.postDataJSON();
    let data={};
    if(action==='login')data={token:'measure-session'};
    if(action==='assortment')data={open:true,adsReady:false,adTokens:0,owned:[],vipUntil:null,season:null,offers:[],stage:34,funds:[],
     caps:{seals:120,shards:790,maxSeals:200,maxShards:800},bundles};
    if(action==='assortment_invoice'){invoices.push(body.sku);await new Promise(r=>setTimeout(r,300));data={status:'ok',link:'https://t.me/$stub',order};}
    if(action==='stars_offers')data={open:true,admin:false,balance:0,offers:[]};
    if(action==='mail_inbox')data=[];
    await route.fulfill({json:data,headers});
   });
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(site+'?hero=measureqa');
   await page.waitForFunction(()=>window.__lootborn,null,{timeout:30000});
   const open=async panel=>{await page.evaluate(panel=>window.__lootborn.useGame.getState().open(panel),panel);await page.locator(`[data-panel="${panel}"]`).waitFor()};
   const fits=async what=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,what+' fits the screen');

   // Царство тьмы, 4 Chaosite, new floor 3.
   await open('realm');
   const caption=page.locator('.portal-caption .realm-floor-reward');
   await caption.filter({hasText:t.first}).waitFor({timeout:15000});
   const challenge=page.locator('[data-panel="realm"] .workspace-actions .action').first();
   assert.match((await challenge.innerText()).trim(),t.challenge);
   assert.ok((await challenge.innerText()).includes(t.short),await challenge.innerText());
   assert.equal(await challenge.isDisabled(),true,'4 Chaosite: the challenge is closed');
   const box=await challenge.boundingBox();
   assert.ok(box&&box.y>=0,'the challenge button is laid out');
   await fits('realm');
   if(shots)await page.screenshot({path:`${shots}/realm-4-${lang}-${width}.png`});
   // 5 Chaosite: open, nothing missing.
   await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{p.chaosite=5}));
   await page.waitForFunction(()=>{const b=document.querySelector('[data-panel="realm"] .workspace-actions .action');return b&&!b.disabled});
   assert.ok(!(await challenge.innerText()).includes(t.short));
   // A cleared floor: the repeat line.
   await page.locator('.realm-floor-list button').nth(1).tap();
   await caption.filter({hasText:t.repeat}).waitFor();
   await fits('realm repeat');
   if(shots&&width===390)await page.screenshot({path:`${shots}/realm-repeat-${lang}-${width}.png`});
   // The challenge stays reachable: in view after scrolling the window to it, and no wider than the screen.
   await challenge.scrollIntoViewIfNeeded();
   const after=await challenge.boundingBox();
   assert.ok(after&&after.y+after.height<=height+1&&after.x>=0&&after.x+after.width<=width+1,'«Вызов» is on screen');
   await page.evaluate(()=>window.__lootborn.useGame.getState().open(null));
   await open('realm');await page.evaluate(()=>window.__lootborn.useGame.getState().open(null));

   // Shop → Донат → Наборы: the shard limit is named; a double tap creates one invoice; the callback is reported.
   await page.evaluate(()=>window.__lootborn.useGame.getState().open('shop'));
   await page.locator('[data-panel="shop"]').waitFor();
   await page.getByRole('button',{name:lang==='ru'?'Донат':'Donate',exact:true}).first().tap();
   await page.getByRole('region',{name:'Telegram Stars'}).getByRole('button',{name:t.sets,exact:true}).tap();
   await page.locator('[data-sku="bundle-w-relic"] .bundle-buy').filter({hasText:t.shards}).waitFor({timeout:15000});
   await fits('shop sets');
   if(shots)await page.screenshot({path:`${shots}/shop-cap-${lang}-${width}.png`});
   const buy=page.locator('[data-sku="bundle-w-forge"] .bundle-buy');
   await buy.evaluate(b=>{b.click();b.click()});  // two clicks in the same tick, before React re-renders
   await page.waitForFunction(()=>window.__invoices===1,null,{timeout:10000});
   await page.waitForTimeout(400);
   assert.deepEqual(invoices,['bundle-w-forge'],'one invoice for a double tap');
   assert.equal(await page.evaluate(()=>window.__invoices),1);

   // The test profile keeps its analytics facts in the page (a signed player's batch goes to vvr_track).
   await page.waitForFunction(()=>window.__lootborn.events.some(e=>e.kind==='checkout'),null,{timeout:10000});
   tracked.push(...await page.evaluate(()=>window.__lootborn.events));
   const kinds=k=>tracked.filter(e=>e.kind===k);
   assert.equal(kinds('realm_open').length,1,'the realm screen is measured once per session');
   assert.deepEqual((({band,floor,first,short})=>({band,floor,first,short}))(kinds('realm_open')[0]),{band:'0-4',floor:3,first:true,short:1});
   assert.ok(kinds('shop_open').some(e=>e.from==='shop'));
   const views=kinds('offer_view').map(e=>e.sku);
   assert.equal(new Set(views).size,views.length,'each offer once per session');
   assert.ok(views.includes('bundle-w-forge'),views.join());
   assert.deepEqual(kinds('checkout').map(({sku,order,result})=>({sku,order,result})),[{sku:'bundle-w-forge',order,result:'cancelled'}]);
   assert.equal(kinds('purchase').length,0,'a declined payment is not a purchase');
   for(const e of tracked)assert.ok(!JSON.stringify(e).includes('92031')&&!JSON.stringify(e).includes('Сигрид'),'no Telegram id or name');
   assert.deepEqual(errors,[]);
   console.log(`${lang} ${width} px: realm 4/5 Chaosite, first win and repeat; shard limit; one invoice; funnel events`);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
