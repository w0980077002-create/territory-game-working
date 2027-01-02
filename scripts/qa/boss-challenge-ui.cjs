// «Победи моего босса»: a real fight with the first boss, one tap to the Telegram chat chooser, and the friend's side of it.
// Telegram and the community server are doubles: a real delivery is checked on a phone.
const assert=require('node:assert/strict'),{mkdirSync}=require('node:fs');
const {chromium}=require('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/',endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const out=process.env.OUT||'.tmp/window-qa/boss-challenge';mkdirSync(out,{recursive:true});
const me='00000000-0000-4000-8000-000000000001',host='00000000-0000-4000-8000-000000000002',link='https://t.me/VikingRomeGame?startapp=ref_'+me;
const incoming={id:'00000000-0000-4000-8000-000000000003',inviterId:host,name:'Сигрид Долгое Имя',active:true,days:0,awards:[]};
const copy=require('../../src/i18n/boss-challenge.json');
require('tsx/cjs');
// An ordinary Telegram launch has no test hook: a well-armed hero stands before the first boss and fights by himself.
const {referencePlayer}=require('../sim/fairness.ts'),{freshPlayer}=require('../../src/core/store.ts');
const save={...freshPlayer(),wave:5,kills:4,level:12,equipment:referencePlayer(8,'berserker').equipment};

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 const visit=async(lang,width,height,friend)=>{
  const tag=(friend?'friend ':'sender ')+lang+' '+width,w=copy[lang],errors=[],actions=[];let offline=!friend;
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.SHOTS?2:1});
  await context.route(/^https?:\/\/(?!127[.]0[.]0[.]1)/,route=>route.abort());
  await context.addInitScript(({lang,save,friend,host})=>{
   const key='lootborn-codex-v1:telegram:92177';
   if(!localStorage.getItem(key))localStorage.setItem(key,save);
   localStorage.setItem('vvr-lang',lang);window.__links=[];
   const initData=new URLSearchParams({user:JSON.stringify({id:92177,first_name:'Tester'}),...(friend?{start_param:'ref_'+host}:{})}).toString();
   window.Telegram={WebApp:{initData,ready(){},expand(){},isVersionAtLeast:()=>false,openTelegramLink(url){window.__links.push(url)}}};
  },{lang,save:JSON.stringify(save),friend,host});
  await context.route(endpoint+'**',route=>{
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   const {action}=route.request().postDataJSON()??{};actions.push(action);
   if(action==='login')return route.fulfill({json:{token:'fixture'},headers});
   if(action==='referrals'&&!offline)return route.fulfill({headers,json:{startParam:'ref_'+me,rows:[],next:null,brotherhood:{enabled:true,
    rewards:{welcome:{inviter:{gems:1},invitee:{horn:1}},level:{},oath:{},legend:{}},incoming:friend?incoming:null,outgoing:[],invited:0,active:0,wallet:{}}}});
   return route.fulfill({status:503,headers,json:{error:'unavailable'}});
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  const shot=name=>page.screenshot({path:`${out}/${lang}-${width}-${name}.png`});
  const get=()=>page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('lootborn-codex-v1:telegram:92177'));return {stage:p.stage,gold:p.gold,gems:p.gems,offer:!!p.rewardOffer&&!p.rewardOffer.resolved}}),windows=()=>page.locator('[data-panel]').count();
  try{
   await page.goto(site);
   if(friend){
    // The challenge is seen during the march: no window stands between a new player and the first fight.
    await page.locator('button.central[aria-pressed=true]').waitFor();
    const goal=page.locator('.mission b'),name=[...incoming.name].slice(0,13).join('')+'…';
    await page.waitForFunction(t=>document.querySelector('.mission b')?.textContent===t,w.goal.replace('{name}',name));
    assert.equal(await windows(),0,tag+': no window opens over the first fight');await shot('friend-start');
    assert.ok(await goal.evaluate(e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect().right<=e.closest('button').getBoundingClientRect().right-4}),tag+': the goal fits its frame');
   }
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('lootborn-codex-v1:telegram:92177')).stage===2,null,{timeout:60000});
   assert.equal((await get()).offer,true);assert.equal(await windows(),0,tag+': the trophy comes first');
   await page.locator('.trophy-ribbon').tap();
   const button=page.locator('.boss-challenge button');await button.waitFor();await button.scrollIntoViewIfNeeded();
   assert.equal(await button.locator('b').innerText(),friend?w.reply:w.call);
   const box=await button.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width+1&&box.height>=44&&box.height<=72,tag+': the button fits');await shot(friend?'friend-trophy':'trophy');
   const before=await get();await page.waitForTimeout(400);
   if(!friend){
    await button.tap();await page.locator('.boss-challenge [role=alert]').waitFor();assert.deepEqual(await page.evaluate(()=>window.__links),[],tag+': nothing opens offline');offline=false;
   }
   await button.tap();await page.waitForFunction(()=>window.__links.length===1);
   const url=new URL(await page.evaluate(()=>window.__links[0])),text=url.searchParams.get('text');
   assert.equal(url.origin+url.pathname,'https://t.me/share/url');assert.equal(url.searchParams.get('url'),link,tag+': the unchanged personal link');
   assert.match(text,lang==='en'?/Ice-Silk Matriarch in \d+ s\./:/Матриарх ледяного шёлка» повержен за \d+ с\./);assert.ok(text.endsWith(friend?w.turn:w.beat));
   if(lang==='en')assert.doesNotMatch(text,/[а-яё]/i);
   assert.deepEqual(await get(),before,tag+': sharing changes nothing in the game');
   assert.equal(actions.some(a=>/claim|grant/i.test(a)),false);
   if(friend){
    await page.waitForTimeout(400);await page.getByRole('button',{name:lang==='en'?/^(To backpack|To storage)$/:/^(В рюкзак|На хранение)$/}).tap();
    await page.locator('[data-panel=invite]').waitFor();await page.waitForTimeout(500);await shot('friend-gift');
   }else{
    await page.reload();await page.locator('button.side[aria-label="'+(lang==='ru'?'Коллекция':'Collection')+'"]').tap();
    await page.locator('.collection-hub .compact-tabs button:nth-child(2)').tap();await button.scrollIntoViewIfNeeded();await shot('hall');
    await button.tap();await page.waitForFunction(()=>window.__links.length===1);
    assert.doesNotMatch(new URL(await page.evaluate(()=>window.__links[0])).searchParams.get('text'),/\d/,tag+': no invented time later');
    // A Telegram without the chooser still gives the message.
    await page.evaluate(()=>{delete window.Telegram.WebApp.openTelegramLink});await page.waitForTimeout(400);await button.tap();
    assert.ok((await page.locator('.boss-challenge textarea').inputValue()).endsWith(link));
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),tag+': no sideways scroll');assert.deepEqual(errors,[]);
   console.log('PASS boss challenge',tag,'|',text);
  }catch(e){await shot('failed-'+(friend?'friend':'sender')).catch(()=>{});console.error(tag,errors,await get().catch(()=>null));throw e}
  finally{await context.close()}
 };
 try{
  const all=[['ru',320,568],['en',390,844],['ru',430,932],['en',360,780]].flatMap(([l,w,h])=>[[l,w,h,false],[l,w,h,true]]);
  for(let i=0;i<all.length;i+=2)await Promise.all(all.slice(i,i+2).map(a=>visit(...a)));
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
