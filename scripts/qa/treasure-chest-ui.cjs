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
   await context.addInitScript(({initData,saveKey,seed})=>{
    window.Telegram={WebApp:{initData,ready(){},expand(){},openInvoice(){}}};
    if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
   },{initData,saveKey,seed});
   await context.route(endpoint,async route=>{
    const request=route.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const {action}=request.postDataJSON();
    let data={};
    if(action==='login')data={token:'chest-session'};
    if(action==='assortment')data={open:true,adsReady:false,adTokens:0,owned:[],vipUntil:null,season:null,offers:[],stage:120,funds:[],
     caps:{seals:0,shards:0,maxSeals:200,maxShards:800},
     bundles:catalog.filter(b=>(b.weekday===null||b.weekday===dow)&&b.cadence!=='carnival'&&!b.fund).map(b=>({sku:b.sku,stars:b.stars,available:true}))};
    if(action==='stars_offers')data={open:true,admin:false,balance:0,offers:[]};
    if(action==='mail_inbox')data=[];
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
   // The showcase: free daily gift and the Shop's current offers with their purchase buttons.
   await chest.tap();
   const dialog=page.locator('[data-panel="treasure"]');
   await dialog.waitFor();
   await dialog.getByText(/^через \d\d:\d\d:\d\d$/).waitFor();
   const claim=dialog.getByRole('button',{name:'Забрать подарок'});
   await claim.waitFor();
   const gold=await page.evaluate(()=>window.__lootborn.useGame.getState().p.gold);
   await claim.tap();
   await dialog.getByRole('button',{name:'Сегодня уже получено'}).waitFor();
   assert.ok(await page.evaluate(()=>window.__lootborn.useGame.getState().p.gold)>gold,'free gift given');
   const middle=catalog.find(b=>b.sku===`bundle-d${dow}-m`);
   await dialog.getByRole('button',{name:`Купить · ${middle.title} · 100 Stars`}).waitFor({timeout:15000});
   assert.ok(await dialog.locator('.bundle-buy:enabled').count()>=4,'offers can be bought');
   if(process.env.QA_SHOTS&&width===390)await page.screenshot({path:`${process.env.QA_SHOTS}/chest-panel-${width}.png`});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'showcase fits');
   assert.deepEqual(errors,[]);
   console.log(`${width} px: chest on the axis, no overlap, real countdown, showcase with the free gift and Shop offers`);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
