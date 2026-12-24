// Two devices, two copies of progress: the game asks which one to continue, changes nothing without a tap and keeps the other.
// node --import tsx scripts/qa/fixtures.ts; BASE_URL=http://localhost:5173/ node scripts/qa/save-choice-ui.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const fixture=require('./ui-fixture.cjs');
const base=process.env.BASE_URL||'http://localhost:5173/',out=process.env.OUT||'.tmp/window-qa/save-choice';fs.mkdirSync(out,{recursive:true});
const key='lootborn-codex-v1:telegram:1234567';
const words={ru:{ask:'Какой прогресс продолжить?',go:'Продолжить',sure:'Да, продолжить',later:'Решить позже'},en:{ask:'Which progress to continue?',go:'Resume',sure:'Yes, continue',later:'Decide later'}};
const hero=(stage,gold)=>JSON.stringify({...fixture(stage<50?34:60),stage,gold});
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
  assert.equal(await copy('telegram').getAttribute('data-ahead'),'true');assert.equal(await copy('device').getAttribute('data-ahead'),null);
  assert.ok((await copy('telegram').innerText()).includes('6-2'));assert.ok((await copy('device').innerText()).includes('5-2'));
  const fit=await dialog.evaluate(d=>{const r=d.getBoundingClientRect(),b=d.querySelector('.modal-body');return {inside:r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight+1,wide:b.scrollWidth-b.clientWidth,
   tall:b.scrollHeight-b.clientHeight,rows:[...d.querySelectorAll('.save-copy')].map(c=>[...c.querySelectorAll('dl div')].map(e=>Math.round(e.getBoundingClientRect().top)).join()),buttons:[...d.querySelectorAll('.save-copy .action')].map(e=>({h:e.getBoundingClientRect().height,cut:e.scrollWidth>e.clientWidth,y:Math.round(e.getBoundingClientRect().top)}))}});
  assert.ok(fit.inside&&fit.wide<=0&&fit.tall<=1,JSON.stringify(fit));assert.ok(fit.buttons.every(b=>b.h>=44&&!b.cut)&&fit.buttons[0].y===fit.buttons[1].y,JSON.stringify(fit.buttons));
  assert.equal(fit.rows[0],fit.rows[1],'the rows of both copies stand on the same lines');
  if(lang==='en')assert.doesNotMatch(await dialog.innerText(),/[А-Яа-яЁё]/);
  if(process.env.SHOTS)await page.screenshot({path:`${out}/${lang}-${width}.png`});
  // Later: nothing is replaced on either side, and the same launch does not ask twice.
  await page.waitForTimeout(700);await dialog.getByRole('button',{name:w.later}).tap();await dialog.waitFor({state:'detached'});
  await hide();await quiet('one question per launch');
  assert.equal((await local()).stage,42);assert.equal(await writes(),0,'the copy of the other device is not overwritten');
  await reload();await dialog.waitFor();await page.waitForTimeout(800);
  if(choice==='telegram'){
   await copy('telegram').getByRole('button',{name:w.go}).tap();await dialog.waitFor({state:'detached'});
   const now=await local();assert.deepEqual([now.stage,now.gold],[52,5000]);
   assert.equal((await local(key+':before-import')).stage,42,'the progress of this device is kept');
  }else{
   await copy('device').getByRole('button',{name:w.go}).tap();
   assert.ok(await dialog.isVisible());assert.equal((await copy('device').getByRole('alert').count()),1,'the smaller progress needs a second tap');
   if(process.env.SHOTS)await page.screenshot({path:`${out}/${lang}-${width}-sure.png`});
   await copy('device').getByRole('button',{name:w.sure}).tap();await dialog.waitFor({state:'detached'});
   assert.equal((await local()).stage,42);assert.equal(await page.evaluate(k=>localStorage.getItem(k),key+':before-import'),other,'the Telegram copy is kept whole');
  }
  await hide();await uploaded();assert.ok(await writes()>0);await reload();await quiet('the chosen progress is not questioned again');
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
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{await Promise.all([[320,568,'ru','telegram'],[360,740,'en','device'],[390,844,'ru','device'],[430,932,'en','telegram']].map(a=>scenario(browser,...a)))}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
