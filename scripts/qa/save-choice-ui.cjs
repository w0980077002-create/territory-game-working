// Two devices, two copies of progress: the game asks which one to continue, changes nothing without a tap and keeps the other.
// node --import tsx scripts/qa/fixtures.ts; BASE_URL=http://localhost:5173/ node scripts/qa/save-choice-ui.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const fixture=require('./ui-fixture.cjs');
const base=process.env.BASE_URL||'http://localhost:5173/',out=process.env.OUT||'.tmp/window-qa/save-choice';fs.mkdirSync(out,{recursive:true});
const key='lootborn-codex-v1:telegram:1234567';
const words={ru:{ask:'Какой прогресс продолжить?',go:'Продолжить',sure:'Да, вернуться',later:'Решить позже'},en:{ask:'Which progress to continue?',go:'Resume',sure:'Yes, go back',later:'Decide later'}};
const hero=(stage,gold)=>JSON.stringify({...fixture(stage<50?34:60),stage,gold,savedAt:new Date(2026,11,stage<50?1:24,9,stage%60).getTime()});
async function scenario(browser,width,height,lang,choice){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.SHOTS?2:1}),errors=[],w=words[lang];
 await context.route(url=>url.origin!==new URL(base).origin,route=>route.abort());
 await context.addInitScript(({key,lang,device})=>{
  localStorage.setItem('vvr-lang',lang);
  if(!localStorage.getItem('qa:seeded')){localStorage.setItem('qa:seeded','1');localStorage.setItem(key,device)}
  // A finger that was already on its way to the battle.
  window.earlyTaps=0;new MutationObserver(()=>{if(window.earlyTaps)return;const b=document.querySelector('.save-copy .action');if(b){window.earlyTaps++;b.click()}}).observe(document,{childList:true,subtree:true});
  window.Telegram={WebApp:{initData:new URLSearchParams({user:JSON.stringify({id:1234567})}).toString(),ready(){},expand(){},CloudStorage:{
   getItem(k,done){done(null,localStorage.getItem('mock:'+k)??'')},
   setItem(k,v,done){localStorage.setItem('mock:writes',Number(localStorage.getItem('mock:writes')??0)+1);localStorage.setItem('mock:'+k,v);
    // Telegram stores the copy but the game is closed before the answer arrives.
    if(k==='save_meta'&&localStorage.getItem('mock:silent'))return;done(null,true)}
  }}};
 },{key,lang,device:hero(42,1000)});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const local=k=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),k??key);
 const putCloud=raw=>page.evaluate(raw=>{const n=Math.ceil(raw.length/1100);for(let i=0;i<n;i++)localStorage.setItem('mock:save_0_'+i,raw.slice(i*1100,(i+1)*1100));localStorage.setItem('mock:save_meta',JSON.stringify({generation:'0',count:n}))},raw);
 const writes=()=>page.evaluate(()=>Number(localStorage.getItem('mock:writes')??0));
 const hide=()=>page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden});
 const dialog=page.getByRole('dialog',{name:w.ask}),copy=side=>dialog.locator(`[data-copy=${side}]`);
 const reload=async()=>{await page.reload();await page.locator('.bottom>.central').waitFor()};
 const quiet=async why=>{await page.waitForTimeout(1500);assert.equal(await dialog.count(),0,why)};
 const uploaded=()=>page.waitForFunction(key=>localStorage.getItem(key+':cloud-base')===localStorage.getItem(key),key,{timeout:10000});
 try{
  // Prepare the copy of the other device before the game reads the cloud.
  await page.route('**/qa-blank',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto(new URL('qa-blank',base).href);const other=hero(52,5000);await putCloud(other);
  await page.goto(base+'?miniapp=1');await dialog.waitFor();
  assert.equal(await page.evaluate(()=>window.earlyTaps),1);await page.waitForTimeout(100);assert.ok(await dialog.isVisible(),'a tap in flight picks nothing');
  assert.equal(await copy('other').getAttribute('data-ahead'),'true');assert.equal(await copy('current').getAttribute('data-ahead'),null);
  assert.ok((await copy('other').innerText()).includes('6-2'));assert.ok((await copy('current').innerText()).includes('5-2'));
  const fit=await dialog.evaluate(d=>{const r=d.getBoundingClientRect(),b=d.querySelector('.modal-body');return {inside:r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight+1,wide:b.scrollWidth-b.clientWidth,
   tall:b.scrollHeight-b.clientHeight,rows:[...d.querySelectorAll('.save-copy')].map(c=>[...c.querySelectorAll('dl div')].map(e=>Math.round(e.getBoundingClientRect().top)).join()),buttons:[...d.querySelectorAll('.save-copy .action')].map(e=>({h:e.getBoundingClientRect().height,cut:e.scrollWidth>e.clientWidth,y:Math.round(e.getBoundingClientRect().top)}))}});
  assert.ok(fit.inside&&fit.wide<=0&&fit.tall<=1,JSON.stringify(fit));assert.ok(fit.buttons.every(b=>b.h>=44&&!b.cut)&&fit.buttons[0].y===fit.buttons[1].y,JSON.stringify(fit.buttons));
  assert.equal(fit.rows[0],fit.rows[1],'the rows of both copies stand on the same lines');
  assert.ok((await copy('other').innerText()).includes('24.12.2026 09:52')&&(await copy('current').innerText()).includes('01.12.2026 09:42'),'each copy says when it was last played, and opening the game does not make an old one look fresh');
  if(lang==='en')assert.doesNotMatch(await dialog.innerText(),/[А-Яа-яЁё]/);
  if(process.env.SHOTS)await page.screenshot({path:`${out}/${lang}-${width}.png`});
  // Later: nothing is replaced on either side, and the same launch does not ask twice.
  await page.waitForTimeout(700);await dialog.getByRole('button',{name:w.later}).tap();await dialog.waitFor({state:'detached'});
  await hide();await quiet('one question per launch');
  assert.equal((await local()).stage,42);assert.equal(await writes(),0,'the copy of the other device is not overwritten');
  await reload();await dialog.waitFor();await page.waitForTimeout(800);
  if(choice==='other'){
   await copy('other').getByRole('button',{name:w.go}).tap();await dialog.waitFor({state:'detached'});
   const now=await local();assert.deepEqual([now.stage,now.gold],[52,5000]);
   assert.equal((await local(key+':before-import')).stage,42,'the progress of this device is kept');
  }else{
   await copy('current').getByRole('button',{name:w.go}).tap();
   assert.ok(await dialog.isVisible());assert.equal((await copy('current').getByRole('alert').count()),1,'the smaller progress needs a second tap');
   await copy('current').getByRole('button',{name:w.sure}).tap();await page.waitForTimeout(100);assert.ok(await dialog.isVisible(),'a double tap does not choose the smaller progress');
   await page.waitForTimeout(1100);
   if(process.env.SHOTS)await page.screenshot({path:`${out}/${lang}-${width}-sure.png`});
   await copy('current').getByRole('button',{name:w.sure}).tap();await dialog.waitFor({state:'detached'});
   assert.equal((await local()).stage,42);assert.equal(await page.evaluate(k=>localStorage.getItem(k),key+':before-import'),other,'the Telegram copy is kept whole');
  }
  await hide();await uploaded();assert.ok(await writes()>0);await reload();
  if(choice==='current'){
   // The smaller progress was chosen: the next launch offers the way back once; «current» ends the question for good.
   await dialog.waitFor();await page.waitForTimeout(800);assert.ok((await copy('other').innerText()).includes('6-2'));
   await copy('current').getByRole('button',{name:w.go}).tap();await page.waitForTimeout(1100);await copy('current').getByRole('button',{name:w.sure}).tap();await dialog.waitFor({state:'detached'});
   await reload();
  }
  await quiet('the chosen progress is not questioned again');
  // The game closed before Telegram confirmed its own upload: that copy is ours.
  await page.evaluate(()=>localStorage.setItem('mock:silent','1'));const before=await page.evaluate(()=>localStorage.getItem('mock:save_meta'));
  await page.locator('.bottom>.central').tap();await page.waitForTimeout(1300);await hide();
  await page.waitForFunction(before=>localStorage.getItem('mock:save_meta')!==before,before);
  assert.ok(await page.evaluate(key=>localStorage.getItem(key+':cloud-base')!==localStorage.getItem(key),key),'the upload stays unconfirmed');
  await page.evaluate(()=>localStorage.removeItem('mock:silent'));await reload();await page.locator('.bottom>.central').tap();await quiet('an own unconfirmed upload is not another device');
  // The other device plays on while this one stays open.
  await putCloud(hero(61,9000));await dialog.waitFor({timeout:25000});
  assert.equal(await page.locator('.bottom>.central').getAttribute('aria-pressed'),'false','the fight waits');
  assert.deepEqual(errors,[]);console.log(`${lang} ${width}: ${choice} chosen, the other copy kept`);
 }finally{await context.close()}
}
/** 24.12.2026: a player on stage 750 took the old copy of another device (56) and could not find the way back. */
async function wayBack(browser){
 const context=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true}),w=words.ru;
 await context.route(url=>url.origin!==new URL(base).origin,route=>route.abort());
 await context.addInitScript(({key,now,kept,cloud})=>{
  localStorage.setItem('vvr-lang','ru');
  if(!localStorage.getItem('qa:seeded')){localStorage.setItem('qa:seeded','1');localStorage.setItem(key,now);localStorage.setItem(key+':cloud-base',now);localStorage.setItem(key+':before-import',kept);
   for(let i=0;i*1100<cloud.length;i++)localStorage.setItem('mock:save_0_'+i,cloud.slice(i*1100,(i+1)*1100));localStorage.setItem('mock:save_meta',JSON.stringify({generation:'0',count:Math.ceil(cloud.length/1100)}))}
  window.Telegram={WebApp:{initData:new URLSearchParams({user:JSON.stringify({id:1234567})}).toString(),ready(){},expand(){},CloudStorage:{getItem(k,done){done(null,localStorage.getItem('mock:'+k)??'')},setItem(k,v,done){localStorage.setItem('mock:'+k,v);done(null,true)}}}};
 },{key,now:hero(56,100),kept:hero(750,7000),cloud:hero(61,300)});
 const page=await context.newPage(),dialog=page.getByRole('dialog',{name:w.ask}),stage=k=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)??'null')?.stage,k);
 const pick=async()=>{await page.waitForTimeout(800);await dialog.locator('[data-copy=other]').getByRole('button',{name:w.go}).tap();await dialog.waitFor({state:'detached'})};
 try{
  // First another choice, which used to overwrite the only backup.
  await page.goto(base+'?miniapp=1');await dialog.waitFor();assert.ok((await dialog.innerText()).includes('7-1'));await pick();
  assert.deepEqual([await stage(key),await stage(key+':before-import'),await stage(key+':furthest-copy')],[61,56,750],'the furthest progress survives the next choice');
  await page.reload();await dialog.waitFor();const text=await dialog.innerText();assert.ok(text.includes('Сохранённая копия')&&text.includes('75-10'),text);
  if(process.env.SHOTS)await page.screenshot({path:`${out}/way-back.png`});
  await pick();assert.deepEqual([await stage(key),await stage(key+':before-import')],[750,61]);
  await page.reload();await page.locator('.bottom>.central').waitFor();await page.waitForTimeout(1500);assert.equal(await dialog.count(),0);assert.equal(await stage(key),750);
  console.log('ru 360: 56 → 61 → back to 750, nothing lost');
 }finally{await context.close()}
}
/** Before the player taps anything both copies are on the server too; the further one is what «Открыть облачную копию» shows.
 * Needs a build with VITE_VVR_COMMUNITY_URL: SERVER_COPIES=1 BASE_URL=http://127.0.0.1:18791/ */
