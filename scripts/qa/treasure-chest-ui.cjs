// Treasure chest on the main screen at 320/360/390/430 px against a preview build and a mocked vvr-community:
// on the axis of «Почта» and «Меню» without overlapping any button, the countdown is the real time to 00:00 UTC
// (also after a reload), and the chest opens the showcase with the free daily gift and the Shop's current offers.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const catalog=require('../../src/data/shop-bundles.json');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const initData='user='+encodeURIComponent(JSON.stringify({id:92013,first_name:'Астрид'}));
const saveKey='lootborn-codex-v1:test:chestqa';
const dow=((new Date().getUTCDay()+6)%7)+1;
const secondsLeft=()=>Math.floor((86_400_000-Date.now()%86_400_000)/1000);
const parse=t=>{const [h,m,s]=t.split(':').map(Number);return h*3600+m*60+s};

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
   const seed=require('./ui-fixture.cjs')(1,true);seed.daily='';
   await context.route('https://telegram.org/**',route=>route.abort());
   // Monetag's stub notes whether a modal window still covered the page when the show began.
   await context.route('https://libtl.com/**',route=>route.fulfill({contentType:'text/javascript',
    body:'window.show_12389375=function(){window.__modalAtShow=document.querySelectorAll("dialog:modal").length;return Promise.resolve()}'}));
   const receipts=[];let paid=false;
   await context.addInitScript(({initData,saveKey,seed})=>{
    window.Telegram={WebApp:{initData,ready(){},expand(){},openInvoice(link,cb){window.__invoice=link;setTimeout(()=>cb('cancelled'),50)}}};
    if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
   },{initData,saveKey,seed});
   await context.route(endpoint,async route=>{
    const request=route.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const {action}=request.postDataJSON();
    let data={};
    if(action==='login')data={token:'chest-session'};
    if(action==='assortment')data={open:true,adsReady:true,adTokens:0,owned:[],vipUntil:paid?new Date(Date.now()+30*86400000).toISOString():null,season:null,
     offers:[{sku:'edition-vip',title:'Месячная карта · 30 дней',stars:250}],stage:120,funds:[],
     caps:{seals:0,shards:0,maxSeals:200,maxShards:800},
     bundles:catalog.filter(b=>(b.weekday===null||b.weekday===dow)&&b.cadence!=='carnival'&&!b.fund).map(b=>({sku:b.sku,stars:b.stars,available:true}))};
    if(action==='stars_offers')data={open:true,admin:false,balance:0,offers:[]};
    if(action==='mail_inbox')data=[];
    if(action==='rewarded_ad')data={status:'ok',attempt:'00000000-0000-4000-8000-000000000001',zone:'12389375',sdk:'https://libtl.com/sdk.js'};
    if(action==='rewarded_done'){receipts.push({attempt:request.postDataJSON().body.attempt,day:'2026-12-22',place:'privileges',n:1});data={status:'given'}}
    if(action==='rewarded_claims')data={status:'ok',receipts,left:{privileges:10-receipts.length}};
    if(action==='assortment_invoice')data={status:'ok',link:'https://t.me/$shop-'+request.postDataJSON().body.sku};
    await route.fulfill({json:data,headers});
   });
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(site+'?hero=chestqa');
   const chest=page.locator('.treasure-chest');
   await chest.waitFor({timeout:30000});
   // Geometry: on the mail/menu axis, inside the screen, not covering any other button of the main screen.
   const g=await page.evaluate(()=>{
    const box=e=>e.getBoundingClientRect(),c=box(document.querySelector('.treasure-chest')),m=box(document.querySelector('.hud-mail')),
     menu=box(document.querySelector('.side-menu')),mid=r=>r.left+r.width/2;
    const hits=[...document.querySelectorAll('.game button')].filter(b=>!b.closest('.treasure-chest')&&b!==document.querySelector('.treasure-chest')&&b.offsetParent)
     .map(b=>[b,box(b)]).filter(([,r])=>Math.min(r.right,c.right)-Math.max(r.left,c.left)>1&&Math.min(r.bottom,c.bottom)-Math.max(r.top,c.top)>1)
     .map(([b])=>(b.getAttribute('aria-label')||b.innerText).slice(0,30));
    const timer=box(document.querySelector('.treasure-chest-timer'));
    return {axis:[mid(c),mid(m),mid(menu)],menuGap:menu.top-m.bottom,inside:c.left>=0&&c.right<=innerWidth+0.5&&c.top>=0,hits,timerH:timer.height,timerW:timer.width,chestW:c.width};
   });
   assert.ok(Math.abs(g.axis[0]-g.axis[1])<1.5&&Math.abs(g.axis[2]-g.axis[1])<1.5,'one vertical axis '+g.axis);
   assert.ok(g.menuGap>=0&&g.menuGap<=2,'menu sits right under the mail: '+g.menuGap);
   assert.ok(g.inside,'chest on screen');
   assert.deepEqual(g.hits,[],'chest overlaps');
   assert.ok(g.timerH>=9&&g.chestW>=50,'readable timer and visible chest '+JSON.stringify(g));
   // Countdown: the real time to 00:00 UTC, also after a reload.
   const shown=async()=>parse(await page.locator('.treasure-chest-timer').innerText());
   assert.ok(Math.abs(await shown()-secondsLeft())<=2,'countdown to 00:00 UTC');
   await page.reload();await chest.waitFor();
   assert.ok(Math.abs(await shown()-secondsLeft())<=2,'after reload');
   if(process.env.QA_SHOTS)await page.screenshot({path:`${process.env.QA_SHOTS}/chest-main-${width}.png`});
   // The showcase: compact, the free daily gift and three offers of the current Shop with Stars purchase.
   await chest.tap();
   const dialog=page.locator('dialog[data-panel="treasure"]');
   await dialog.waitFor();
   await dialog.getByRole('heading',{name:'Сундук сокровищ'}).waitFor();
   await dialog.locator('.chest-timer time').getByText(/^\d\d:\d\d:\d\d$/).waitFor();
   const claim=dialog.getByRole('button',{name:'Забрать',exact:true});
   await claim.waitFor();
   await page.waitForTimeout(600);
   if(process.env.QA_SHOTS)await page.screenshot({path:`${process.env.QA_SHOTS}/chest-gift-${width}.png`});
   const gold=await page.evaluate(()=>window.__lootborn.useGame.getState().p.gold);
   await claim.tap();
   await dialog.getByText('✓ Получено').waitFor();
   assert.ok(await page.evaluate(()=>window.__lootborn.useGame.getState().p.gold)>gold,'free gift given');
   assert.equal(await dialog.getByRole('button',{name:'Забрать',exact:true}).count(),0,'claimed once');
   const middle=catalog.find(b=>b.sku===`bundle-d${dow}-m`);
   await dialog.getByRole('button',{name:`Купить · ${middle.title} · 100 Stars`}).waitFor({timeout:15000});
   assert.equal(await dialog.locator('.chest-offer').count(),3,'three offers');
   assert.equal(await dialog.locator('.chest-buy:enabled').count(),3,'all three can be bought');
   if(process.env.QA_SHOTS)await page.screenshot({path:`${process.env.QA_SHOTS}/chest-showcase-${width}.png`});
   const layout=await page.evaluate(()=>{
    const frame=document.querySelector('.chest-frame').getBoundingClientRect(),shop=document.querySelector('.chest-shop').getBoundingClientRect();
    const bad=[...document.querySelectorAll('.chest-offer')].flatMap(c=>{const r=c.getBoundingClientRect(),h=c.querySelector('h4').getBoundingClientRect(),
     img=c.querySelector('img').getBoundingClientRect(),buy=c.querySelector('.chest-buy').getBoundingClientRect();
     return [r.width<88&&'narrow '+r.width,h.height>40&&'title '+h.height,img.width<56&&'art '+img.width,(buy.bottom>r.bottom+1||buy.width<60)&&'buy'].filter(Boolean).map(x=>c.dataset.sku+' '+x)});
    return {bad,overflowX:document.documentElement.scrollWidth>innerWidth||frame.right>innerWidth+0.5||frame.left<0,shopBottom:shop.bottom,height:innerHeight,frameH:frame.height};
   });
   assert.deepEqual(layout.bad,[],'offer cards readable');
   assert.equal(layout.overflowX,false,'no horizontal overflow');
   if(process.env.QA_SHOTS)console.log(width,'shop bottom',Math.round(layout.shopBottom),'of',Math.round(layout.height*1.15));
   assert.ok(layout.shopBottom<=layout.height*1.15,'compact: «Вся Лавка» within about one screen '+JSON.stringify(layout));
   // A Stars invoice opens through the existing path; «Вся Лавка» opens the full Shop.
   await dialog.getByRole('button',{name:`Купить · ${middle.title} · 100 Stars`}).tap();
   await page.waitForFunction(()=>window.__invoice?.includes('bundle-d'));
   await dialog.getByRole('button',{name:'Вся Лавка'}).tap();
   await page.locator('[data-panel="shop"]').waitFor();
   await page.getByRole('region',{name:'Telegram Stars'}).getByRole('button',{name:'Особое',exact:true}).waitFor();  // «Донат» opens with the offers
   // The voluntary view in the chest: the window leaves the top layer before the show, the reward comes once.
   await page.evaluate(()=>window.__lootborn.useGame.getState().open('treasure'));
   await dialog.waitFor();
   const ad=dialog.locator('[data-ad-place="privileges"]');
   await ad.getByText('Осталось сегодня: 10 из 10').waitFor();
   const goldBefore=await page.evaluate(()=>window.__lootborn.useGame.getState().p.gold);
   await ad.getByRole('button',{name:/^Смотреть рекламу/}).tap();
   const prize=page.getByRole('dialog',{name:'Награда за просмотр'});
   await prize.waitFor({timeout:20000});
   assert.equal(await page.evaluate(()=>window.__modalAtShow),0,'no modal window over the ad');
   assert.ok(await page.evaluate(()=>window.__lootborn.useGame.getState().p.claimed.filter(c=>c.startsWith('ad:')).length)===1,'one receipt');
   assert.ok(await page.evaluate(()=>window.__lootborn.useGame.getState().p.gold)>=goldBefore+300,'the bonus is given');
   await prize.getByRole('button',{name:'Забрать',exact:true}).tap();
   await prize.waitFor({state:'detached'});
   // The monthly card takes the third place: full contents before the invoice; once active, the same card gives the daily gift.
   await page.evaluate(()=>window.__lootborn.useGame.getState().open('treasure'));
   const monthly=dialog.locator('[data-sku="edition-vip"]');
   assert.equal(await dialog.locator('[data-sku="bundle-p-odin"]').count(),0,'no 5 000 Stars set in the chest');
   await monthly.getByRole('button',{name:'Купить · Месячная карта · 250 Stars'}).tap();
   const about=page.getByRole('dialog',{name:'Месячная карта'});
   await about.getByText(/500 самоцветов письмом сразу, затем каждый день печать призыва/).waitFor();
   if(process.env.QA_SHOTS)await page.screenshot({path:`${process.env.QA_SHOTS}/card-about-${width}.png`});
   await about.getByRole('button',{name:'Купить · ⭐ 250'}).tap();
   await page.waitForFunction(()=>window.__invoice?.includes('edition-vip'));
   paid=true;
   await page.evaluate(()=>window.__lootborn.useGame.getState().open(null));
   await page.evaluate(()=>window.__lootborn.useGame.getState().open('treasure'));
   const gemsNow=()=>page.evaluate(()=>window.__lootborn.useGame.getState().p.gems);
   const gems=await gemsNow();
   await page.waitForTimeout(400);
   await monthly.getByRole('button',{name:'Забрать дар месячной карты'}).tap();
   await monthly.getByText('✓ Получено').waitFor();
   assert.equal(await gemsNow(),gems+30,'the daily gift of the card, once');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'card fits');
   if(process.env.QA_SHOTS)await page.screenshot({path:`${process.env.QA_SHOTS}/card-active-${width}.png`});
   assert.deepEqual(errors,[]);
   console.log(`${width} px: chest on the axis, real countdown, compact showcase: gift once, three offers, Stars invoice, full Shop`);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
