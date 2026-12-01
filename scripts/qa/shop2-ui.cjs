// Shop 2.0 in the game UI at 320/360/390/430 px against a local preview build and a mocked vvr-community:
// closed showcase (no purchase), open showcase (invoice for a bundle, the paid message), the full contents dialog,
// premium «Только здесь», the hero fund track and its one-time claim, and a Shop letter waiting for Horn room.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');
const catalog=require('../../src/data/shop-bundles.json');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const initData='user='+encodeURIComponent(JSON.stringify({id:92011,first_name:'Бьорн'}));
const saveKey='lootborn-codex-v1:telegram:92011';
const shots=process.env.QA_SHOTS;
const dow=((new Date().getUTCDay()+6)%7)+1;
const later=new Date(Date.now()+86400e3).toISOString();

function bundles(){
 return catalog.filter(b=>b.weekday===null||b.weekday===dow).filter(b=>b.sku!=='bundle-starter').map(b=>{
  const o={sku:b.sku,stars:b.stars,available:true};
  if(b.sku==='bundle-fund-3')Object.assign(o,{available:false,reason:'stage',stage:350});
  if(b.sku==='bundle-w-relic')Object.assign(o,{available:false,reason:'limit',availableAt:later});
  if(b.sku==='bundle-c-valhalla')Object.assign(o,{available:false,reason:'cap',availableAt:later});
  return o;
 });
}

// Every card readable: not squeezed, not clipped, not overlapping, its buy button inside it and wide enough.
async function assertCards(page,where){
 const bad=await page.evaluate(()=>{
  const out=[],cards=[...document.querySelectorAll('.bundle-card')].filter(c=>c.offsetParent),boxes=cards.map(c=>c.getBoundingClientRect());
  cards.forEach((c,i)=>{
   const r=boxes[i],sku=c.dataset.sku,text=c.querySelector('.bundle-text').getBoundingClientRect(),title=c.querySelector('.bundle-text strong').getBoundingClientRect();
   const buy=c.querySelector('.bundle-buy').getBoundingClientRect(),img=c.querySelector('.bundle-face img').getBoundingClientRect();
   if(r.width<128)out.push(sku+' narrow '+Math.round(r.width));
   if(text.width<90)out.push(sku+' text column '+Math.round(text.width));
   if(title.height>48)out.push(sku+' title wraps to '+Math.round(title.height)+'px');
   if(img.width<56)out.push(sku+' art '+Math.round(img.width));
   if(buy.width<60||buy.left<r.left-1||buy.right>r.right+1||buy.bottom>r.bottom+1)out.push(sku+' buy button');
   if(r.left<0||r.right>innerWidth+0.5)out.push(sku+' off screen');
   boxes.forEach((o,j)=>{if(j>i&&Math.min(r.right,o.right)-Math.max(r.left,o.left)>1&&Math.min(r.bottom,o.bottom)-Math.max(r.top,o.top)>1)out.push(sku+' overlaps '+cards[j].dataset.sku)});
  });
  return {out,count:cards.length};
 });
 assert.deepEqual(bad.out,[],where);
 assert.ok(bad.count>=5,where+' cards');
}

