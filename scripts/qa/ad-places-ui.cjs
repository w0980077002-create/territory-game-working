// Voluntary rewarded ads in the game places at 320/360/390/430 px against a preview build and a mocked vvr-community:
// the bonus is shown before the view, nothing plays without a tap, the confirmed view is given once and the place's
// limit hides the offer; Privileges shows its own 10 views. The Monetag SDK is a local stub; the reward still comes only
// from the (mocked) server receipts, as in production.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const initData='user='+encodeURIComponent(JSON.stringify({id:92012,first_name:'Сигрид'}));
const saveKey='lootborn-codex-v1:test:adqa';
const shots=process.env.QA_SHOTS;
const limits={privileges:10,dragon:2,daily:1,pve:2,forge:1,companions:1,horn:1,wings:1,dark:1};

(async()=>{
 if(shots)mkdirSync(shots,{recursive:true});
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
   const used={},receipts=[],begun=[],pending={};let attempts=0;let shows=0;
   const seed=require('./ui-fixture.cjs')(1,true);
   seed.stage=120;seed.forge=3;seed.horn=0;seed.hornAt=Date.now();
   await context.route('https://telegram.org/**',route=>route.abort());
   await context.route('https://libtl.com/**',route=>route.fulfill({contentType:'text/javascript',
    body:'window.show_12389375=function(o){if(window.__failNext){window.__failNext=false;return Promise.reject(new Error("closed"))}window.__shows=(window.__shows||0)+1;window.__ymid=o.ymid;return Promise.resolve()}'}));
   await context.addInitScript(({initData,saveKey,seed})=>{
    window.Telegram={WebApp:{initData,ready(){},expand(){}}};
    if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
   },{initData,saveKey,seed});
   await context.route(endpoint,async route=>{
    const request=route.request();
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const {action,body}=request.postDataJSON();
    let data={};
    if(action==='login')data={token:'ad-session'};
    if(action==='assortment')data={open:false,adsReady:true,adTokens:receipts.length,owned:[],vipUntil:null,season:null,offers:[],stage:120,funds:[],
     caps:{seals:0,shards:0,maxSeals:200,maxShards:800},bundles:[]};
    if(action==='stars_offers')data={open:false,admin:false,balance:0,offers:[]};
    if(action==='mail_inbox')data=[];
    if(action==='rewarded_ad'){
     const place=body.place??'privileges';begun.push(place);
     if((used[place]??0)>=limits[place])data={status:'unavailable'};
     else{
      const attempt=`00000000-0000-4000-8000-${String(++attempts).padStart(12,'0')}`;
      pending[attempt]=place;  // Monetag's postback arrives for it; the view counts once the SDK finished the show
      data={status:'ok',attempt,zone:'12389375',sdk:'https://libtl.com/sdk.js'};
     }
    }
    if(action==='rewarded_done'){
     const place=pending[body.attempt];
     if(!place)data={status:'unknown'};
     else{delete pending[body.attempt];used[place]=(used[place]??0)+1;receipts.push({attempt:body.attempt,day:'2026-12-01',place,n:used[place]});data={status:'given'}}
    }
    if(action==='rewarded_claims')data={status:'ok',receipts,left:Object.fromEntries(Object.entries(limits).map(([k,v])=>[k,v-(used[k]??0)]))};
    await route.fulfill({json:data,headers});
   });
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const button=name=>page.getByRole('button',{name,exact:true});
   const gold=()=>page.evaluate(()=>window.__lootborn.useGame.getState().p.gold);
   const collect=async()=>{const d=page.getByRole('dialog',{name:'Награда за просмотр'});await d.waitFor({timeout:20000});
    assert.ok(await d.locator('.reward-piece').count()>=1,'reward pictures');await d.getByRole('button',{name:'Забрать',exact:true}).tap();await d.waitFor({state:'detached'})};
   // The ad card keeps its content height: workspace windows (Царство тьмы, Спутники) stretch their direct divs
   // (windows.css), which once made the card a third of the screen and pushed the floors below the fold.
   const compact=async(place,what)=>{const m=await page.locator(`[data-ad-place="${place}"]`).evaluate(e=>{const r=e.getBoundingClientRect(),
    n=e.nextElementSibling?.getBoundingClientRect(),flex=e.style.flex;
    e.style.flex='none';const inner=e.getBoundingClientRect().height;e.style.flex=flex;  // its height by content alone
    return {h:r.height,inner,gap:n?n.top-r.bottom:0}});
    assert.ok(m.h<=m.inner+2,`${place} ${what}: the ad card is ${Math.round(m.h)} px for ${Math.round(m.inner)} px of content`);
    assert.ok(m.gap<=16,`${place} ${what}: ${Math.round(m.gap)} px of empty space under the ad card`)};
   const open=async panel=>{await page.evaluate(panel=>window.__lootborn.useGame.getState().open(panel),panel);await page.locator(`[data-panel="${panel}"]`).waitFor()};
   await page.goto(site+'?hero=adqa');
   await button('Магазин').waitFor({timeout:30000});
   // Forge: the bonus is shown first; nothing plays until «Смотреть».
   // Every place shows its offer with the bonus before any view.
   for(const [panel,place] of [['rewards','daily'],['adventure','pve'],['companions','companions'],['loot','horn'],['wings','wings'],['realm','dark']]){
    await open(panel);
    await page.locator(`[data-ad-place="${place}"]`).getByText(/^За просмотр: /).waitFor({timeout:15000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,panel+' fits the screen');
    await compact(place,'available');
    if(place==='dark'){
     // Chaosite, «Награды и правила» and the floor list sit right under the card, the floors on screen.
     const tools=page.locator('[data-panel="realm"] .workspace-toolbar');
     await tools.getByRole('button',{name:'Награды и правила'}).waitFor();
     const floors=await page.locator('.realm-floor-list').boundingBox();
     assert.ok(floors&&floors.y+floors.height/2<height,'the realm floors are on screen');
     if(shots)await page.screenshot({path:`${shots}/ad-realm-${width}.png`});
    }
   }
   await open('forge');
   const forge=page.locator('[data-ad-place="forge"]');
   await forge.getByText(/^За просмотр: 100 золота · 2 × /).waitFor({timeout:15000});
   await forge.getByText('Осталось сегодня: 1 из 1').waitFor();
   assert.equal(await page.evaluate(()=>window.__shows||0),0,'no ad without a tap');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'forge fits the screen');
   if(shots)await page.screenshot({path:`${shots}/ad-forge-${width}.png`});
   // A show that did not finish (closed or failed) gives nothing and does not use the limit.
   await page.evaluate(()=>{window.__failNext=true});
   await forge.getByRole('button',{name:/^Смотреть рекламу/}).tap();
   await forge.getByText(/^Ролик не показан или закрыт до конца/).waitFor({timeout:20000});
   await forge.getByText('Осталось сегодня: 1 из 1').waitFor();
   assert.equal(receipts.length,0,'nothing counted');
   const before=await gold();
   await page.waitForTimeout(600);  // a person reads the message first; two taps within 300 ms are a double tap
   await forge.getByRole('button',{name:/^Смотреть рекламу/}).tap();
   const dialog=page.getByRole('dialog',{name:'Награда за просмотр'});
   await dialog.getByRole('img',{name:/× 100$/}).waitFor({timeout:20000});
   await dialog.getByRole('img',{name:/× 2$/}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'reward window fits');
   if(shots)await page.screenshot({path:`${shots}/ad-reward-${width}.png`});
   await collect();
   await forge.getByText(/^Получено: 100 золота · 2 × /).waitFor();
   assert.equal(await gold(),before+100,'given once');
   assert.equal(await page.evaluate(()=>window.__shows),1);
   assert.equal(await forge.getByRole('button',{name:/^Смотреть рекламу/}).count(),0,'the forge limit hides the button');
   assert.deepEqual(begun,['forge','forge'],'the closed show and the watched one');
   await page.evaluate(()=>window.__lootborn.useGame.getState().open(null));
   // Privileges: its own ten views, untouched by the forge view.
   await button('Магазин').tap();
   await button('Донат').tap();
   const store=page.getByRole('region',{name:'Telegram Stars'});
   await store.getByRole('button',{name:'Привилегии',exact:true}).tap();
   const priv=page.locator('[data-ad-place="privileges"]');
   await priv.getByText('Осталось сегодня: 10 из 10').waitFor({timeout:15000});
   await priv.getByText('За просмотр: 300 золота').waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'privileges fit the screen');
   if(shots)await page.screenshot({path:`${shots}/ad-privileges-${width}.png`});
   await priv.getByRole('button',{name:/^Смотреть рекламу/}).tap();
   await collect();
   await priv.getByText(/^Получено: 300 золота/).waitFor();
   await priv.getByText('Осталось сегодня: 9 из 10').waitFor();
   assert.equal(await gold(),before+400);
   if(width===390){
    // The full day: Privileges' remaining 9, then the other places' 9 after the forge, each limit on its own.
    for(let i=2;i<=10;i++){
     await priv.getByRole('button',{name:/^Смотреть рекламу/}).tap();
     await page.waitForFunction(n=>window.__shows===n,i+1);
     await collect();
     if(i<10)await priv.getByText(`Осталось сегодня: ${10-i} из 10`).waitFor({timeout:20000});
    }
    await page.waitForFunction(()=>!document.querySelector('[data-ad-place="privileges"] .ad-offer-watch'),null,{timeout:20000});
    await page.evaluate(()=>window.__lootborn.useGame.getState().open(null));
    for(const [panel,place,count] of [['rewards','daily',1],['adventure','pve',2],['companions','companions',1],['loot','horn',1],['wings','wings',1],['realm','dark',1]]){
     await open(panel);
     const offer=page.locator(`[data-ad-place="${place}"]`);
     for(let k=0;k<count;k++){
      await offer.getByRole('button',{name:/^Смотреть рекламу/}).tap();
      await collect();
      await offer.getByText(/^Получено: /).waitFor();
      await compact(place,'after the view');
     }
     assert.equal(await offer.getByRole('button',{name:/^Смотреть рекламу/}).count(),0,place+' limit');
    }
    const given=receipts.reduce((m,r)=>({...m,[r.place]:(m[r.place]??0)+1}),{});
    assert.deepEqual(given,{forge:1,privileges:10,daily:1,pve:2,companions:1,horn:1,wings:1,dark:1});
    assert.equal(receipts.length,18,'dragon (2) is checked by dragon-tap; 10 privileges + 8 here');
    const claimed=await page.evaluate(()=>window.__lootborn.useGame.getState().p.claimed.filter(c=>c.startsWith('ad:')).length);
    assert.equal(claimed,18,'each confirmed view is applied once');
   }
   assert.deepEqual(errors,[]);
   console.log(`${width} px: forge and privileges offers, one view each, limits and widths`);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
