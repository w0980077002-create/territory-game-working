// Real game ranking panel, mocked signed community endpoint. No live service or actual account.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const initData='user='+encodeURIComponent(JSON.stringify({id:99381011,first_name:'QA'}));
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const lang of ['ru','en'])for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
   try{
    const seed=require('./ui-fixture.cjs')(1,true);
    await context.route('https://telegram.org/**',route=>route.abort());
    await context.addInitScript(({initData,lang,seed})=>{
     window.Telegram={WebApp:{initData,ready(){},expand(){}}};
     localStorage.setItem('vvr-lang',lang);localStorage.setItem('lootborn-codex-v1:telegram:99381011',JSON.stringify(seed));
    },{initData,lang,seed});
    let faction=null,enabled=true,writes=0;
    await context.route(endpoint+'**',async route=>{
     const req=route.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
     const {action,body}=req.postDataJSON()??{};
     if(action==='login')return route.fulfill({headers,json:{token:'qa-faction'}});
     if(action==='ranking')return route.fulfill({headers,json:{season:null,seasons:[],rows:[]}});
     if(action==='faction_week'){
      assert.equal(req.headers().authorization,'Bearer qa-faction');
      if(body.faction){assert.deepEqual(body,{faction:'viking',weekStart:'2026-12-21'});writes++;faction=body.faction;}
      return route.fulfill({headers,json:enabled?{enabled:true,weekStart:'2026-12-21',weekEnd:'2026-12-28',
       faction,eligible:true,qualified:!!faction,viking:faction?8:7,rome:4,selection:'ok'}:{enabled:false}});
     }
     return route.fulfill({status:503,headers,json:{}});
    });
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(site);
    await page.getByRole('button',{name:/^(Меню|Menu)$/}).click();
    await page.getByRole('button',{name:/^(Рейтинги|Rankings)$/}).click();
    const card=page.locator('.faction-week');await card.waitFor();
    assert.match(await card.innerText(),lang==='en'?/Battle of factions/:/Битва сторон/);
    if(lang==='en')assert.doesNotMatch(await card.innerText(),/[А-Яа-яЁё]/);
    await card.getByRole('button',{name:lang==='en'?'Vikings':'Викинги',exact:true}).click();
    await card.getByRole('button',{name:lang==='en'?'Confirm: Vikings':'Подтвердить: Викинги'}).click();
    await card.getByText(lang==='en'?'Your point is counted.':'Твой вклад засчитан.',{exact:false}).waitFor();
    assert.equal(writes,1);
    assert.equal(await card.getByRole('button').count(),0);
    assert.equal(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth+1),true);
    enabled=false;
    await page.getByRole('button',{name:lang==='en'?'Refresh':'Обновить',exact:true}).click();
    await card.waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    console.log('ok faction week',lang,width);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
