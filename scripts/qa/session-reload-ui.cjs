// A Mini App restored by Android reloads the page with the signature Telegram gave at launch. The server refuses it after ten
// minutes, so the shop must go on with the session of that launch; without one it says how to sign in again.
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`. QA_SHOTS=<dir> saves screenshots.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const catalog=require('../../src/data/shop-bundles.json');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const saveKey='lootborn-codex-v1:test:sessionqa';
const token=Buffer.from(JSON.stringify({version:1,player:'p',expires:Date.now()+11*3600_000})).toString('base64url')+'.c2ln';
const expired={ru:'Вход устарел: закройте игру и откройте её снова в Telegram',en:'Your sign-in has expired: close the game and open it again in Telegram'};

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  await Promise.all([[320,568,'ru'],[360,780,'en'],[390,844,'ru'],[430,932,'en']].map(async([width,height,lang])=>{
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
   const seed=require('./ui-fixture.cjs')(1,true);
   await context.route('https://telegram.org/**',route=>route.abort());
   await context.addInitScript(({saveKey,seed,lang})=>{
    const hash=sessionStorage.getItem('qa-launch')||'a'.repeat(64);
    const initData=new URLSearchParams({user:JSON.stringify({id:92014,first_name:'Астрид'}),auth_date:'1',hash}).toString();
    window.Telegram={WebApp:{initData,ready(){},expand(){},openInvoice(link,cb){window.__invoice=link;setTimeout(()=>cb('cancelled'),50)}}};
    localStorage.setItem('vvr-lang',lang);
    if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
   },{saveKey,seed,lang});
   let fresh=true,accepted=true;const refused=[];
   await context.route(endpoint,async route=>{
    const request=route.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const {action,body}=request.postDataJSON();
    const allowed=action==='login'?fresh:accepted&&request.headers().authorization==='Bearer '+token;
    if(!allowed){refused.push(action);await route.fulfill({status:401,json:{error:'session_required'},headers});return;}
    let data={};
    if(action==='login')data={token};
    if(action==='assortment')data={open:true,adsReady:false,adTokens:0,owned:[],vipUntil:null,season:null,offers:[{sku:'edition-vip',title:'Месячная карта · 30 дней',stars:250}],
     stage:120,funds:[],caps:{seals:0,shards:0,maxSeals:200,maxShards:800},bundles:catalog.filter(b=>b.cadence!=='carnival'&&!b.fund).map(b=>({sku:b.sku,stars:b.stars,available:true}))};
    if(action==='mail_inbox')data=[];
    if(action==='assortment_invoice')data={status:'ok',link:'https://t.me/$shop-'+body.sku};
    await route.fulfill({json:data,headers});
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const open=async()=>{await page.locator('.treasure-chest').waitFor({timeout:30000});await page.locator('.treasure-chest').tap()};
   const card=()=>page.locator('.chest-showcase [data-sku=edition-vip] .chest-buy');
   await page.goto(site+'?hero=sessionqa');await open();await card().waitFor({timeout:20000});
   // The same launch, reloaded after the signature has aged.
   fresh=false;await page.reload();await open();await card().waitFor({timeout:20000});
   assert.ok(refused.includes('login'),'the aged signature was refused');
   await card().tap();await page.locator('button.action').filter({hasText:/⭐\s*250/}).tap();
   await page.waitForFunction(()=>window.__invoice);
   assert.equal(await page.evaluate(()=>window.__invoice),'https://t.me/$shop-edition-vip');
   // Another launch (account) must not get this session; the shop explains what to do.
   await page.evaluate(()=>sessionStorage.setItem('qa-launch','b'.repeat(64)));
   await page.reload();await open();const note=page.locator('.chest-note').filter({hasText:expired[lang]});await note.waitFor({timeout:20000});
   assert.ok(await note.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'the note fits');
   if(process.env.QA_SHOTS)await page.screenshot({path:`${process.env.QA_SHOTS}/session-${width}.png`});
   // A session the server refuses is dropped, not offered again.
   await page.evaluate(()=>sessionStorage.removeItem('qa-launch'));accepted=false;
   await page.reload();await open();await page.locator('.chest-note').filter({hasText:expired[lang]}).waitFor({timeout:20000});
   assert.equal(await page.evaluate(()=>localStorage.getItem('vvr-community-session')),null);
   assert.deepEqual(errors,[]);
   console.log(`${width} ${lang}: shop and invoice after a reload, note for another launch, refused session dropped`);
   await context.close();
  }));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
