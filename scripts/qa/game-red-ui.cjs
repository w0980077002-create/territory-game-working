// Shipyard Rubies (game reds) against a mocked W066 route (the server rules are covered by tests/pg/w066-game-red.sql):
// server balance and claim, seal trade with a lost answer retried under the same operation (seals once),
// insufficient balance, the closed feature (no local fallback, local reds unspendable), the owner's reset
// mirrored on the save, no Cyrillic left on the EN Shipyard, RU and EN at 320/360/390/430 px without horizontal overflow. Run against `vite preview` (BASE_URL)
// built with VITE_VVR_COMMUNITY_URL=http://127.0.0.1:18792/functions/v1/vvr-community.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint='http://127.0.0.1:18792/functions/v1/vvr-community';
const shots=process.env.QA_SHOTS;
const run='11111111-2222-4333-8444-555555555555';
const rules={perLevelHour:1,maxStoredHours:12,sealPrice:20,maxSeals:50,maxShips:3,maxLevel:5};

function server({enabled=true,reset={applied:[],restored:[]}}={}){
 const s={balance:65,levels:[3,2],stored:7.4,journal:new Map(),calls:[],dropNextSeal:false};
 const reply=extra=>({status:'ok',balance:s.balance,levels:s.levels,stored:s.stored,rate:5,serverNow:new Date().toISOString(),rules,reset,...extra});
 return {s,handle(body){
  s.calls.push(body);
  if(!enabled)return {status:'disabled',reset};
  if(body.kind==='state')return reply();
  const old=s.journal.get(body.operationId);
  if(old)return reply({operation:{...old,repeated:true}});
  if(body.kind==='claim'){
   const whole=Math.floor(s.stored);if(whole<=0)return reply({result:'nothing'});
   s.balance+=whole;s.stored-=whole;
   const op={id:body.operationId,kind:'claim',delta:whole,detail:{produced:whole}};s.journal.set(body.operationId,op);
   return reply({result:'ok',operation:{...op,repeated:false}});
  }
  const cost=body.count*20;if(s.balance<cost)return reply({result:'insufficient'});
  s.balance-=cost;
  const op={id:body.operationId,kind:'seal',delta:-cost,detail:{seals:body.count}};s.journal.set(body.operationId,op);
  return reply({result:'ok',operation:{...op,repeated:false}});
 }};
}

async function open(browser,{width,height,lang,mock,red=0,visitYard=true}){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.route(endpoint+'**',async route=>{
  const req=route.request();
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  const {action,body}=JSON.parse(req.postData()||'{}');
  const headers={'access-control-allow-origin':'*','content-type':'application/json'};
  if(action==='login')return route.fulfill({status:200,headers,body:JSON.stringify({token:'qa'})});
  if(action!=='game_red')return route.fulfill({status:503,headers,body:'{"error":"unavailable"}'});
  const answer=mock.handle(body);
  if(body.kind==='seal'&&mock.s.dropNextSeal){mock.s.dropNextSeal=false;return route.abort('connectionreset');}
  return route.fulfill({status:200,headers,body:JSON.stringify(answer)});
 });
 await context.addInitScript(({lang,red})=>{
  window.Telegram={WebApp:{initData:'user='+encodeURIComponent(JSON.stringify({id:92090,first_name:'QA'})),ready(){},expand(){}}};
  localStorage.setItem('vvr-lang',lang);
  sessionStorage.setItem('vvr-red-qa',String(red));
 },{lang,red});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(site+'?hero=redqa-'+width+lang);
 await page.waitForFunction(()=>window.__lootborn?.useGame);
 await page.evaluate(red=>window.__lootborn.useGame.getState().mutate(p=>{p.redDiamonds=red}),red);
 if(visitYard)await page.evaluate(()=>window.__lootborn.useGame.getState().open('shipyard'));
 return {context,page,errors};
}

