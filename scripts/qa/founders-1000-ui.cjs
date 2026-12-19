// FOUNDERS 1000 in the game UI against a mocked vvr-community (server rules: tests/pg/w066-founders-1000.sql).
// The login reply carries `founders.first1000` only while the owner has opened the campaign. A Founder sees the gold
// «Основатель» title in the header and on the hero card; everyone sees the public counter (verified players only)
// on the hero card and the Brotherhood invite screen; a full campaign says so; red diamonds keep their own line and card;
// a closed campaign or an older server shows nothing. No request of its own, nothing to buy.
// RU and EN at 320/360/390/430 px without horizontal overflow, Cyrillic or covered text.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`. QA_SHOTS=<dir> saves screenshots.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const shots=process.env.QA_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const initData='user='+encodeURIComponent(JSON.stringify({id:92177,first_name:'Сигрид'}));
const players={
 founder:{visible:false,first1000:{founder:true,count:10,limit:1000}},
 waiting:{visible:false,first1000:{founder:false,count:10,limit:1000}},
 full:{visible:false,first1000:{founder:false,count:1000,limit:1000}},
 patron:{visible:true,red:'40',founder:true,open:false,first1000:{founder:true,count:10,limit:1000}},
 closed:{visible:false},
 old:undefined,
};

async function openGame(browser,{width,height,lang,who,calls}){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 await context.route('https://telegram.org/**',route=>route.abort());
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
  if(action!=='login')return route.fulfill({status:503,headers,json:{error:'unavailable'}});
  await route.fulfill({json:players[who]===undefined?{token:'f1000-session'}:{token:'f1000-session',founders:players[who]},headers});
 });
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(site);
 return {context,page,errors};
}