(async()=>{
 if(shots)mkdirSync(shots,{recursive:true});
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
   let open=false,invoices=[],claims=0;
   const seed=require('./ui-fixture.cjs')(1,true);
   seed.stage=120;seed.horn=50;seed.hornAt=Date.now();
   await context.route('https://telegram.org/**',route=>route.abort());
   await context.addInitScript(({initData,saveKey,seed})=>{
    window.Telegram={WebApp:{initData,ready(){},expand(){},openInvoice(link,cb){window.__invoice=link;setTimeout(()=>cb('paid'),50)}}};
    if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
   },{initData,saveKey,seed});
   await context.route(endpoint,async route=>{
    const request=route.request();
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const {action,body}=request.postDataJSON();
    let data={};
    if(action==='login')data={token:'shop-session'};
    if(action==='assortment')data={open,adsReady:false,adTokens:0,owned:[],vipUntil:null,season:null,offers:[],stage:120,funds:[],
     caps:{seals:40,shards:60,maxSeals:200,maxShards:800},bundles:bundles()};
    if(action==='assortment_invoice'){invoices.push(body.sku);data={status:'ok',link:'https://t.me/$shop-'+body.sku};}
    if(action==='stars_offers')data={open,admin:false,balance:0,offers:[]};
    if(action==='mail_inbox')data=[{id:'55555555-5555-4555-8555-555555555555',subject:'Дар воителя · Походы',body:'Спасибо за покупку в Лавке!',
     payload:{gems:120,horn:50,chaosite:120},createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+864e8).toISOString(),claimed:false}];
    if(action==='mail_claim')claims++;
    await route.fulfill({json:data,headers});
   });
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const button=name=>page.getByRole('button',{name,exact:true});
   await page.goto(site);
   await button('Магазин').waitFor({timeout:30000});
   await button('Магазин').tap();
   await button('Донат').tap();
   const store=page.getByRole('region',{name:'Telegram Stars'});
   // Closed: the showcase is visible, nothing can be bought.
   await store.getByText('Витрина открыта для просмотра · продажи наборов включит владелец игры.').waitFor();
   await store.getByRole('heading',{name:/Дары дня/}).waitFor();
   assert.equal(await store.locator('.bundle-buy:enabled').count(),0,'closed showcase sells nothing');
   assert.equal(await store.locator('.bundle-card').count()>=7,true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'special fits the screen');
   await assertCards(page,`special ${width}`);
   assert.ok(await store.locator('[data-tier="carnival"]').count()>=5,'carnival offers listed');
   if(shots){
    await store.locator('[data-sku="bundle-c-feast"]').scrollIntoViewIfNeeded();
    await page.screenshot({path:`${shots}/shop-carnival-${width}.png`});
    await store.locator('[data-sku="bundle-c-valhalla"]').scrollIntoViewIfNeeded();
    await page.screenshot({path:`${shots}/shop-valhalla-${width}.png`});
   }
   if(shots)await page.screenshot({path:`${shots}/shop-special-${width}.png`});
   await store.getByRole('button',{name:'Наборы',exact:true}).tap();
   await store.getByRole('heading',{name:'Премиальные комплекты'}).waitFor();
   await store.getByText(/Только здесь:.*Жетоны джекпота/).waitFor();
   await store.locator('[data-sku="bundle-w-relic"]').getByText(/Куплено · снова/).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'sets fit the screen');
   await assertCards(page,`sets ${width}`);
   if(shots)await page.screenshot({path:`${shots}/shop-sets-${width}.png`,fullPage:false});
   // Full contents of «Наследие Одина».
   await store.getByRole('button',{name:'Наследие Одина: состав и покупка'}).tap();
   const dialog=page.getByRole('dialog',{name:'Наследие Одина'});
   await dialog.getByText(/30 дней месячной карты/).waitFor();
   await dialog.getByText(/легендарный облик «Наследие Одина»/).waitFor();
   await dialog.getByText(/≈ 37\s301 самоцветов/).waitFor();
   if(shots&&width===390)await page.screenshot({path:`${shots}/shop-odin-${width}.png`});
   await dialog.getByRole('button',{name:'Закрыть карточку'}).first().tap().catch(async()=>{await page.keyboard.press('Escape')});
   // Open: buy today's «Дар воителя»; the invoice is for that bundle and the paid message promises the letter.
   open=true;
   await store.getByRole('button',{name:'Особое',exact:true}).tap();
   const middle=catalog.find(b=>b.sku===`bundle-d${dow}-m`);
   await store.getByRole('button',{name:`Купить · ${middle.title} · 100 Stars`}).tap();
   await store.getByText('Оплата прошла · награды придут письмом в Почту').waitFor();
   assert.deepEqual(invoices,[middle.sku]);
   // Hero fund I: free steps up to stage 120 claimed once.
   const gems=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).gems,saveKey);
   await store.getByRole('button',{name:/^Награды фонда/}).first().tap();
   const fund=page.getByRole('dialog',{name:'Фонд I «Путь дружинника»'});
   await fund.getByText('Ваш этап: 120. Платная дорожка — после покупки фонда.').waitFor();
   if(shots&&width===390)await page.screenshot({path:`${shots}/shop-fund-${width}.png`});
   await fund.getByRole('button',{name:/^Забрать · 4$/}).tap();  // free rewards at stages 20, 30, 60, 100
   await fund.getByRole('button',{name:'Нет готовых наград'}).waitFor();
   await page.waitForFunction(([key,before])=>JSON.parse(localStorage.getItem(key)).gems===before+200,[saveKey,gems]);
   await page.keyboard.press('Escape');
   // A Shop letter with 50 Horn charges waits while the Horn is full: nothing is claimed or lost.
   await page.keyboard.press('Escape');
   await button('Почта').tap();
   await page.getByText('Дар воителя · Походы').waitFor();
   await page.getByRole('button',{name:'Забрать',exact:true}).first().tap();
   await page.getByText(/Освободите место в Роге: в письме 50 зарядов, свободно 0/).waitFor();
   assert.equal(claims,0,'the server claim is not sent while the Horn is full');
   assert.deepEqual(errors,[]);
   console.log(`${width} px: closed and open showcase, contents, invoice, fund claim, Horn guard`);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
