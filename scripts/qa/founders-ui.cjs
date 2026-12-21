// S$s FOUNDERS in the game UI against a mocked vvr-community (server rules: tests/pg/w066-founders.sql).
// A ledger of confirmed support, not a shop item. The state comes with the login reply (no request of its own).
// A player with red diamonds always sees the header line and the hero card, switches on or off; the switches only add
// the "support opened" line; a player with permission but no credit sees the card only; everyone else sees nothing;
// a login reply without the field (older server) changes nothing. The Stars shop shows nothing of FOUNDERS.
// RU and EN at 320/360/390/430 px without horizontal overflow, Cyrillic or covered text.
// Owner: the S$s FOUNDERS section of the admin panel: one search box (name, @username, ID), the chosen player's avatar,
// name and balance, a short credit form (confirmed USDT = red diamonds, TXID, reason), switches and history.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`. QA_SHOTS=<dir> saves screenshots.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const shots=process.env.QA_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const initData='user='+encodeURIComponent(JSON.stringify({id:92077,first_name:'Бьорн'}));
const players={
 founder:{visible:true,red:'125.5',founder:true,open:false},
 opened:{visible:true,red:'125.5',founder:true,open:true},
 permitted:{visible:true,red:'0',founder:false,open:true},
 plain:{visible:false},
 old:undefined,
};
const adminState={status:'ok',enabled:true,totalRed:'165.5',totalUsdt:'165.5',founders:2,
 players:[{player:'11111111-1111-4111-8111-111111111111',name:'Бьорн',telegram:'92077',username:'bjorn_iron',photo:'https://t.me/i/userpic/320/bjorn.svg',red:'125.5',cents:12550,usdt:'125.5',access:true},
  {player:'22222222-2222-4222-8222-222222222222',name:'Хельга',telegram:'92078',username:null,photo:null,red:'40',cents:4000,usdt:'40',access:false}],
 journal:[{id:3,kind:'manual',red:'25',debit:false,usdt:'25',currency:'USDT',amount:'25',ref:null,reverses:null,reason:'Поддержка в ноябре',at:'2026-12-10T08:00:00Z',name:'Бьорн',telegram:'92077',reversed:false},
  {id:2,kind:'manual',red:'40',debit:false,usdt:'40',currency:'USDT',amount:'40',ref:'0xdef…',reverses:null,reason:'Поддержка в октябре',at:'2026-12-01T10:00:00Z',name:'Хельга',telegram:'92078',reversed:false},
  {id:1,kind:'manual',red:'100.5',debit:false,usdt:'100.5',currency:'USDT',amount:'100.5',ref:'0xabc…',reverses:null,reason:'Ранняя поддержка',at:'2026-11-20T10:00:00Z',name:'Бьорн',telegram:'92077',reversed:false}]};