async function serverCopies(browser){
 const context=await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true}),w=words.ru,rows=[],now=hero(56,100),kept=hero(750,7000);
 const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
 await context.route(url=>url.origin!==new URL(base).origin,async route=>{
  const request=route.request(),url=new URL(request.url());
  if(!url.pathname.includes('/vvr-community'))return route.abort();
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const body=request.postDataJSON(),reply=(status,json)=>route.fulfill({status,headers,json});
  if(url.pathname.endsWith('/backup')){
   assert.equal(request.headers().authorization,'Bearer qa-session');
   if('previous' in body){const n=rows.length-(body.previous?2:1);return reply(200,rows[n]?{revision:n+1,raw:rows[n],at:new Date().toISOString()}:null)}
   if(body.expected!==rows.length)return reply(409,{});
   rows.push(body.raw);return reply(200,rows.length);
  }
  return body.action==='login'?reply(200,{token:'qa-session'}):reply(503,{});
 });
 await context.addInitScript(({key,now,kept})=>{
  localStorage.setItem('vvr-lang','ru');
  if(!localStorage.getItem('qa:seeded')){localStorage.setItem('qa:seeded','1');localStorage.setItem(key,now);localStorage.setItem(key+':before-import',kept)}
  window.Telegram={WebApp:{initData:new URLSearchParams({user:JSON.stringify({id:1234567})}).toString(),ready(){},expand(){},CloudStorage:{getItem(k,done){done(null,'')},setItem(k,v,done){done(null,true)}}}};
 },{key,now,kept});
 const page=await context.newPage(),dialog=page.getByRole('dialog',{name:w.ask});
 try{
  await page.goto(base+'?miniapp=1');await dialog.waitFor();
  for(let i=0;i<100&&rows.length<2;i++)await page.waitForTimeout(50);
  assert.deepEqual(rows.map(raw=>JSON.parse(raw).stage),[56,750]);assert.equal(rows[1],kept,'the kept copy is stored whole');
  await page.waitForTimeout(800);await dialog.getByRole('button',{name:w.later}).tap();
  await page.reload();await dialog.waitFor();await page.waitForTimeout(1500);
  assert.equal(rows.filter(raw=>raw===kept).length,1,'the same copy is not stored twice');
  console.log('ru 360: both copies stored on the server before the choice');
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 if(process.env.SERVER_COPIES)try{return await serverCopies(browser)}finally{await browser.close()}
 try{await Promise.all([wayBack(browser),...[[320,568,'ru','other'],[360,740,'en','current'],[390,844,'ru','current'],[430,932,'en','other']].map(a=>scenario(browser,...a))])}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
