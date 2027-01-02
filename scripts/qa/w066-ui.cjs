const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const campaign=endpoint.replace(/vvr-community\/?$/,'vvr-campaign');
const arenaOrigin=process.env.ARENA_ORIGIN||'http://127.0.0.1:18793';
const initData='user='+encodeURIComponent(JSON.stringify({id:92001,first_name:'Алиса'}))+'&start_param=ref_11111111-1111-1111-1111-111111111111';
const saveKey='lootborn-codex-v1:telegram:92001';
const listing='11111111-1111-1111-1111-111111111111';
const welcomeAward='22222222-2222-4222-8222-222222222222';
const oathAward='33333333-3333-4333-8333-333333333333';
const invitee='44444444-4444-4444-8444-444444444444';
const worldBoss='http://127.0.0.1:18794/functions/v1/vvr-world-boss';
const fullHorn=require('../../config/test-balance.v1.json').horn_test_settings.maximum_charges;
const rewards={
 welcome:{invitee:{gold:2000,gems:100,horn:20,chaosite:30,rune_scrolls:40,summon_seals:3},inviter:{gems:25}},
 level:{10:{gems:50,chaosite:20}},oath:{1:{gems:10},3:{chaosite:30},5:{summon_seals:3},7:{gems:50,relic_shards:5}},
 legend:{1:{title:'comrade',resources:{gems:50,summon_seals:5}}},
};

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],
  executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
   try{
    await context.route('https://telegram.org/**',route=>route.abort());
    const seed=require('./ui-fixture.cjs')(1,true);
    seed.horn=fullHorn;
    seed.arenaConsumables={valkyrie:3};
    await context.addInitScript(({initData,saveKey,seed})=>{
     window.Telegram={WebApp:{initData,ready(){},openTelegramLink(link){window.sharedBrotherhood=link;}}};
     if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
    },{initData,saveKey,seed});
    await context.route(worldBoss,async route=>{
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type'};
     if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
     assert.equal(route.request().postDataJSON().initData,initData);
     await route.fulfill({json:{serverNow:new Date().toISOString(),event:null,history:[],mail:[],isAdmin:true},headers});
    });
    let arenaSearch,emptyPodium=false;
    const bought={potion:0,tear:width===320?0:2},prices={potion:30,tear:36};
    let gold=66;
    await context.route(arenaOrigin+'/arena-api/**',async route=>{
     const request=route.request();
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization,x-arena-tab'};
     if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
     if(request.url().endsWith('/auth')){
      assert.deepEqual(request.postDataJSON(),{initData});
      await route.fulfill({json:{token:'arena-fixture-session'},headers});return;
     }
     assert.equal(request.headers().authorization,'Bearer arena-fixture-session');
     if(request.url().endsWith('/live/consumables')){
      if(request.method()==='POST'){
       const {operation,stage,price,item}=request.postDataJSON();
       assert.ok(Object.hasOwn(prices,item));
       assert.match(operation,/^[a-f0-9-]{36}$/);
       assert.equal(stage,1);
       assert.equal(price,prices[item]);
       bought[item]++;gold-=price;
      }
      await route.fulfill({json:{stage:1,prices,gold,stock:bought,reserved:{}},headers});
      return;
     }
     if(request.url().endsWith('/live/join')){
      const {mode,build}=request.postDataJSON();
      assert.equal(build.hero,seed.heroClass);
      assert.equal(build.level,seed.level);
      assert.ok(build.stats.attack>0);
      arenaSearch={id:listing,mode,deadline:Date.now()+20_000,names:['Алиса'],control:true,revision:0};
     }
     if(request.url().endsWith('/live/cancel'))arenaSearch=undefined;
     await route.fulfill({json:{now:Date.now(),search:arenaSearch},headers});
    });
    let loginCalls=0,referrals=[],referralReads=0,attempts=0,sentEnabled;
    let enabled=true,days=0,awards=[],wallet={};
    let pendingGift,soloDebits=0,soloAcks=0;
    await context.route(campaign,async route=>{
     const request=route.request();
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
     if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
     assert.equal(request.headers().authorization,'Bearer isolated-session');
     const {action,operation}=request.postDataJSON();
     if(action==='solo_open'&&!pendingGift&&soloDebits===0){
      soloDebits++;
      const {horn,...resources}=wallet;
      wallet={horn};
      pendingGift={id:operation,item:{id:'brotherhood-solo:'+operation,resources}};
     }
     if(action==='solo_ack'){
      assert.equal(operation,pendingGift.id);
      soloAcks++;
      if(soloAcks===1)return route.fulfill({status:503,headers,json:{}});
      pendingGift=null;
      return route.fulfill({headers,json:{status:'delivered'}});
     }
     if(action==='solo_state'||action==='solo_open'){
      const {horn:_,...available}=wallet;
      return route.fulfill({headers,json:{status:'ok',available,wallet,pending:pendingGift??null}});
     }
     return route.fulfill({headers,json:{status:'ineligible'}});
    });
    let balance=100,posted='',trade,chatPost,guild=null,claimed=false,equipped=null,enhanced=false,premium=15,premiumOrders=new Map(),premiumClosed=false,adminUnlocked=false,adminCalls=[],mailSent=[],promos=[],promoTries=[],tracked=[],adShown=false;
    await context.route(endpoint,async route=>{
     const request=route.request();
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
     if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
     const {action,body}=request.postDataJSON();
     assert.equal(request.headers().authorization,action==='login'?undefined:'Bearer isolated-session');
     let data;
     if(action==='login'){loginCalls++;assert.deepEqual(body,{initData});data={token:'isolated-session'};}
     if(action==='referrals'){
      referralReads++;
      assert.deepEqual(body,{});
      data={startParam:'ref_'+listing,rows:referrals,next:null,brotherhood:{
       enabled,rewards,invited:referrals.length,active:referrals.length,wallet,
       incoming:{id:invitee,inviterId:listing,name:'Пригласивший игрок',days,active:days>0,awards},
       outgoing:referrals.map(row=>({id:row.id,inviterId:listing,name:row.name,active:true,days:3,awards:[]})),
      }};
     }
     if(action==='brotherhood_claim'){
      assert.deepEqual(body,{award:welcomeAward});
      attempts++;
      wallet={...rewards.welcome.invitee};
      awards=awards.map(award=>award.id===welcomeAward?{...award,received:true}:award);
      if(attempts===1){await route.fulfill({status:503,json:{},headers});return;}
      data={status:'received',wallet};
     }
     if(action==='brotherhood_admin'){
      if(body.enabled!==undefined){sentEnabled=body.enabled;enabled=body.enabled;}
      data={enabled,invited:2,active:2,tiers:{'oath:1':1},issued:{gems:125},rejections:{self_referral:1}};
     }
     if(action==='auction')data={gold:balance,
      equipment:{attack:equipped?enhanced?111:110:100,equipped,enhancements:{[listing]:{rank:enhanced?1:0,cost:enhanced?130:100}}},
      items:balance!==100?[{id:listing,catalogId:'world-boss-trophy'}]:[],history:[],
      listings:balance===100?[{id:listing,catalogId:'world-boss-trophy',price:60,mine:false}]:[]};
     if(action==='trade'){trade=body;balance=40;data={};}
     if(action==='equip'){
      assert.deepEqual(body,{item:listing});
      equipped=body.item;balance=140;data={attack:110,equipped};
     }
     if(action==='enhance'){
      assert.equal(body.item,listing);assert.equal(body.expectedRank,0);
      assert.match(body.operationId,/^[a-f\d-]{36}$/);
      enhanced=true;balance-=100;data={rank:1};
     }
     if(action==='chat')data={moderator:false,messages:posted?[{id:1,name:'Алиса',text:posted,at:new Date().toISOString()}]:[]};
     if(action==='post'){chatPost=body;posted=body.text;data={};}
     if(action==='guild')data={directory:[],guild,quests:guild?[{
      id:listing,name:'Общая битва',damage:200,target:200,gold:50,canClaim:!claimed,claimed,
     }]:[]};
     if(action==='guild_boss_claim'){
      assert.deepEqual(body,{eventId:listing});
      claimed=true;data={firstClaim:true};
     }
     if(action==='guild_roster'){
      if(body.kind==='create')guild={id:listing,name:body.name,role:'leader',members:[{name:'Алиса',role:'leader'}],applications:[]};
      if(body.kind==='leave')guild=null;
      data={directory:[],guild};
     }
     if(action==='premium_wallet'){
      const offers=[{sku:'horn-10',price:10,resource:'horn',amount:10}];
      if(!body.sku)data={status:'ok',balance:premium,offers,...(premiumClosed?{purchaseAvailable:false}:{})};
      else if(premiumOrders.has(body.operationId))data=premiumOrders.get(body.operationId);
      else if(premium<10)data={status:'insufficient',balance:premium};
      else{premium-=10;data={status:'ok',balance:premium,receipt:{...offers[0],operationId:body.operationId}};premiumOrders.set(body.operationId,data);}
     }
     if(action==='track'){
      assert.ok(Array.isArray(body.events)&&body.events.length>=1&&body.events.length<=25);
      for(const event of body.events){
       assert.ok(/^[0-9a-f-]{36}$/.test(event.session));
       assert.ok(!JSON.stringify(event).includes(initData),'no Telegram data in analytics');
      }
      tracked.push(...body.events);data={stored:body.events.length};
     }
     if(action==='stars_offers')data={open:!!process.env.QA_STARS_OPEN,admin:false,balance:process.env.QA_STARS_OPEN?120:0,offers:[
      ['gems-100',50,200,true],['gems-320',150,640,true],['gems-550',250,550,false],['gems-1150',500,2300,true],['gems-2400',1000,4800,true],
      ['gems-6200',2500,12400,true],['gems-13000',5000,26000,true],['support-50',50,0,false],['support-250',250,0,false],['support-1000',1000,0,false]]
      .map(([sku,stars,gems,bonus])=>({sku,kind:sku.startsWith('support')?'support':'gems',title:sku,stars,gems,bonus}))};
     if(action==='rewarded_ad')data={status:'ok',attempt:'0f8e5a2c-1111-4222-8333-444455556666',zone:'123456',sdk:'https://sdk.qa.invalid/monetag.js'};
     if(action==='rewarded_claims')data={status:'ok',receipts:adShown?[{attempt:'0f8e5a2c-1111-4222-8333-444455556666',day:'2026-11-29',n:1}]:[]};
     if(action==='assortment')data=process.env.QA_STARS_OPEN?{open:true,adsReady:true,adTokens:0,owned:['edition-flag'],vipUntil:null,season:null,
      offers:[['edition-north','Северный набор',150],['edition-rome','Римский набор',150],['edition-vip','Месячная карта · 30 дней',250],['edition-pass','Сезонный пропуск',500],['edition-flag','Флаг морехода',100]]
       .map(([sku,title,stars])=>({sku,title,stars}))}:{open:false,adsReady:false,adTokens:0,owned:[],vipUntil:null,season:null,offers:[]};
     if(action==='shipyard_paid')data={status:'ok',open:!!process.env.QA_STARS_OPEN,ship:null,blue:0,gold:0,materials:0,seals:0};
     if(action.startsWith('admin_'))adminCalls.push(action);
     if(action==='admin_analytics')data={days:body.days??14,newPlayers:4,activePlayers:9,funnel:{m5:3,m15:2,m30:1},
      d1:{eligible:4,returned:2},d7:{eligible:2,returned:1},battles:{campaign:{count:40,wins:31}},
      purchases:[{sku:'horn',currency:'gems',count:3,total:300}],errors:[{code:'typeerror',count:2,players:1,example:'x is undefined'}],
      ads:{started:5,confirmed:4,players:2},scope:body.scope??'real',
      accounts:{coverageFrom:'2026-11-28T06:08:45Z',created:5,entered:4,firstEntry:4},d1Calendar:{eligible:4,returned:2},return24h:{eligible:5,returned:1}};
     if(action==='admin_players')data=[{id:'11111111-1111-4111-8111-111111111111',telegram:'92002',name:'Бьорн',created:'2026-11-28T10:00:00Z',
      last_seen:new Date().toISOString(),stage:41,paid_gems:0,test:false,sanctions:0,paying:false}];
     if(action==='admin_find_player')data={id:'11111111-1111-4111-8111-111111111111',name:'Бьорн',paidGems:0,orders:[],sanctions:[]};
     if(action==='admin_mail_history')data=mailSent.map((m,i)=>({id:'m'+i,subject:m.subject,target:m.target,payload:m.payload,recipients:3,claimed:0,
      createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+864e6).toISOString(),by:'92001'}));
     if(action==='admin_mail_send'){mailSent.push(body);data={status:'ok',id:'m',sent:3};}
     if(action==='mail_inbox')data=promoTries.includes('VIKING2026')?[{id:'22222222-2222-4222-8222-222222222222',subject:'Подарок по промокоду',
      body:'Спасибо, что играете в VIKING VS ROME!',payload:{gold:777},createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+864e6).toISOString(),claimed:false}]:[];
     if(action==='promo_redeem'){promoTries.push(body.code);data=body.code==='VIKING2026'?{status:'ok',mail:'22222222-2222-4222-8222-222222222222'}:{status:'unknown'};}
     if(action==='admin_promo_list')data=promos;
     if(action==='admin_promo_create'){promos.unshift({id:'33333333-3333-4333-8333-33333333333'+promos.length,code:body.code,subject:body.subject,payload:body.payload,
      maxUses:body.maxUses,uses:0,testUses:0,active:true,startsAt:new Date().toISOString(),expiresAt:new Date(Date.now()+body.days*864e5).toISOString(),
      mailDays:body.mailDays,createdAt:new Date().toISOString(),by:'92001'});data={status:'ok',id:promos[0].id,code:body.code};}
     if(action==='admin_promo_toggle'){const c=promos.find(x=>x.id===body.id);if(c)c.active=body.active;data={status:'ok',active:body.active};}
     if(action==='admin_unlock'){
      adminUnlocked=body.login==='owner'&&body.password==='qa-owner-pass';
      data={status:adminUnlocked?'ok':'invalid'};
     }
     if(action==='admin_lock'){adminUnlocked=false;data={status:'ok'};}
     if(action==='admin_status'){
      if(!adminUnlocked){await route.fulfill({status:403,json:{error:'admin_request_rejected'},headers});return;}
      data={role:'owner',flags:{arena_ranked:true,arena_team:true,auction_trade:true,chat:true,world_boss:true,premium_shop:false},history:[]};
     }
     if(action==='faction_week')data={enabled:false};
     if(action==='ranking')data={season:{name:'Северный сезон'},seasons:[],rows:[{rank:1,name:'Алиса',points:70,mine:true}]};
     await route.fulfill({json:data,headers});
    });
    // Fake Monetag SDK: defines show_<zone>, records the ymid it was called with.
    await context.route('https://sdk.qa.invalid/monetag.js',route=>route.fulfill({contentType:'application/javascript',
     body:"window.show_123456=o=>{window.__adYmid=o.ymid;return Promise.resolve()};"}));
    await context.exposeFunction('__qaAdShown',()=>{adShown=true});
    await context.addInitScript(()=>{const t=setInterval(()=>{if(window.__adYmid){clearInterval(t);window.__qaAdShown()}},100)});
    await context.route(endpoint+'/backup',async route=>{
     const req=route.request();
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
     if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
     assert.equal(req.headers().authorization,'Bearer isolated-session');
     assert.deepEqual(req.postDataJSON(),{previous:false});
     await route.fulfill({json:null,headers});
    });
    await context.route(endpoint.replace(/vvr-community$/,'vvr-arena'),async route=>{
     const req=route.request();
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
     if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
     assert.equal(req.headers().authorization,'Bearer isolated-session');
     assert.deepEqual(req.postDataJSON(),{action:'podium'});
     await route.fulfill({json:{points:10,wins:10,teamLosses:2,serverNow:new Date().toISOString(),
      season:{name:'Северный сезон',ends_at:new Date(Date.now()+3*86400_000).toISOString()},
      heroes:['berserker','runologist','ranger'],rows:emptyPodium?[]:[
      {rank:1,name:'Алиса',points:10,mine:true},{rank:2,name:'Бьёрн',points:2},{rank:3,name:'Ивар',points:1},{rank:4,name:'Фрейя',points:1},
     ]},headers});
    });
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(site);
    const button=name=>page.getByRole('button',{name,exact:true});
    // Inside Telegram the community windows join the existing session on their own: no manual sign-in tap.
    const signedIn=()=>page.getByRole('region',{name:'Вход в сообщество'}).waitFor({state:'detached',timeout:8000});
    const openMenu=async()=>{
     await button('Меню').click();
     await page.getByRole('dialog',{name:'Меню',exact:true}).waitFor();
    };
    await page.waitForFunction(()=>document.querySelector('.viewport'));
    await page.evaluate(()=>{
     Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{
      window.copiedReferral=value;
     }}});
    });
    const invite=page.getByRole('dialog',{name:'Приглашение'});
    const chest=invite.getByRole('region',{name:'Дар братства'});
    // «Победи моего босса»: an invited newcomer sees the challenge and fights first; the gift window waits for the first boss.
    await page.locator('.mission b').getByText('Вызов · Пригласивший…',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('button.central')?.getAttribute('aria-pressed')==='true');
    assert.equal(await invite.count(),0);
    await button('Приглашение').click();
    await chest.getByRole('heading',{name:'Дар братства'}).waitFor();
    await chest.getByText('Вас пригласил игрок · Пригласивший игрок',{exact:true}).waitFor();
    await chest.getByText('2000',{exact:true}).waitFor();
    await chest.getByText('Сундук открывается после подтверждённой победы над первым боссом кампании.').waitFor();
    assert.equal(await chest.getByRole('button',{name:'Получить',exact:true}).count(),0);
    const expectedLink='https://t.me/VikingRomeGame?startapp=ref_'+listing;
    await invite.getByRole('button',{name:'Пригласить друга'}).click();
    const shared=new URL(await (await page.waitForFunction(()=>window.sharedBrotherhood)).jsonValue());
    assert.equal(shared.searchParams.get('url'),expectedLink);
    assert.match(shared.searchParams.get('text'),/бои Арены.*задания гильдии.*оба получим награды/);
    const beforeCopy=referralReads;
    await invite.getByRole('button',{name:'Скопировать личную ссылку'}).click();
    assert.equal(await page.evaluate(()=>window.copiedReferral),expectedLink);
    assert.equal(loginCalls,1);
    assert.equal(referralReads,beforeCopy,'copying does not change referral state');
    await page.evaluate(()=>{navigator.clipboard.writeText=()=>Promise.reject(new Error('Clipboard disabled'));});
    await invite.getByRole('button',{name:'Скопировать личную ссылку'}).click();
    assert.equal(await invite.getByRole('textbox',{name:'Адрес для копирования'}).inputValue(),expectedLink);
    const fits=dialog=>dialog.locator('.modal-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1);
    assert.equal(await fits(invite),true);
    days=1;
    awards=[
     {id:welcomeAward,kind:'welcome',tier:1,payload:rewards.welcome.invitee,received:false},
     {id:oathAward,kind:'oath',tier:1,payload:rewards.oath[1],received:false},
    ];
    const storedSave=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),saveKey);
    const beforeReward=await storedSave();
    assert.equal(beforeReward.horn,fullHorn);
    await page.reload();
    await button('Приглашение').click();
    const claimChest=chest.getByRole('button',{name:'Получить',exact:true});
    await claimChest.click();
    await invite.getByText('Не удалось получить награду · попробуйте ещё раз',{exact:true}).waitFor();
    await claimChest.click();
    await chest.getByText('Получено',{exact:true}).waitFor();
    assert.equal(attempts,2);
    for(const field of ['gold','gems','chaosite','horn','level','inventory'])
     assert.deepEqual((await storedSave())[field],beforeReward[field],'Solo ' + field + ' is independent of W066 claims');
    await invite.getByText('Сетевой кошелёк',{exact:true}).click();
    await invite.getByText('Подарочные заряды хранятся в сетевом кошельке даже при полном Роге. Подарочным зарядом можно протрубить в Роге Трофеев.').waitFor();
    await invite.getByRole('button',{name:'Перенести подарки в Solo'}).click();
    await invite.getByRole('button',{name:'Проверить перенос подарков'}).waitFor();
    const receipt=pendingGift.item.id;
    await page.reload();
    await button('Приглашение').click();
    await chest.getByText('Получено',{exact:true}).waitFor();
    await invite.getByText('Сетевой кошелёк',{exact:true}).click();
    await page.waitForFunction(key=>localStorage.getItem(key)===null,'vvr-gift-solo:92001');
    const afterGift=await storedSave();
    assert.equal(soloDebits,1);
    assert.equal(soloAcks,2);
    assert.equal(afterGift.claimed.filter(id=>id===receipt).length,1);
    assert.equal(afterGift.gold-beforeReward.gold,rewards.welcome.invitee.gold);
    assert.equal(afterGift.gems-beforeReward.gems,rewards.welcome.invitee.gems);
    assert.equal(afterGift.chaosite-beforeReward.chaosite,rewards.welcome.invitee.chaosite);
    assert.equal((afterGift.saga?.n['solo:scroll']??0)-(beforeReward.saga?.n['solo:scroll']??0),40);
    assert.equal((afterGift.saga?.n['res:seal']??0)-(beforeReward.saga?.n['res:seal']??0),3);
    assert.equal(afterGift.horn,fullHorn);
    for(const field of ['level','xp','stage','wave','inventory','equipment']){
     assert.deepEqual(afterGift[field],beforeReward[field],'Solo '+field+' survives the gift transfer');
    }
    await invite.getByRole('button',{name:'Друзья'}).click();
    const friends=page.getByRole('dialog',{name:'Друзья'});
    await friends.getByText('Подтверждённых приглашений пока нет.',{exact:true}).waitFor();
    referrals=[
     {id:'friend-a',name:'Новый игрок',status:'confirmed'},
     {id:'friend-b',name:'ДругИзTelegram'.repeat(5),status:'rewarded'},
    ];
    await friends.getByRole('button',{name:'Обновить'}).click();
    await friends.getByText('Приглашение подтверждено',{exact:true}).waitFor();
    await friends.getByText('Награда начислена',{exact:true}).waitFor();
    await friends.getByText('Приглашено · 2 · Активных друзей · 2',{exact:true}).waitFor();
    await friends.getByText('Совместных дней · 3 / 7',{exact:true}).first().click();
    await friends.getByText('Ближайшая награда · Совместных дней · 5',{exact:true}).filter({visible:true}).waitFor();
    assert.equal(await fits(friends),true);
    await friends.getByRole('button',{name:'Закрыть'}).click();
    await openMenu();
    await button('Сохранение и восстановление').click();
    const backup=page.getByRole('dialog',{name:'Сохранение и восстановление'});
    await backup.getByRole('button',{name:'Открыть облачную копию'}).click();
    await backup.getByText('Облачной копии пока нет',{exact:true}).waitFor();
    await backup.getByRole('button',{name:'Сохранить в облаке'}).waitFor();
    assert.equal(await fits(backup),true);
    await backup.getByRole('button',{name:'Закрыть'}).click();
    // B4.1: the admin panel is hidden; five taps on the title, then server-checked login and password.
    await openMenu();
    const menu=page.getByRole('dialog',{name:'Меню',exact:true});
    assert.equal(await menu.getByText('Администрирование').count(),0);
    assert.equal(adminCalls.length,0,'ordinary menu does not probe admin access');
    for(let i=0;i<5;i++)await menu.getByRole('heading',{name:'Меню'}).click();
    if(process.env.QA_SHOTS&&width===390)await page.screenshot({path:process.env.QA_SHOTS+'/admin-login.png'});
    await menu.getByLabel('Логин').fill('owner');
    await menu.getByLabel('Пароль').fill('wrong');
    await menu.getByRole('button',{name:'Войти'}).click();
    await menu.getByText('Неверный логин или пароль.').waitFor();
    await menu.getByLabel('Пароль').fill('qa-owner-pass');
    await menu.getByRole('button',{name:'Войти'}).click();
    // The panel opens over the game like the TERRITORY admin: tabs, panels, confirmation for every significant action.
    const admin=page.getByRole('dialog',{name:'Админ-панель'});
    await admin.getByText('Игровые функции').waitFor();
    if(process.env.QA_SHOTS&&width===390)await page.screenshot({path:process.env.QA_SHOTS+'/admin-main.png'});
    await admin.getByRole('button',{name:/Аналитика/}).click();
    await admin.getByText('Первая сессия ≥5 мин · 3 из 4 · 75 %').waitFor();
    // #81 C2: calendar D1 (UTC) and a return within 24 hours are separate measures over new accounts.
    await admin.getByText('Новых аккаунтов · 5 · со входом 4 · первый вход подтверждён 4 · учёт с 2026-11-28').waitFor();
    await admin.getByText('D1 календарный (UTC) · 2 из 4 · 50 %').waitFor();
    await admin.getByText('Повторный вход за 24 ч · 1 из 5 · 20 %').waitFor();
    await admin.getByText('typeerror · 2 раз · игроков 1 · x is undefined').waitFor();
    await admin.getByText('Начато просмотров · 5 · подтверждено сетью · 4 · игроков · 2').waitFor();
    if(process.env.QA_SHOTS&&width===390)await page.screenshot({path:process.env.QA_SHOTS+'/admin-stats.png'});
    const reports=adminCalls.filter(a=>a==='admin_analytics').length;
    await admin.getByRole('button',{name:'Тестовые'}).click();
    await admin.getByRole('button',{name:'7 дн.'}).click();
    for(let i=0;i<40&&adminCalls.filter(a=>a==='admin_analytics').length<reports+2;i++)await page.waitForTimeout(100);
    assert.ok(adminCalls.filter(a=>a==='admin_analytics').length>=reports+2);
    await admin.getByRole('button',{name:/Игроки/}).first().click();
    await admin.getByRole('button',{name:/Бьорн/}).click();
    await admin.getByText('Тестовый аккаунт').waitFor();
    if(process.env.QA_SHOTS&&width===390)await page.screenshot({path:process.env.QA_SHOTS+'/admin-profile.png'});
    await admin.getByRole('button',{name:/Отправить письмо или подарок/}).click();
    await admin.getByLabel('Telegram ID игрока').waitFor();
    assert.equal(await admin.getByLabel('Telegram ID игрока').inputValue(),'92002');
    await admin.getByRole('button',{name:'Активным за 7 дней'}).click();
    await admin.getByLabel('Тема',{exact:true}).fill('Еженедельный подарок');
    await admin.getByLabel('Текст',{exact:true}).fill('Спасибо, что играете!');
    await admin.getByLabel('Количество').first().fill('5000');
    await admin.getByRole('button',{name:'Отправить',exact:true}).click();
    await page.getByRole('alertdialog').getByText(/Отправить письмо «Еженедельный подарок» всем, кто играл за 7 дней\? Подарок: Золото × 5[\s\u00a0]000/).waitFor();
    assert.equal(mailSent.length,0,'nothing is sent before confirmation');
    if(process.env.QA_SHOTS&&width===390)await page.screenshot({path:process.env.QA_SHOTS+'/admin-confirm.png'});
    await page.getByRole('alertdialog').getByRole('button',{name:'Подтвердить'}).click();
    await admin.getByText('Письмо отправлено · получателей: 3').waitFor();
    assert.deepEqual(mailSent[0].payload,{gold:5000});
    assert.equal(mailSent[0].target,'active');
    await admin.getByText(/Активным за 7 дней · Золото × 5/).waitFor();
    if(process.env.QA_SHOTS&&width===390)await page.screenshot({path:process.env.QA_SHOTS+'/admin-mail.png'});
    // Gift promo codes: the owner creates one with a gift, a limit and a period; nothing is created before confirmation.
    const promoForm=admin.locator('form').filter({has:page.getByRole('button',{name:'Создать промокод'})});
    await promoForm.getByLabel('Код').fill('viking2026');
    assert.equal(await promoForm.getByLabel('Код').inputValue(),'VIKING2026');
    await promoForm.getByRole('button',{name:'Создать промокод'}).click();
    await promoForm.getByText('Добавьте подарок: промокод без подарка не создаётся.').waitFor();
    await promoForm.getByLabel('Количество').first().fill('777');
    await promoForm.getByLabel('Лимит активаций').fill('500');
    await promoForm.getByRole('button',{name:'Создать промокод'}).click();
    await page.getByRole('alertdialog').getByText(/Создать промокод VIKING2026\? Подарок: Золото × 777\. Активаций: до 500, по одной на игрока\. Действует 7 дн\./).waitFor();
    assert.equal(promos.length,0,'no code before confirmation');
    await page.getByRole('alertdialog').getByRole('button',{name:'Подтвердить'}).click();
    await admin.getByText('Промокод VIKING2026 создан').waitFor();
    assert.deepEqual(promos[0].payload,{gold:777});
    assert.equal(promos[0].maxUses,500);
    await admin.getByText(/^VIKING2026/).waitFor();
    await admin.getByText('0/500').waitFor();
    if(process.env.QA_SHOTS&&width===390){await promoForm.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.QA_SHOTS+'/admin-promo.png'});}
    await admin.getByRole('button',{name:'Отключить'}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'Подтвердить'}).click();
    await admin.getByText('отключён',{exact:true}).waitFor();
    assert.equal(promos[0].active,false);
    promos[0].active=true;
    // The first analytics batch leaves 3 s after launch.
    for(let i=0;i<40&&!tracked.some(event=>event.kind==='enter');i++)await page.waitForTimeout(250);
    assert.ok(tracked.some(event=>event.kind==='enter'),'the launch is reported');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'admin panel fits the screen');
    await admin.getByRole('button',{name:'Выйти'}).click();
    await admin.waitFor({state:'detached'});
    assert.equal(adminUnlocked,false);
    await menu.getByRole('button',{name:'Закрыть'}).click();
    // A player enters a gift promo code in Mail: a wrong one is refused, the right one brings an administration letter.
    await page.getByRole('button',{name:'Почта',exact:true}).click();
    const promoInput=page.getByRole('textbox',{name:'Промокод'});
    await promoInput.fill('wrong1');
    assert.equal(await promoInput.inputValue(),'WRONG1');
    await page.getByRole('button',{name:'Ввести'}).click();
    await page.getByText('Такого промокода нет').waitFor();
    await promoInput.fill('viking2026');
    await page.getByRole('button',{name:'Ввести'}).click();
    await page.getByText('Промокод принят · подарок в письме ниже').waitFor();
    await page.getByText('Подарок по промокоду').waitFor();
    await page.getByText('Спасибо, что играете в VIKING VS ROME!').waitFor();
    assert.equal(await page.getByText('Писем пока нет').count(),0,'no empty-mail placeholder under an administration letter');
    assert.deepEqual(promoTries,['WRONG1','VIKING2026']);
    assert.equal(await promoInput.inputValue(),'');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mail fits the screen');
    if(process.env.QA_SHOTS)await page.screenshot({path:`${process.env.QA_SHOTS}/mail-promo-${width}.png`});
    promoTries.length=0;
    await page.getByRole('dialog',{name:'Почта'}).getByRole('button',{name:'Закрыть'}).first().click();
    await promoInput.waitFor({state:'detached'});
    if(width===430){
     await button('Приключения').click();
     await page.getByRole('button',{name:/^Мировой босс/}).click();
     await button('Админ').click();
     await button('Обновить статистику братства').click();
     await page.getByText('Начисленные ресурсы',{exact:true}).waitFor();
     await button('Приостановить выдачу').click();
     await page.getByText('Выдача приостановлена',{exact:true}).waitFor();
     assert.equal(sentEnabled,false);
     await button('Возобновить выдачу').click();
     await page.getByText('Выдача включена',{exact:true}).waitFor();
     assert.equal(sentEnabled,true);
     await button('Закрыть').click();
    }

    const previous=()=>page.getByRole('button',{name:/Назад/}).first();
    await openMenu();
    await page.getByRole('button',{name:/^Звук:/}).tap();
    const readSave=()=>page.evaluate(key=>{
     const raw=localStorage.getItem(key);
     return raw&&JSON.parse(raw);
    },saveKey);
    const saved=await readSave();
    assert.ok(saved,'public Arena still uses the Telegram Solo save slot');
    await button('Аукцион').tap();
    await signedIn();
    await button('Купить').tap();
    await button('Подтвердить покупку').tap();
    await page.getByText('Золото для торговли · 40').waitFor();
    assert.equal(trade.kind,'buy');
    assert.equal(trade.listingId,listing);
    assert.equal(Object.keys(trade).length,3);
    assert.match(trade.operationId,/^[a-f\d-]{36}$/);
    await page.getByText('Серверная экипировка',{exact:true}).tap();
    await button('Надеть').tap();
    await page.getByText('Сила атаки героя · 110',{exact:true}).waitFor();
    await button('Усилить · 100 золота').tap();
    await page.getByText('Сила атаки героя · 111',{exact:true}).waitFor();
    await button('Торговый чат').tap();
    await page.getByRole('textbox',{name:'Сообщение'}).fill('К бою!');
    await button('Отправить').tap();
    await page.getByText(/Алиса · К бою!/).waitFor();
    assert.equal(chatPost.text,'К бою!');
    await previous().click();
    await button('Рейтинги').tap();
    await signedIn();
    await page.getByRole('heading',{name:'Северный сезон'}).waitFor();
    await page.getByText('Алиса · Вы · 70').waitFor();
    await previous().click();
    await button('Гильдии').tap();
    await signedIn();
    assert.equal(await button('Торговый чат').count(),0);
    await page.getByRole('textbox',{name:'Название гильдии'}).fill('Северный дозор');
    await button('Создать гильдию').click();
    await page.getByRole('heading',{name:'Северный дозор'}).waitFor();
    await page.getByRole('heading',{name:'Задания гильдии'}).waitFor();
    await button('Получить награду').tap();
    await page.getByText('Награда получена',{exact:true}).waitFor();
    await page.getByText('Покинуть гильдию',{exact:true}).tap();
    await button('Подтвердить выход').tap();
    await page.getByRole('heading',{name:'Список гильдий'}).waitFor();
    assert.equal(await page.locator('.vvr-community').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await page.reload();
    const reopened=await readSave();
    for(const key of ['level','stage','gold','sound'])assert.equal(reopened[key],saved[key],key);
    assert.equal(await page.evaluate(()=>localStorage.getItem('lootborn-arena-staging-v1')),null);
    await button('Магазин').tap();
    if(width===320){
     await button('Подробнее · Сердце Вальгаллы').tap();
     await page.getByText(/Мгновенно восстанавливает 45%/).waitFor();
     await button('Купить за подтверждённое золото · 30').tap();
     await page.getByText('В рюкзаке: 1',{exact:true}).waitFor();
     await button('Купить для Solo · 30 золота').tap();
     await page.getByText('В рюкзаке: 2',{exact:true}).waitFor();
     assert.equal(bought.potion,1);
     assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).arenaPotions,saveKey),1);
     await button('Закрыть карточку').tap();
     await button('Подробнее · Слеза Иггдрасиля').tap();
     await button('Купить за подтверждённое золото · 36').tap();
     await page.getByText('Расходник добавлен в рюкзак',{exact:true}).waitFor();
     assert.equal(bought.tear,1);
     await button('Закрыть карточку').tap();
     // B5a: account gems from the server wallet; one purchase, then not enough for a second.
     await button('Донат').tap();
     const stars=page.getByRole('region',{name:'Telegram Stars'});
     if(process.env.QA_STARS_OPEN){
      await stars.getByRole('button',{name:'Самоцветы',exact:true}).tap();
      await stars.getByRole('button',{name:/Купить · gems-100 · 50 Stars/}).waitFor();
      await stars.getByRole('button',{name:'Привилегии',exact:true}).tap();
      await stars.getByRole('button',{name:/Купить · Месячная карта · 30 дней · 250 Stars/}).waitFor();
      await stars.getByRole('button',{name:'Корабль за 250 Stars · открыть Верфь'}).waitFor();
      await stars.getByRole('button',{name:'▶ Смотреть'}).waitFor();
      await page.screenshot({path:`.tmp/donate-${width}.png`});
      await stars.getByRole('button',{name:'▶ Смотреть'}).scrollIntoViewIfNeeded();
      await page.screenshot({path:`.tmp/donate-more-${width}.png`});
      // Voluntary ad: SDK shows with our attempt as ymid; the reward arrives only from the server receipt, once.
      const goldBefore=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).gold,saveKey);
      await stars.getByRole('button',{name:'▶ Смотреть'}).tap();
      await stars.getByText(/Получено: 300 золота/).waitFor({timeout:15000});
      assert.equal(await page.evaluate(()=>window.__adYmid),'0f8e5a2c-1111-4222-8333-444455556666','ymid is the attempt, not the Telegram id');
      await page.waitForFunction(([key,before])=>JSON.parse(localStorage.getItem(key)).gold===before+300,[saveKey,goldBefore]);
     }else{
      await stars.getByRole('button',{name:'Самоцветы',exact:true}).tap();
      await stars.getByText('Покупки за Stars скоро откроются.').waitFor();
      assert.equal(await stars.getByRole('button',{name:/^Купить/}).count(),0,'closed shop shows no Stars purchase buttons');
     }
     await button('Витрина').tap();
     assert.equal(await page.getByRole('region',{name:'Telegram Stars'}).count(),0,'the window holds no real-money offers');
     await button('Наборы припасов').tap();
     const premiumBox=page.getByRole('region',{name:'Самоцветы аккаунта'});
     await premiumBox.getByText('15',{exact:true}).waitFor();
     // B4: purchaseAvailable=false hides the action until B5.
     premiumClosed=true;await button('Ежедневные').tap();await button('Наборы припасов').tap();
     await premiumBox.getByText('Покупки за самоцветы аккаунта скоро откроются.').waitFor();
     assert.equal(await premiumBox.getByRole('button').count(),0);
     premiumClosed=false;await button('Ежедневные').tap();await button('Наборы припасов').tap();
     await premiumBox.getByRole('button',{name:'Заряды Рога Трофеев × 10 · 10 самоцветов'}).tap();
     await premiumBox.getByText('Получено: Заряды Рога Трофеев × 10').waitFor();
     await premiumBox.getByText('5',{exact:true}).waitFor();
     assert.equal(await premiumBox.getByRole('button',{name:/Заряды Рога/}).isDisabled(),true);
     assert.equal(premiumOrders.size,1);
    }
    await button('Аукцион').tap();
    await page.getByRole('dialog',{name:'Аукцион'}).waitFor();
    await page.reload();
    const screenshots='.tmp/window-qa/online-arena/';
    mkdirSync(screenshots,{recursive:true});
    await button('Карта').tap();
    await page.locator('.harbor-building',{hasText:'Рюкзак'}).tap();
    await button('Расходники').tap();
    const stock=page.getByRole('list',{name:'Расходуемые предметы'});
    await stock.getByRole('listitem').filter({hasText:'Слеза Иггдрасиля'}).getByText(width===320?'×1':'×2',{exact:true}).waitFor();
    if(width===320)await stock.getByText('×2',{exact:true}).waitFor();
    await button('Обет Валькирии · 3').tap();
    await page.getByText('Solo: 3 · Сетевой бой: 0',{exact:true}).waitFor();
    await button('На пояс').tap();
    const pack=page.getByRole('dialog',{name:'Рюкзак'});
    await pack.getByRole('button',{name:/Слот 2 · Обет Валькирии · 3/}).waitFor();
    assert.equal(await pack.getByRole('group',{name:'Слоты пояса'}).getByRole('button').count(),7);
    assert.ok(await stock.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.screenshot({path:screenshots+'backpack-'+width+'.png'});
    await page.reload();
    await button('Приключения').tap();
    await page.getByRole('button',{name:/^Гильдии/}).tap();
    await page.getByRole('dialog',{name:'Гильдии'}).waitFor();
    await previous().click();
    await page.getByRole('dialog',{name:'Приключения'}).getByRole('button',{name:/^Арена/}).tap();
    assert.equal(await page.getByText("Тренировочная экипировка",{exact:true}).count(),0);
    const hub=page.getByRole('region',{name:'Арена',exact:true});
    await hub.getByRole('heading',{name:'ТОП-50 Арены'}).waitFor();
    await hub.getByText('Бьёрн',{exact:true}).waitFor();
    await button('Правила Арены').tap();
    await hub.getByText(/в пределах|уровня ±7/).waitFor();
    await button('Правила Арены').tap();
    await hub.getByRole('button',{name:/Слот 2 · Обет Валькирии · 3/}).waitFor();
    const podium=hub.locator('.vvr-podium'),cards=await podium.locator('li').evaluateAll(nodes=>nodes.map(el=>{
     const {x,y}=el.getBoundingClientRect();return {x,y};
    }));
    assert.ok(cards[1].x<cards[0].x&&cards[0].x<cards[2].x&&cards[0].y<cards[1].y);
    await podium.locator('img:not(.icon)').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
    assert.equal(await podium.locator('img:not(.icon)').count(),3);
    assert.match(await hub.locator('time').innerText(),/^3 д/);
    await button(/Полный рейтинг/).tap();
    await page.getByRole('dialog',{name:'Полный рейтинг Арены'}).getByText('Фрейя',{exact:true}).waitFor();
    await button('Закрыть карточку').tap();
    await button('Награды сезона').tap();
    await page.getByText(/Призы за места в рейтинге/).waitFor();
    await button('Закрыть карточку').tap();
    assert.equal(await button('К бою').count(),0);
    assert.ok(await hub.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.screenshot({path:screenshots+'lobby-'+width+'.png'});
    if(width===320){
     await hub.getByRole('button',{name:/Хаос.*20×20/}).scrollIntoViewIfNeeded();
     await page.screenshot({path:screenshots+'lobby-modes-320.png'});
    }
    if(width===320){
     await hub.getByRole('button',{name:/Слот 2 · Обет Валькирии/}).tap();
     await button('Убрать из слота').tap();
     assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).arenaBelt[1],saveKey),null);
     await hub.getByRole('button',{name:'Слот 2 · пусто'}).tap();
     await hub.getByRole('option',{name:/Обет Валькирии/}).tap();
     assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).arenaBelt[1],saveKey),'valkyrie');
    }
    for(const [mode,seats] of [[/Отряд.*3×3/,6],[/Хаос.*20×20/,40],[/Дуэль.*1×1/,2]]){
     await button(mode).tap();
     await hub.getByText('Участники · 1/'+seats,{exact:true}).waitFor();
     await button('Отменить поиск').tap();
     await hub.getByRole('heading',{name:'ТОП-50 Арены'}).waitFor();
    }
    if(width===430){
     await button(/Дуэль.*1×1/).tap();
     await button('Отменить поиск').waitFor();
     emptyPodium=true;
     await button('Отменить поиск').tap();
     await hub.getByText('В этом сезоне пока нет побед',{exact:true}).waitFor();
     assert.equal(await hub.locator('.vvr-podium-empty').count(),3);
     assert.equal(await hub.locator('.vvr-podium img:not(.icon)').count(),0);
     await page.screenshot({path:screenshots+'lobby-empty-430.png'});
     await page.evaluate(()=>localStorage.setItem('vvr-lang','en'));
     await page.reload();
     await button('Invite').tap();
     await button('Copy personal link').waitFor();
     await button('Invite a friend').waitFor();
     await page.getByRole('heading',{name:'Gift of Brotherhood',exact:true}).waitFor();
     await page.getByRole('heading',{name:'Oath of Brotherhood',exact:true}).waitFor();
     await button('Friends').tap();
     await page.getByText('Invitation confirmed',{exact:true}).waitFor();
     await page.getByText('Reward credited',{exact:true}).waitFor();
     await button('Close').tap();
     await button('Menu').click();
     await button('Save & Restore').click();
     await button('Open cloud backup').tap();
     await page.getByText('There is no cloud backup yet',{exact:true}).waitFor();
     await button('Save to cloud').waitFor();
    }
    console.log(width+' px: verified invitations, cloud copies, Arena, Solo save, trade chat, rankings and guilds');
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