const seals=page=>page.evaluate(()=>window.__lootborn.useGame.getState().p.saga?.n['res:seal']??0);
const card=page=>page.locator('section[aria-label="Драккары старого флота"], section[aria-label="Old fleet drakkars"]').first();
async function fits(page,label){
 const r=await page.evaluate(()=>{
  const box=document.querySelector('.naval-card')?.getBoundingClientRect();
  const wide=[...document.querySelectorAll('.naval-card *')].filter(n=>n.getBoundingClientRect().right>innerWidth+1).map(n=>n.className||n.tagName);
  return {scroll:document.documentElement.scrollWidth-innerWidth,left:box?.left,right:box?.right,width:innerWidth,wide};
 });
 assert.ok(r.scroll<=0,label+' horizontal scroll '+JSON.stringify(r));
 assert.ok(r.left>=0&&r.right<=r.width+1,label+' card inside '+JSON.stringify(r));
 assert.deepEqual(r.wide,[],label+' overflow');
}

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  // A pending seal trade belongs to ShipyardRed, never the return summary.
  {
   const mock=server();
   const {page,context,errors}=await open(browser,{width:320,height:760,lang:'ru',mock,red:937,visitYard:false});
   await page.evaluate(operationId=>sessionStorage.setItem('vvr-game-red-op',JSON.stringify({operationId,kind:'seal',count:1})),run);
   await page.locator('nav.bottom button:first-child').tap();
   const state=()=>page.evaluate(()=>window.__lootborn.useGame.getState().p);
   const before=await state();
   for(let i=0;i<2;i++){
    await page.locator('.mine-overview').tap();
    const summary=page.locator('.return-summary');
    await summary.waitFor();
    assert.match(await summary.innerText(),/Проверить/);
    assert.doesNotMatch(await summary.innerText(),/937/);
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.keyboard.press('Escape');
    await summary.waitFor({state:'detached'});
    assert.deepEqual(await state(),before);
    assert.equal(mock.s.calls.length,0);
   }
   await page.locator('.mine-overview').tap();
   await page.locator('.return-summary .context-body button').last().tap();
   await page.waitForFunction(()=>sessionStorage.getItem('vvr-game-red-op')===null);
   assert.equal(mock.s.calls.filter(c=>c.kind==='seal'&&c.operationId===run).length,1);
   assert.equal(mock.s.balance,45);
   assert.equal(await seals(page),(before.saga?.n?.['res:seal']??0)+1);
   assert.deepEqual(errors,[]);await context.close();
  }
  for(const lang of ['ru','en'])for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const label=lang+' '+width;
   // Server mode: balance, claim, trade with a lost answer, insufficient balance.
   const mock=server();
   const {context,page,errors}=await open(browser,{width,height,lang,mock,red:340});
   const text=lang==='ru'?{bal:/^Рубины Верфи: 65$/,claim:/Забрать рубины · 7/,trade:/^Обменять · 20 рубинов$/,all:/Обменять все/,lost:/Нет связи/,got:/Получено печатей призыва: 1/}
    :{bal:/^Shipyard Rubies: 65$/,claim:/Claim rubies · 7/,trade:/^Trade · 20 rubies$/,all:/Trade all/,lost:/No connection/,got:/Summon seals received: 1/};
   await card(page).getByText(text.bal).waitFor();
   assert.equal(mock.s.calls[0].kind,'state');
   assert.deepEqual(mock.s.calls[0].legacyLevels,[1]);
   assert.equal(mock.s.calls[0].legacyBalance,340,'the device reports its local balance once as evidence');
   await fits(page,label);
   // The Shipyard currency is named apart from the backed red diamonds.
   const labels=lang==='ru'?[/^Драккары · Рубины Верфи$/,/^Игровая валюта · без вывода · 5 в час · запас до 60$/,/^20 рубинов → 1 печать призыва$/]
    :[/^Drakkars · Shipyard Rubies$/,/^Game currency · no withdrawal · 5 per hour · stock up to 60$/,/^20 rubies → 1 summon seal$/];
   for(const l of labels)await card(page).getByText(l).waitFor();
   // Berth levels are the device fleet for voyages; the note names the server fleet that mines rubies.
   await card(page).getByText(lang==='ru'?'Суда на причалах (ур. 1) ходят в морские походы на этом устройстве. Рубины Верфи добывает флот на сервере: ур. 3, ур. 2.'
    :'Ships at the berths (lv. 1) sail voyages on this device. Shipyard Rubies are mined by the server fleet: lv. 3, lv. 2.',{exact:true}).waitFor();
   assert.doesNotMatch(await card(page).innerText(),/красн|алмаз|red diamond/i,label+' old currency name');
   if(shots)await page.screenshot({path:`${shots}/server-${label.replace(' ','-')}.png`});
   await card(page).getByRole('button',{name:text.claim}).tap();
   await card(page).getByText(lang==='ru'?/^Рубины Верфи: 72$/:/^Shipyard Rubies: 72$/).waitFor();
   const before=await seals(page);
   mock.s.dropNextSeal=true;
   await card(page).getByRole('button',{name:text.trade}).tap();
   await card(page).getByText(text.lost).waitFor();
   assert.equal(await seals(page),before,'no seal without a confirmed answer');
   await card(page).getByRole('button',{name:text.trade}).tap();
   await card(page).getByText(text.got).waitFor();
   const sealCalls=mock.s.calls.filter(c=>c.kind==='seal');
   assert.equal(sealCalls.length,2);assert.equal(sealCalls[0].operationId,sealCalls[1].operationId,'retry keeps the operation id');
   assert.equal(await seals(page),before+1,'one seal for one operation');
   assert.equal(mock.s.balance,52);
   await card(page).getByRole('button',{name:text.all}).tap();
   await card(page).getByText(lang==='ru'?/^Рубины Верфи: 12$/:/^Shipyard Rubies: 12$/).waitFor();
   assert.equal(await seals(page),before+3);
   assert.equal(await card(page).getByRole('button',{name:text.trade}).count(),0,'trade disabled text when short');
   assert.equal(await page.evaluate(()=>window.__lootborn.useGame.getState().p.redDiamonds),340,'server trades never touch the local balance');
   await fits(page,label+' after trade');
   assert.deepEqual(errors,[]);await context.close();

   // Closed feature: the server build never falls back to the local block, local reds stay unspendable,
   // and the owner's reset is still mirrored on the save (an old copy or another device gains nothing).
   const closed=server({enabled:false,reset:{applied:[run],restored:[]}});
   const local=await open(browser,{width,height,lang,mock:closed,red:340});
   await local.page.waitForFunction(()=>window.__lootborn.useGame.getState().p.redResets?.applied?.length===1);
   const p=await local.page.evaluate(()=>window.__lootborn.useGame.getState().p);
   assert.equal(p.redDiamonds,0);assert.equal(p.redResets.backup[run].red,340);
   await card(local.page).getByText(lang==='ru'?/откроется после запуска/:/opens after launch/).waitFor();
   assert.doesNotMatch(await card(local.page).innerText(),/красн|алмаз|red diamond/i,label+' closed card name');
   assert.equal(await card(local.page).getByRole('button').count(),0,'no claim or trade while closed');
   // A forged local balance cannot be claimed or traded through the store either.
   const forged=await local.page.evaluate(()=>{const g=window.__lootborn.useGame.getState();g.mutate(q=>{q.redDiamonds=5000});
    const seals=g.p.saga?.n['res:seal']??0;g.shipAction?.('trade');g.shipAction?.('claim');const n=window.__lootborn.useGame.getState().p;
    return {red:n.redDiamonds,seals:n.saga?.n['res:seal']??0,before:seals}});
   assert.equal(forged.red,5000);assert.equal(forged.seals,forged.before,'local trade is blocked in a server build');
   await card(local.page).getByText(lang==='ru'?/^Рубины на устройстве: 5\s000 · сохранены, не тратятся$/:/^Rubies on this device: 5\s000 · kept, not spendable$/).waitFor();
   await fits(local.page,label+' closed');
   if(lang==='en'){
    const cyr=await local.page.evaluate(()=>{const root=document.querySelector('[data-panel="shipyard"]')||document.body;
     const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),r=[];let n;
     while(n=w.nextNode())if(/[А-Яа-яЁё]/.test(n.textContent)&&n.parentElement.offsetParent!==null&&!n.parentElement.closest('[translate="no"]'))r.push(n.textContent.trim());
     for(const e of root.querySelectorAll('.naval-panel [aria-label], .harbor-scene [aria-label]')){const v=e.getAttribute('aria-label');if(/[А-Яа-яЁё]/.test(v))r.push('@'+v)}
     return r});
    assert.deepEqual(cyr,[],label+' untranslated Shipyard text');
   }
   assert.deepEqual(local.errors,[]);await local.context.close();
  }
  console.log('Shipyard reds: server claim and trade, lost answer once, closed card, reset and EN text at 320–430 px, RU and EN');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