async function fits(page,selector,label,lang,money=/Stars|⭐|купить|\bbuy\b|USDT/i){
 const r=await page.evaluate(sel=>{const card=document.querySelector(sel);const box=card.closest('.modal')?.getBoundingClientRect()??{left:0,right:innerWidth};
  return {scroll:document.documentElement.scrollWidth-innerWidth,text:card.innerText,
   wide:[card,...card.querySelectorAll('*')].filter(n=>{const b=n.getBoundingClientRect();return b.right>box.right+1||b.left<box.left-1}).map(n=>n.className||n.tagName),
   clash:(()=>{const badge=card.querySelector('.founder-title-badge')?.getBoundingClientRect();if(!badge)return [];
    return [...card.querySelectorAll('header strong, header small')].filter(n=>{const q=n.getBoundingClientRect();
     return q.left<badge.right&&q.right>badge.left&&q.top<badge.bottom&&q.bottom>badge.top}).map(n=>n.textContent)})()}},selector);
 assert.ok(r.scroll<=0,label+' horizontal scroll');
 assert.deepEqual(r.wide,[],label+' overflow');
 assert.deepEqual(r.clash,[],label+' badge covers the title');
 assert.doesNotMatch(r.text,money,label+' nothing to buy');
 if(lang==='en')assert.doesNotMatch(r.text,/[А-Яа-яЁё]/,label+' Cyrillic left');
 return r.text;
}

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 const loggedIn=async(page,calls)=>{for(let i=0;i<60&&!calls.some(c=>c.action==='login');i++)await page.waitForTimeout(250);
  assert.ok(calls.some(c=>c.action==='login'),'the game logs in at start');await page.waitForTimeout(500)};
 const heroPanel=async page=>{await page.locator('button.avatar').tap();await page.locator('.hero-sheet').waitFor()};
 // Back to the main screen (reload keeps the cached state), then the side button «Приглашение» / Invite.
 const invitePanel=async(page,lang)=>{await page.reload();await page.locator('.hud').waitFor();
  await page.getByRole('button',{name:lang==='en'?/^Invit/:'Приглашение',exact:lang!=='en'}).first().tap()};
 try{
  for(const lang of ['ru','en'])for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const label=`${lang} ${width}`;
   for(const who of Object.keys(players)){
    const calls=[];
    const {context,page,errors}=await openGame(browser,{width,height,lang,who,calls});
    await loggedIn(page,calls);
    const state=players[who]?.first1000;
    // First objective is readable, tappable and only promises a chance when the server says places remain.
    const start=page.locator('.battle-status.first-start');
    await start.waitFor();
    assert.equal(await start.getAttribute('aria-label'),lang==='en'?'Start your first battle':'Начать первый бой');
    assert.equal(await start.locator('#first-boss-goal').count(),who==='waiting'?1:0,label+' '+who+' goal visibility');
    const startBox=await start.evaluate(el=>{
     const b=el.getBoundingClientRect(),combat=document.querySelector('.combat-controls').getBoundingClientRect();
     return {height:b.height,width:b.width,below:b.bottom>combat.top,overflow:el.scrollHeight>el.clientHeight+1,
      hit:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')===el};
    });
    assert.ok(startBox.height>=44&&startBox.width>=44&&!startBox.below&&!startBox.overflow&&startBox.hit,label+' first action '+JSON.stringify(startBox));
    if(who==='waiting'){
     const goal=await start.locator('#first-boss-goal').innerText();
     assert.equal(goal,lang==='en'?'First boss — a chance to become a Founder':'Первый босс — шанс стать Основателем');
     if(shots)await start.screenshot({path:`${shots}/new-player-${lang}-${width}.png`});
    }
    // Header: the gold title for a Founder (the red-diamond line keeps priority for a studio patron).
    const title=page.locator('.founder-title');
    if(who==='founder'){
     await title.waitFor();
     assert.equal((await title.innerText()).trim(),lang==='en'?'ᚠ\nFounder':'ᚠ\nОснователь',label+' title text');
     const covered=await page.evaluate(()=>{const l=document.querySelector('.founder-title').getBoundingClientRect();
      return {out:l.right>innerWidth||l.left<0,buttons:[...document.querySelectorAll('.game button:not(.avatar):not(.power)')].filter(b=>[...(b.children.length?b.children:[b])].some(n=>{const r=n.getBoundingClientRect();
       return r.width&&r.left<l.right&&r.right>l.left&&r.top<l.bottom&&r.bottom>l.top})).map(b=>b.getAttribute('aria-label')||b.className)}});
     assert.deepEqual(covered,{out:false,buttons:[]},label+' header title covered');
     if(shots)await page.screenshot({path:`${shots}/header-${lang}-${width}.png`,clip:{x:0,y:0,width,height:Math.min(140,height)}});
    }else assert.equal(await title.count(),0,label+' '+who+' no header title');
    assert.equal(await page.locator('.founders-line').count(),who==='patron'?1:0,label+' '+who+' red line');
    await heroPanel(page);
    const card=page.locator('.first1000-card');
    if(state){
     await card.waitFor();await card.scrollIntoViewIfNeeded();
     const text=await fits(page,'.first1000-card',label+' '+who,lang);
     assert.match(text,new RegExp(`${lang==='en'?'Founders':'Основателей'} · ${state.count} / 1000`),label+' counter');
     assert.equal(await card.locator('.founder-title-badge').count(),state.founder?1:0,label+' '+who+' badge');
     assert.equal(await card.getAttribute('class'),state.founder?'first1000-card is-founder':'first1000-card');
     assert.equal(await card.locator('[role=progressbar]').getAttribute('aria-valuenow'),String(state.count));
     if(who==='full')assert.match(text,lang==='en'?/All 1000 Founder places are taken/:/Все 1000 мест Основателей заняты/);
     if(who==='waiting')assert.match(text,lang==='en'?/without another login/:/без нового входа/);
     if(shots)await card.screenshot({path:`${shots}/hero-card-${who}-${lang}-${width}.png`});
     if(who==='patron'){
      // Both cards; the donor badge is no longer called «Основатель».
      const red=await page.locator('.founders-card .founders-badge').innerText();
      assert.equal(red,lang==='en'?'Studio patron':'Покровитель студии',label+' patron badge');
      await fits(page,'.founders-card',label+' patron red card',lang,/Stars|⭐|купить|\bbuy\b/i);
     }
    }else assert.equal(await card.count(),0,label+' '+who+' no card');
    // Brotherhood invite screen: the same counter while places remain.
    await invitePanel(page,lang);
    const invite=page.locator('.first1000-invite');
    if(state&&state.count<1000){
     await invite.waitFor();
     const text=await fits(page,'.first1000-invite',label+' '+who+' invite',lang);
     assert.match(text,new RegExp(`FOUNDERS 1000 · ${lang==='en'?'Founders':'Основателей'} ${state.count} / 1000`));
     if(shots&&who==='waiting')await invite.screenshot({path:`${shots}/invite-${lang}-${width}.png`});
    }else{await page.waitForTimeout(300);assert.equal(await invite.count(),0,label+' '+who+' no invite counter')}
    assert.deepEqual([...new Set(calls.map(c=>c.action))].filter(a=>/founder/i.test(a)),[],label+' no request of its own');
    assert.equal(await page.evaluate(()=>window.__invoice??false),false,label+' no payment window');
    assert.deepEqual(errors,[],label+' '+who+' page errors');
    await context.close();
   }
   console.log('ok',label);
  }
  // Leave and come back: the cached title shows at once, and the next login reply replaces it (campaign closed → gone).
  {
   const calls=[];
   const {context,page}=await openGame(browser,{width:390,height:844,lang:'ru',who:'closed',calls});
   await loggedIn(page,calls);
   await page.evaluate(()=>localStorage.setItem('vvr-founders-1000',JSON.stringify({founder:true,count:5,limit:1000})));
   calls.splice(0);
   await page.reload();
   await loggedIn(page,calls);
   assert.equal(await page.locator('.founder-title').count(),0,'closed campaign clears the cached title');
   assert.equal(await page.evaluate(()=>localStorage.getItem('vvr-founders-1000')),null);
   await context.close();
  }
  console.log('ok leave-return');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