async function openGame(browser,{width,height,lang,who,calls,isolated=false}){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 await context.route('https://telegram.org/**',route=>route.abort());
 // Telegram avatar (kept from the signed launch data): a local stand-in picture.
 await context.route('https://t.me/i/userpic/**',route=>route.fulfill({contentType:'image/svg+xml',
  body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#3b82f6"/><circle cx="5" cy="4" r="2.2" fill="#fde68a"/><rect x="2" y="7" width="6" height="3" rx="1.5" fill="#fde68a"/></svg>'}));
 await context.addInitScript(({initData,lang})=>{
  window.Telegram={WebApp:{initData,ready(){},expand(){},openInvoice(){window.__invoice=true}}};
  localStorage.setItem('vvr-lang',lang);
 },{initData,lang});
 await context.route(endpoint+'**',async route=>{
  const request=route.request();
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const {action,body}=request.postDataJSON()??{};
  calls.push({action,body});
  let data={};
  if(action==='login')data=players[who]===undefined?{token:'founders-session'}:{token:'founders-session',founders:players[who]};
  else if(action==='stars_offers')data={open:false,admin:false,balance:0,offers:[]};
  else if(action==='assortment')data={open:false,adsReady:false,adTokens:0,owned:[],vipUntil:null,season:null,offers:[],stage:1,funds:[],caps:{seals:40,shards:60,maxSeals:200,maxShards:800},bundles:[]};
  else if(action==='admin_unlock')data={status:'ok'};
  else if(action==='admin_status')data={role:'owner',flags:{stars_shop:false},history:[]};
  else if(action==='admin_founders')data=body.kind==='find'?{status:'ok',players:adminState.players}:body.kind==='state'?adminState:{status:'ok',entry:4,red:'165.5'};
  else return route.fulfill({status:503,headers,json:{error:'unavailable'}});
  await route.fulfill({json:data,headers});
 });
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Players start as real Telegram launches (the login happens at start); the admin check uses an isolated test profile.
 await page.goto(isolated?site+'?hero=founders-admin'+width:site);
 if(isolated)await page.waitForFunction(()=>window.__lootborn?.useGame);
 return {context,page,errors};
}

const open=(page,panel)=>page.evaluate(p=>window.__lootborn.useGame.getState().open(p),panel);

async function checkCard(page,label,lang){
 const r=await page.evaluate(()=>{const card=document.querySelector('.founders-card');const box=card.closest('.modal')?.getBoundingClientRect()??{left:0,right:innerWidth};
  return {scroll:document.documentElement.scrollWidth-innerWidth,
   wide:[card,...card.querySelectorAll('*')].filter(n=>{const b=n.getBoundingClientRect();return b.right>box.right+1||b.left<box.left-1}).map(n=>n.className||n.tagName),
   text:card.innerText,
   clash:(()=>{const badge=card.querySelector('.founders-badge')?.getBoundingClientRect();if(!badge)return [];
    return [...card.querySelectorAll('header strong, header small')].filter(n=>{const r=n.getBoundingClientRect();
     return r.left<badge.right&&r.right>badge.left&&r.top<badge.bottom&&r.bottom>badge.top}).map(n=>n.textContent)})()}});
 assert.ok(r.scroll<=0,label+' horizontal scroll');
 assert.deepEqual(r.wide,[],label+' card overflow');
 assert.deepEqual(r.clash,[],label+' badge covers the title');
 assert.match(r.text,/S\$s FOUNDERS/);
 assert.doesNotMatch(r.text,/Stars|⭐|купить|\bbuy\b/i,label+' no purchase on the card');
 if(lang==='en')assert.doesNotMatch(r.text,/[А-Яа-яЁё]/,label+' Cyrillic left on the EN card');
}

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 const loggedIn=async(page,calls)=>{for(let i=0;i<60&&!calls.some(c=>c.action==='login');i++)await page.waitForTimeout(250);
  assert.ok(calls.some(c=>c.action==='login'),'the game logs in at start');await page.waitForTimeout(500)};
 const heroPanel=async page=>{await page.locator('button.avatar').tap();await page.locator('.hero-sheet').waitFor()};
 try{
  for(const lang of ['ru','en'])for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const label=`${lang} ${width}`;
   // A founder, switches off: balance and status are always shown.
   const calls=[];
   const {context,page,errors}=await openGame(browser,{width,height,lang,who:'founder',calls});
   await loggedIn(page,calls);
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
   await heroPanel(page);
   const card=page.locator('.founders-card');
   await card.waitFor();
   await card.scrollIntoViewIfNeeded();
   await checkCard(page,label,lang);
   assert.match(await card.innerText(),/125\.5/);
   assert.equal(await card.locator('.founders-open').count(),0,label+' support closed: no line');
   if(shots)await card.screenshot({path:`${shots}/hero-card-${lang}-${width}.png`});
   if(shots&&width===390)await page.screenshot({path:`${shots}/hero-${lang}-${width}.png`});
   assert.ok(!calls.some(c=>c.action!=='login'&&/founders/.test(c.action)),label+' no FOUNDERS request of its own');
   assert.ok(!calls.some(c=>/invoice/.test(c.action)),label+' no invoice');
   assert.equal(await page.evaluate(()=>window.__invoice??false),false,label+' no payment window');
   assert.deepEqual(errors,[],label+' page errors');
   await context.close();

   // Others: support opened (with and without a balance), an ordinary player, an older server.
   for(const who of ['opened','permitted','plain','old']){
    const c2=[];
    const g=await openGame(browser,{width,height,lang,who,calls:c2});
    await loggedIn(g.page,c2);
    await heroPanel(g.page);
    const cards=await g.page.locator('.founders-card').count(),lines=await g.page.locator('.founders-line').count();
    if(who==='opened'||who==='permitted'){
     assert.equal(cards,1,label+' '+who+' card');
     await checkCard(g.page,label+' '+who,lang);
     assert.equal(await g.page.locator('.founders-open').count(),1,label+' '+who+' support line');
     assert.equal(lines,who==='opened'?1:0,label+' '+who+' header line');
     assert.equal(await g.page.locator('.founders-badge').count(),who==='opened'?1:0);
     if(shots)await g.page.locator('.founders-card').screenshot({path:`${shots}/hero-card-${who}-${lang}-${width}.png`});
    }else{
     assert.equal(cards,0,label+' '+who+' no card');
     assert.equal(lines,0,label+' '+who+' title unchanged');
    }
    assert.deepEqual(g.errors,[],label+' page errors '+who);
    await g.context.close();
   }
   console.log('ok',label);
  }

  // A player whose state was cached loses the card once the server says the section is hidden (e.g. after a reversal).
  {
   const calls=[];
   const {context,page}=await openGame(browser,{width:390,height:844,lang:'ru',who:'plain',calls});
   await loggedIn(page,calls);
   await page.evaluate(()=>localStorage.setItem('vvr-founders',JSON.stringify({red:'5',founder:true,open:false})));
   calls.splice(0);
   await page.reload();
   await page.locator('.founders-line').waitFor({timeout:5000}).catch(()=>undefined);
   await loggedIn(page,calls);
   assert.equal(await page.locator('.founders-line').count(),0,'stale cache cleared by login');
   assert.equal(await page.evaluate(()=>localStorage.getItem('vvr-founders')),null);
   await context.close();
  }

  // Owner: admin panel → Финансы → S$s FOUNDERS.
  for(const [width,height] of [[360,780],[430,932]]){
   const calls=[];
   const {context,page,errors}=await openGame(browser,{width,height,lang:'ru',who:'plain',calls,isolated:true});
   await open(page,'menu');
   const menu=page.getByRole('dialog',{name:'Меню',exact:true});
   for(let i=0;i<5;i++)await menu.getByRole('heading',{name:'Меню'}).click();
   await menu.getByLabel('Логин').fill('owner');await menu.getByLabel('Пароль').fill('secret-pass');
   await menu.getByRole('button',{name:'Войти'}).tap();
   await page.getByRole('button',{name:/Финансы/}).first().tap();
   const title=page.getByText('S$s FOUNDERS · красные алмазы');
   await title.waitFor();
   await page.getByText('165.5 USDT').waitFor();
   await page.getByText('Система S$s FOUNDERS').waitFor();
   assert.equal(await page.getByText(/курс|цена в Stars|уровни/).count(),0,'no Stars prices in the section');
   await title.evaluate(n=>n.scrollIntoView({block:'start'}));
   if(shots)await page.screenshot({path:`${shots}/admin-top-${width}.png`});
   // One search box: game name, @username or numeric ID.
   const box=page.getByPlaceholder('Имя, @username или ID');
   await box.fill('@bjorn');
   await page.getByRole('button',{name:'Найти',exact:true}).tap();
   const sent=()=>calls.some(c=>c.action==='admin_founders'&&c.body.kind==='find'&&c.body.query==='@bjorn');
   for(let t=0;t<50&&!sent();t++)await page.waitForTimeout(100);
   assert.ok(sent(),'search request sent');
   const results=page.getByLabel('Найденные игроки');
   await results.waitFor();
   // Each result: avatar (Telegram picture or the first letter), name, @username · ID, red balance.
   const first=results.getByRole('button').first();
   assert.match(await first.innerText(),/Бьорн[\s\S]*@bjorn_iron · ID 92077[\s\S]*125\.5/);
   assert.equal(await results.locator('.founders-avatar img').count(),1,'Telegram avatar shown');
   assert.equal(await results.getByRole('button').nth(1).locator('.founders-avatar').innerText(),'Х','letter when no avatar');
   await page.waitForFunction(()=>{const i=document.querySelector('.founders-avatar img');return i&&i.complete&&i.naturalWidth>0});
   if(shots){await box.evaluate(n=>n.scrollIntoView({block:'start'}));await page.screenshot({path:`${shots}/admin-search-${width}.png`});}
   await first.tap();
   // The chosen player: avatar, name, @username, ID and the current balance; the list closes.
   const chosen=page.getByLabel('Выбранный игрок');
   await chosen.waitFor();
   assert.equal(await results.count(),0,'results close after choosing');
   assert.match(await chosen.innerText(),/Бьорн[\s\S]*@bjorn_iron[\s\S]*ID 92077[\s\S]*Красные алмазы: 125\.5/);
   // Name, @username and ID are shown in full (nothing cut off) at phone width.
   assert.deepEqual(await chosen.locator('.founders-who > *').evaluateAll(ns=>ns.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.textContent)),[]);
   assert.equal(await chosen.locator('.founders-avatar.big img').count(),1);
   // The simple form: confirmed USDT (= red diamonds), the transfer's TXID (required) and the reason. USDT only.
   const form=chosen.locator('form.adm-form');
   assert.equal(await form.locator('select').count(),0,'no currency choice');
   assert.equal(await form.locator('details').count(),0,'nothing folded: three fields');
   assert.doesNotMatch(await chosen.innerText(),/Stars|TON|XTR|Лавк/,'USDT only, nothing of the shop');
   await form.getByRole('button',{name:'Начислить'}).tap();
   await form.getByText('Укажите сумму подтверждённой поддержки в USDT.').waitFor();
   await form.getByLabel('Поддержка, USDT (= красных алмазов)').fill('25,5');
   assert.equal(await form.getByRole('status').count(),0,'hint cleared while typing');
   await form.getByLabel('Основание').fill('Перевод 10 декабря');
   // No TXID, or one with spaces: not sent.
   await form.getByRole('button',{name:'Начислить'}).tap();
   await form.getByText('Укажите TXID перевода USDT (без пробелов).').waitFor();
   await form.getByLabel('TXID перевода').fill('abc def ghi');
   await form.getByRole('button',{name:'Начислить'}).tap();
   await form.getByText('Укажите TXID перевода USDT (без пробелов).').waitFor();
   await form.getByLabel('TXID перевода').fill(' 0x9f2c51ab77e0d4 ');
   if(shots){await chosen.evaluate(n=>n.scrollIntoView({block:'start'}));await page.screenshot({path:`${shots}/admin-credit-${width}.png`});}
   await form.getByRole('button',{name:'Начислить'}).tap();
   const dialog=page.getByRole('alertdialog',{name:'Подтверждение'});
   await dialog.getByText(/Начислить Бьорн \(@bjorn_iron · ID 92077\) 25\.5 красных алмазов за 25\.5 USDT\?/).waitFor();
   await dialog.getByText(/TXID: 0x9f2c51ab77e0d4/).waitFor();
   await dialog.getByText(/Основание: Перевод 10 декабря/).waitFor();
   assert.ok(!calls.some(c=>c.body?.kind==='credit'),'nothing sent before confirmation');
   await dialog.getByRole('button',{name:'Подтвердить'}).tap();
   await page.waitForFunction(()=>!document.querySelector('[role=alertdialog]'));
   const credits=()=>calls.filter(c=>c.action==='admin_founders'&&c.body.kind==='credit');
   assert.equal(credits().length,1,'credit sent once');
   const op=credits()[0].body.operation;
   assert.deepEqual({...credits()[0].body,operation:'-'},{kind:'credit',operation:'-',player:'11111111-1111-4111-8111-111111111111',
    usdt:25.5,paymentRef:'0x9f2c51ab77e0d4',reason:'Перевод 10 декабря'});
   // The form is cleared for the next credit, under a new operation.
   for(const label of ['Поддержка, USDT (= красных алмазов)','TXID перевода','Основание'])assert.equal(await form.getByLabel(label).inputValue(),'');
   await form.getByLabel('Поддержка, USDT (= красных алмазов)').fill('40');
   await form.getByLabel('TXID перевода').fill('EQ-second-transfer');
   await form.getByLabel('Основание').fill('Поддержка в октябре');
   await form.getByRole('button',{name:'Начислить'}).tap();
   await dialog.getByRole('button',{name:'Подтвердить'}).tap();
   await page.waitForFunction(()=>!document.querySelector('[role=alertdialog]'));
   assert.equal(credits().length,2);
   assert.notEqual(credits()[1].body.operation,op,'a new operation for a new credit');
   assert.equal(credits()[1].body.paymentRef,'EQ-second-transfer');
   await page.getByText(/История начислений/).first().tap();
   if(shots){await page.getByText(/История начислений/).first().evaluate(n=>n.scrollIntoView({block:'start'}));
    await page.screenshot({path:`${shots}/admin-history-${width}.png`});}
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'admin fits '+width);
   assert.deepEqual(errors,[],'admin page errors');
   await context.close();
   console.log('ok admin',width);
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
