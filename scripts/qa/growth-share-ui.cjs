// Test the native share invocation, not the public posting of a Story. All auth and community calls are mocked.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const origin='https://vvr-growth.test/';
const link='https://t.me/VikingRomeGame?startapp=ref_92177';
const referral={startParam:'ref_92177',rows:[],next:null,brotherhood:{
 enabled:true,rewards:{welcome:{inviter:{gems:1},invitee:{horn:1}},level:{},oath:{},legend:{}},
 incoming:null,outgoing:[],invited:0,active:0,wallet:{}
}};

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const lang of ['ru','en'])for(const [width,height,premium] of [[320,568,true],[360,780,false],[390,844,true],[430,932,false]]){
   const label=lang+' '+width;
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2});
   try{
    await context.route('https://telegram.org/**',route=>route.abort());
    // Keep assets local while testing the HTTPS-origin requirement of Telegram Stories.
    await context.route(origin+'**',async route=>{
     const u=new URL(route.request().url());
     const response=await route.fetch({url:new URL(u.pathname.slice(1)+u.search,site).href});
     await route.fulfill({response});
    });
    await context.addInitScript(({lang,premium})=>{
     const initData=new URLSearchParams({user:JSON.stringify({id:92177,first_name:'Sigrid',is_premium:premium})}).toString();
     window.__growthShares=[];window.__growthLinks=[];
     window.Telegram={WebApp:{initData,ready(){},expand(){},isVersionAtLeast:v=>v==='7.8',
      shareToStory(...args){window.__growthShares.push(args)},openTelegramLink(url){window.__growthLinks.push(url)}}};
     localStorage.setItem('vvr-lang',lang);
    },{lang,premium});
    const actions=[];
    await context.route(endpoint+'**',async route=>{
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
     if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
     const {action}=route.request().postDataJSON()??{};actions.push(action);
     if(action==='login')return route.fulfill({json:{token:'growth-session'},headers});
     if(action==='referrals')return route.fulfill({json:referral,headers});
     return route.fulfill({status:503,headers,json:{error:'unavailable'}});
    });
    const page=await context.newPage();
    await page.goto(origin);
    await page.locator('.hud').waitFor();
    await page.getByRole('button',{name:lang==='en'?/^Invit/:'Приглашение',exact:lang!=='en'}).first().tap();
    const story=page.getByRole('button',{name:lang==='en'?'Share in Telegram Stories':'Поделиться в Stories',exact:true});
    const arena=page.getByRole('button',{name:lang==='en'?'Invite to the Arena':'Позвать на Арену',exact:true});
    await story.waitFor();await arena.waitFor();
    assert.ok(actions.includes('referrals'),label+' existing referral response');
    for(const button of [story,arena]){
     await button.scrollIntoViewIfNeeded();
     const b=await button.boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=width+1,label+' button fits');
    }
    await story.tap();
    const [media,params]=await page.evaluate(()=>window.__growthShares[0]);
    assert.equal(media,origin+'art/vvr-invite-story.png');
    assert.ok(params.text.endsWith(link));
    assert.deepEqual(params.widget_link,premium?{url:link,name:lang==='en'?'Play':'Играть'}:undefined);
    assert.equal(await page.evaluate(async url=>{const response=await fetch(url);return response.ok&&response.headers.get('content-type')?.includes('image/png')},media),true,label+' story artwork served');
    await arena.tap();
    const share=new URL(await page.evaluate(()=>window.__growthLinks[0]));
    assert.equal(share.searchParams.get('url'),link);
    assert.equal(share.pathname,'/share/url');
    assert.ok(!actions.includes('brotherhood_claim'),label+' sharing never claims a reward');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' no horizontal overflow');
    console.log('PASS growth share',label);
   }finally{await context.close()}
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
