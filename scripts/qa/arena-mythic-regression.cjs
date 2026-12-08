const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {chromium}=require('playwright');
const fixture=require('./ui-fixture.cjs');

const base=process.env.BASE_URL||'http://127.0.0.1:18791/';
const api=process.env.ARENA_QA_ORIGIN||'http://127.0.0.1:18793';
const launch=Date.UTC(2026,11,7,10);
const storageKey='lootborn-codex-v1:telegram:900000071';
const mythic='Амулет Сердца Бездны';

async function check(browser,width,height){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
 try{
  let serverNow=launch,logins=0,joins=0,blockArt=false;
  const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, OPTIONS',
   'access-control-allow-headers':'authorization,content-type,x-arena-tab'};
  await context.route('https://telegram.org/**',route=>route.fulfill({body:'',contentType:'application/javascript'}));
  await context.route('**/art/icons/named-abyss-heart.webp*',route=>blockArt?route.abort():route.continue());
  await context.route(url=>url.origin===api && url.pathname.startsWith('/arena-api/'),async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   const reply=(json,status=200)=>route.fulfill({status,json,headers:cors});
   if(path.endsWith('/auth')){
    logins++;
    const authDate=Number(new URLSearchParams(req.postDataJSON().initData).get('auth_date'));
    return serverNow/1000-authDate>600?reply({error:'Откройте Арену из Telegram'},401):reply({token:'qa-session'});
   }
   assert.equal(req.headers().authorization,'Bearer qa-session');
   if(path.endsWith('/join')){joins++;return reply({now:serverNow,local:{id:'qa-duel',mode:'duel'}});}
   return reply(path.endsWith('/recent')?[]:{now:serverNow});
  });

  const player=fixture(1,true);
  const equipment=fixture(1).equipment;
  player.hornAt=launch;
  player.inventory=[{...equipment.amulet,id:'mythic-heart',name:mythic,rarity:6,perk:'heart'}];
  player.equipment={weapon:{...equipment.weapon,attack:1500}};
  player.saga.box.quests={
   day:{id:'2026-12-07',picks:['d_arena'],base:{'win:arena':0},claimed:[]},
   week:{id:'2026-12-07',picks:['w_arena'],base:{'win:arena':0},claimed:[]},
  };
  // The bot duel is random and an even level-2 duel is sometimes lost (CI saw «Поражение» at 576 HP left): a fixed random
  // sequence makes this check about the quest, the session and the mythic art, not about luck.
  await context.addInitScript(()=>{let s=0x2f6e2b1;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);
   t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}});
  await context.addInitScript(({player,launch,key})=>{
   window.Telegram={WebApp:{ready(){},expand(){},initData:new URLSearchParams({
    user:JSON.stringify({id:900000071}),auth_date:String(launch/1000),
   }).toString()}};
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(player));
  },{player,launch,key:storageKey});
  const page=await context.newPage();
  page.setDefaultTimeout(7000);
  await page.clock.install({time:new Date(launch)});
  await page.goto(base);
  const button=(name,root=page)=>root.getByRole('button',{name,exact:typeof name==='string'});
  const close=()=>button('Закрыть').tap();
  const quest=page.locator('.quest-row').filter({hasText:/Выиграть поединок.*на Арене/});
  const openQuest=()=>button('Задания').tap();
  const save=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
  // Let the boot request complete before simulating a player who opens Arena after ten minutes.
  await page.waitForFunction(()=>sessionStorage.getItem('vvr-arena-session:900000071')==='qa-session');
  serverNow+=601_000;
  await page.clock.setSystemTime(serverNow);
  await openQuest();
  await button('Перейти',quest).tap();
  await button(/^Дуэль /).tap();
  const fight=page.locator('.vvr-battle');
  await fight.getByText('1×1 · Бой с ботами',{exact:true}).waitFor();
  await button('Автобой',fight).tap();
  for(let i=0;i<25&&!await fight.getByText('Победа',{exact:true}).count();i++)await page.clock.fastForward(1100);
  await fight.getByText('Победа',{exact:true}).waitFor();
  assert.equal(joins,1);
  assert.equal(logins,1);
  assert.equal((await save()).saga.n['win:arena'],1);
  await close();
  await page.clock.runFor(400);
  await openQuest();
  await button('Забрать',quest).tap();
  assert.deepEqual((await save()).saga.box.quests.day.claimed,['d_arena']);
  await close();
  await page.clock.runFor(400);

  const lootButton=button(new RegExp(mythic));
  const openBag=async()=>{await button('Карта').tap();await button('Рюкзак').tap()};
  await openBag();
  await lootButton.locator('img').evaluate(img=>img.decode());
  await lootButton.tap();
  const summary=page.locator('.item-summary');
  await summary.locator('img').evaluate(img=>img.decode());
  assert.equal(await summary.getByRole('heading',{name:mythic}).count(),1);

  blockArt=true;
  await page.reload();
  await openBag();
  await lootButton.locator('svg.icon').waitFor();
  await lootButton.tap();
  await summary.locator('svg.icon').waitFor();
  const h=await summary.locator('.icon').boundingBox();
  assert.ok(h&&h.width>0&&h.x>=0&&h.x+h.width<=width);
  console.log(width+' px: Telegram session, quest progress, mythic WebP and fallback');
 }finally{await context.close()}
}

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)});
 try{for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]])await check(browser,width,height)}
 finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
