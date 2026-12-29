// Test the native share invocation, not the public posting of a Story. All auth and community calls are mocked.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const origin=site;
const {mkdirSync}=require('node:fs');
const out=process.env.OUT||'.tmp/qa/victory';
mkdirSync(out,{recursive:true});
const player='00000000-0000-4000-8000-000000000001';
const token=Buffer.from(JSON.stringify({version:1,player,expires:Date.now()+3600000})).toString('base64url')+'.fixture';
const link='https://t.me/VikingRomeGame?startapp=ref_'+player;
const referral={startParam:'ref_'+player,rows:[],next:null,brotherhood:{
 enabled:true,rewards:{welcome:{inviter:{gems:1},invitee:{horn:1}},level:{},oath:{},legend:{}},
 incoming:null,outgoing:[],invited:0,active:0,wallet:{}
}};

(async()=>{
 require('tsx/cjs');
 const bot=require('../sim/bot.ts'),store=require('../../src/core/store.ts');
 bot.seedRandom(81);bot.playCampaign('berserker',4,{maxSeconds:1600});
 const save=store.exportSave();
 const browser=await chromium.launch({args:['--no-sandbox','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const lang of ['ru','en'])for(const [width,height,premium] of [[320,568,true],[360,780,false],[390,844,true],[430,932,false],[1280,800,false]]){
   const label=lang+' '+width;
   const context=await browser.newContext({viewport:{width,height},isMobile:width<500,hasTouch:true,deviceScaleFactor:2});
   try{
    await context.route(/^https?:\/\/(?!127[.]0[.]0[.]1:1879[12]\/)/,route=>route.abort());
    await context.addInitScript(({lang,premium,save})=>{
     const initData=new URLSearchParams({user:JSON.stringify({id:92177,first_name:'Sigrid',is_premium:premium})}).toString();
     const key='lootborn-codex-v1:telegram:92177';
     if(!localStorage.getItem(key))localStorage.setItem(key,save);
     navigator.canShare=()=>true;
     navigator.share=async d=>{window.__growthShares.push([d.files[0].size,d.text]);throw new DOMException('cancel','AbortError')};
     Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>window.copied=t}});
     window.__growthShares=[];window.__growthLinks=[];
     window.Telegram={WebApp:{initData,ready(){},expand(){},isVersionAtLeast:v=>v==='7.8',
      shareToStory(...args){window.__growthShares.push(args)},openTelegramLink(url){window.__growthLinks.push(url)}}};
     localStorage.setItem('vvr-lang',lang);
    },{lang,premium,save});
    const actions=[];let offline=true;
    await context.route(endpoint+'**',async route=>{
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
     if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
     const {action}=route.request().postDataJSON()??{};actions.push(action);
     if(action==='login')return route.fulfill({json:{token:token},headers});
     if(action==='referrals'&&!offline)return route.fulfill({json:referral,headers});
     return route.fulfill({status:503,headers,json:{error:'unavailable'}});
    });
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    const enter=async()=>{
     await page.goto(origin,{waitUntil:'domcontentloaded'});
     await page.locator('button.side[aria-label="'+(lang==='ru'?'Коллекция':'Collection')+'"]').tap();
     await page.locator('.collection-hub .compact-tabs button:nth-child(2)').tap();
     await page.locator('[data-victory-open]').tap();
    };
    try{
     await enter();
     await page.locator('.victory-preview button.action').first().waitFor();
     assert.equal(await page.locator('[data-chat]').count(),0);
     offline=false;
     await page.locator('.victory-preview button.action').first().tap();
     await page.locator('[data-photo]').waitFor();
     assert.equal(await page.evaluate(()=>window.__growthLinks.length),0);
     await page.locator('[data-photo]').tap();
     const [[size,text]]=await page.evaluate(()=>window.__growthShares);
     assert.ok(size>10000&&text.endsWith(link));
     assert.equal(await page.locator('[data-photo-warning]').count(),0);
     await page.evaluate(()=>navigator.share=async()=>{});
     await page.locator('[data-photo]').tap();
     await page.locator('[data-photo-warning]').waitFor();
     assert.equal(await page.evaluate(()=>window.__growthLinks.length),0);
     await page.locator('[data-copy]').tap();
     assert.equal(await page.evaluate(()=>window.copied),link);
     await page.locator('[data-chat]').tap();
     const [url]=await page.evaluate(()=>window.__growthLinks);
     assert.equal(new URL(url).searchParams.get('url'),link);
     await page.evaluate(()=>{delete window.Telegram.WebApp.openTelegramLink;navigator.clipboard.writeText=async()=>{throw Error()}});
     await page.locator('[data-chat]').tap();
     await page.locator('[data-copy]').tap();
     assert.equal(await page.locator('.victory-preview input').inputValue(),link);
     await enter();
     await page.locator('[data-photo]').waitFor();
     assert.equal(await page.evaluate(()=>window.__growthLinks.length+window.__growthShares.length),0);
     await page.screenshot({path:out+'/'+lang+'-'+width+'.png'});
     assert.equal(actions.some(a=>/claim|grant|payout/i.test(a)),false);
     console.log(label,'PASS');
    }catch(e){
     console.log(actions, (await page.locator('body').innerText()).slice(-400));
     await page.screenshot({path:out+'/failed.png'});throw e;
    }
   }finally{await context.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
