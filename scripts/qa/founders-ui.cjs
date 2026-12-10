// S$s FOUNDERS in the game UI against a mocked vvr-community (server rules: tests/pg/w066-founders.sql).
// Player: no request at launch; header line (from the shop's last answer) and shop card for a founder with the owner's permission (tiers, invoice, paid message),
// a founder without permission (balance and status only), an ordinary player (nothing new on screen);
// RU and EN at 320/360/390/430 px without horizontal overflow and with no Cyrillic left on the EN card.
// Owner: the S$s FOUNDERS section of the admin panel (switches, search, manual credit with a reason, history).
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`. QA_SHOTS=<dir> saves screenshots.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const shots=process.env.QA_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const initData='user='+encodeURIComponent(JSON.stringify({id:92077,first_name:'Бьорн'}));
const tiers=[5,10,25,50,100].map(usdt=>({usdt,stars:usdt*77}));
const players={
 offer:{red:'125.5',founder:true,offer:true,tiers},
 founder:{red:'40',founder:true,offer:false,tiers:[]},
 plain:{red:'0',founder:false,offer:false,tiers:[]},
};
const adminState={status:'ok',enabled:true,starsPerUsdt:77,tiers:[5,10,25,50,100],totalRed:'165.5',totalUsdt:'165.5',founders:2,
 players:[{player:'11111111-1111-4111-8111-111111111111',name:'Бьорн',telegram:'92077',red:'125.5',cents:12550,usdt:'125.5',access:true},
  {player:'22222222-2222-4222-8222-222222222222',name:'Хельга',telegram:'92078',red:'40',cents:4000,usdt:'40',access:false}],
 journal:[{id:3,kind:'stars',red:'25',debit:false,usdt:'25',currency:'XTR',amount:'1925',ref:'stxCharge…',reverses:null,reason:'Telegram Stars · 25 USDT',at:'2026-12-10T08:00:00Z',name:'Бьорн',telegram:'92077',reversed:false},
  {id:2,kind:'manual',red:'40',debit:false,usdt:'40',currency:'TON',amount:'12.5',ref:'EQ…tx',reverses:null,reason:'Поддержка в октябре',at:'2026-12-01T10:00:00Z',name:'Хельга',telegram:'92078',reversed:false},
  {id:1,kind:'manual',red:'100.5',debit:false,usdt:'100.5',currency:'USDT',amount:'100.5',ref:'0xabc…',reverses:null,reason:'Ранняя поддержка',at:'2026-11-20T10:00:00Z',name:'Бьорн',telegram:'92077',reversed:false}]};

async function fits(page,label){
 const r=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth-innerWidth,
  wide:[...document.querySelectorAll('.founders-card, .founders-card *')].filter(n=>n.getBoundingClientRect().right>innerWidth+1).map(n=>n.className||n.tagName),
  spill:[...document.querySelectorAll('.founders-tiers button')].flatMap(b=>{const o=b.getBoundingClientRect();
   return [...b.children].filter(c=>{const r=c.getBoundingClientRect();return r.left<o.left-1||r.right>o.right+1||r.top<o.top-1||r.bottom>o.bottom+1}).map(c=>c.textContent)})}));
 assert.ok(r.scroll<=0,label+' horizontal scroll '+JSON.stringify(r));
 assert.deepEqual(r.wide,[],label+' overflow');
}

async function openGame(browser,{width,height,lang,who,calls}){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.addInitScript(({initData,lang})=>{
  window.Telegram={WebApp:{initData,ready(){},expand(){},openInvoice(link,cb){window.__invoice=link;setTimeout(()=>cb('paid'),50)}}};
  localStorage.setItem('vvr-lang',lang);
 },{initData,lang});
 await context.route(endpoint+'**',async route=>{
  const request=route.request();
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const {action,body}=request.postDataJSON()??{};
  calls.push({action,body});
  let data={};
  if(action==='login')data={token:'founders-session'};
  else if(action==='founders')data=players[who];
  else if(action==='founders_invoice')data={status:'ok',link:'https://t.me/$founders-'+body.usdt,order:'33333333-3333-4333-8333-333333333333'};
  else if(action==='stars_offers')data={open:false,admin:false,balance:0,offers:[]};
  else if(action==='assortment')data={open:false,adsReady:false,adTokens:0,owned:[],vipUntil:null,season:null,offers:[],stage:1,funds:[],caps:{seals:40,shards:60,maxSeals:200,maxShards:800},bundles:[]};
  else if(action==='admin_unlock')data={status:'ok'};
  else if(action==='admin_status')data={role:'owner',flags:{stars_shop:false},history:[]};
  else if(action==='admin_founders')data=body.kind==='find'?{status:'ok',players:adminState.players}:body.kind==='state'?adminState:{status:'ok'};
  else return route.fulfill({status:503,headers,json:{error:'unavailable'}});
  await route.fulfill({json:data,headers});
 });
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(site+'?hero=founders-'+who+width+lang);
 await page.waitForFunction(()=>window.__lootborn?.useGame);
 return {context,page,errors};
}

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const lang of ['ru','en'])for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const label=`${lang} ${width}`;
   // A founder with the owner's permission.
   const calls=[];
   const {context,page,errors}=await openGame(browser,{width,height,lang,who:'offer',calls});
   // Starting the game sends no FOUNDERS request: the header is drawn from what the shop card last loaded.
   await page.waitForTimeout(1500);
   assert.ok(!calls.some(c=>c.action==='founders'),label+' no request at launch');
   assert.equal(await page.locator('.founders-line').count(),0,label+' no header line before the shop loaded it');
   await page.evaluate(()=>window.__lootborn.useGame.getState().open('shop'));
   await page.getByRole('button',{name:lang==='en'?'Donate':'Донат',exact:true}).tap();
   const card=page.locator('.founders-card');
   await card.waitFor();
   assert.equal(await card.locator('.founders-tiers button').count(),5,label+' five tiers');
   assert.match(await card.innerText(),/S\$s FOUNDERS/);
   if(lang==='en')assert.doesNotMatch(await card.innerText(),/[А-Яа-яЁё]/,label+' Cyrillic left on the EN card');
   await fits(page,label);
   if(shots)await card.screenshot({path:`${shots}/card-offer-${lang}-${width}.png`});
   await card.locator('.founders-tiers button').nth(1).tap();
   await card.getByRole('status').waitFor();
   assert.deepEqual(calls.find(c=>c.action==='founders_invoice')?.body,{usdt:10},label+' invoice for the chosen tier');
   assert.equal(await page.evaluate(()=>window.__invoice),'https://t.me/$founders-10');
   if(shots&&width===390)await page.screenshot({path:`${shots}/shop-paid-${lang}-${width}.png`});
   await page.evaluate(()=>window.__lootborn.useGame.getState().open(null));
   const line=page.locator('.founders-line');
   await line.waitFor();
   assert.match(await line.innerText(),/125\.5\s*S\$s FOUNDERS/,label+' header line');
   const covered=await page.evaluate(()=>{const l=document.querySelector('.founders-line').getBoundingClientRect();
    // Visible parts of a button (its children), not its transparent hit area. The avatar art and the power badge
    // overhang the name block with transparent margins in the base layout, so they are left out.
    return [...document.querySelectorAll('.game button:not(.avatar):not(.power)')].filter(b=>[...(b.children.length?b.children:[b])].some(n=>{const r=n.getBoundingClientRect();
     return r.width&&r.left<l.right&&r.right>l.left&&r.top<l.bottom&&r.bottom>l.top})).map(b=>b.getAttribute('aria-label')||b.className)});
   assert.deepEqual(covered,[],label+' header line under a button');
   if(shots)await page.screenshot({path:`${shots}/header-${lang}-${width}.png`,clip:{x:0,y:0,width,height:Math.min(140,height)}});
   assert.deepEqual(errors,[],label+' page errors');
   await context.close();

   // A founder without permission sees balance and status only; an ordinary player sees nothing new.
   for(const who of ['founder','plain']){
    const c2=[];
    const g=await openGame(browser,{width,height,lang,who,calls:c2});
    await g.page.waitForFunction(()=>window.__lootborn.useGame.getState());
    await g.page.waitForTimeout(800);
    await g.page.evaluate(()=>window.__lootborn.useGame.getState().open('shop'));
    await g.page.getByRole('button',{name:lang==='en'?'Donate':'Донат',exact:true}).tap();
    await g.page.waitForTimeout(800);
    const n=await g.page.locator('.founders-card').count();
    if(who==='founder'){
     assert.equal(n,1,label+' founder card');
     assert.equal(await g.page.locator('.founders-tiers button').count(),0,label+' no offer without permission');
     assert.equal(await g.page.locator('.founders-line').count(),1,label+' founder header line');
     if(shots)await g.page.locator('.founders-card').screenshot({path:`${shots}/card-founder-${lang}-${width}.png`});
    }else{
     assert.equal(n,0,label+' nothing for an ordinary player');
     assert.equal(await g.page.locator('.founders-line').count(),0,label+' title unchanged');
    }
    assert.ok(!c2.some(c=>c.action==='founders_invoice'),label+' no invoice');
    await g.context.close();
   }
   console.log('ok',label);
  }

  // Owner: admin panel → Финансы → S$s FOUNDERS.
  for(const [width,height] of [[360,780],[430,932]]){
   const calls=[];
   const {context,page,errors}=await openGame(browser,{width,height,lang:'ru',who:'plain',calls});
   await page.evaluate(()=>window.__lootborn.useGame.getState().open('menu'));
   const menu=page.getByRole('dialog',{name:'Меню',exact:true});
   for(let i=0;i<5;i++)await menu.getByRole('heading',{name:'Меню'}).click();
   await menu.getByLabel('Логин').fill('owner');await menu.getByLabel('Пароль').fill('secret-pass');
   await menu.getByRole('button',{name:'Войти'}).tap();
   await page.getByRole('button',{name:/Финансы/}).first().tap();
   await page.getByText('S$s FOUNDERS · красные алмазы').waitFor();
   await page.getByText('165.5 USDT').waitFor();
   await page.getByText('S$s FOUNDERS · красные алмазы').scrollIntoViewIfNeeded();
   await page.getByText('S$s FOUNDERS · красные алмазы').evaluate(n=>n.scrollIntoView({block:'start'}));
   if(shots)await page.screenshot({path:`${shots}/admin-top-${width}.png`});
   await page.getByPlaceholder('Telegram ID или имя').fill('92077');
   await page.getByRole('button',{name:'Найти',exact:true}).tap();
   await page.getByRole('button',{name:'Выбрать для начисления'}).first().tap();
   await page.getByText(/Ручное начисление · Бьорн/).tap();
   if(shots){await page.getByPlaceholder('Telegram ID или имя').evaluate(n=>n.scrollIntoView({block:'start'}));
    await page.screenshot({path:`${shots}/admin-credit-${width}.png`});}
   await page.getByText('История начислений').first().tap();
   if(shots){await page.getByText('История начислений').first().evaluate(n=>n.scrollIntoView({block:'start'}));
    await page.screenshot({path:`${shots}/admin-history-${width}.png`});}
   assert.ok(calls.some(c=>c.action==='admin_founders'&&c.body.kind==='find'&&c.body.query==='92077'));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'admin fits '+width);
   assert.deepEqual(errors,[],'admin page errors');
   await context.close();
   console.log('ok admin',width);
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
