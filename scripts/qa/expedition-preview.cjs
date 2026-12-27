// Isolated fixture for a reachable campaign, then real taps and real victories. No synthetic progress after launch.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fixture=require('./ui-fixture.cjs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',key='lootborn-codex-v1:test:expedition';
const state=p=>p.evaluate(()=>{const g=window.__lootborn.useGame.getState();return {wins:g.p.saga?.n['win:campaign']??0,bosses:g.p.bosses,gold:g.p.gold,gems:g.p.gems,mission:g.p.mission,running:g.battle.running,panel:g.panel}});
async function scenario(browser,width,height,lang,full){
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('https://telegram.org/**',r=>r.fulfill({body:'',contentType:'application/javascript'}));
 const p=fixture(13);p.wave=1;p.inventory=[];p.pendingLoot=[];delete p.rewardOffer;p.mission=p.bosses;
 await ctx.addInitScript(({key,p,lang})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(p));localStorage.setItem('vvr-lang',lang)},{key,p,lang});
 try{
  await page.goto(base+'?testProfile=expedition');await page.waitForFunction(()=>!!window.__lootborn?.battle);
  const open=async()=>{await page.locator('.side').nth(1).tap();await page.locator('[data-expedition-preview]').tap()};
  await open();const dialog=page.locator('dialog').last();
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'dialog fits '+width);
  if(lang==='en')assert.doesNotMatch(await dialog.innerText(),/[а-яё]/i);
  await page.locator('[data-expedition-route="'+(full?'forest':'bridge')+'"]').tap();
  assert.equal(await page.locator('[data-expedition-choice]').count(),0,'no progress without victory');
  await page.reload();await page.waitForFunction(()=>!!window.__lootborn?.battle);await open();
  await page.locator('[data-expedition-phase="outbound"]').waitFor();
  assert.equal(await page.locator('[data-expedition-route]').count(),0,'route choice persists');
  if(!full)return;
  async function win(n){
   const before=await state(page);
   await page.locator('[data-expedition-battle]').tap();
   await page.waitForFunction(()=>!window.__lootborn.useGame.getState().panel);
   if(!(await state(page)).running){await page.locator('button.central').tap()}
   await page.waitForFunction(goal=>(window.__lootborn.useGame.getState().p.saga?.n['win:campaign']??0)>=goal,before.wins+n,{timeout:240000});
   await page.waitForFunction(()=>!window.__lootborn.useGame.getState().panel,undefined,{timeout:30000});
   await open();
  }
  await win(3);
  await page.locator('[data-expedition-choice="escort"]').tap();
  assert.equal(await page.locator('[data-expedition-finish]').count(),0,'second leg must earn its own wins');
  await win(2);
  await page.locator('[data-expedition-finish]').waitFor();
  const before=await state(page);await page.locator('[data-expedition-finish]').tap();
  await page.locator('[data-expedition-phase="done"]').waitFor();
  const after=await state(page);
  for(const k of ['gold','gems','mission','wins','bosses'])assert.equal(after[k],before[k],'preview completion does not grant '+k);
  assert.equal(await page.locator('[data-expedition-finish]').count(),0,'completion once');
  await page.reload();await page.waitForFunction(()=>!!window.__lootborn?.battle);await open();
  await page.locator('[data-expedition-phase="done"]').waitFor();
  console.log('RU 320 actual 3+2 campaign wins, saved choice, completion and no preview payout PASS');
 }finally{assert.deepEqual(errors,[]);await ctx.close()}
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});try{await scenario(b,320,568,'ru',true);await scenario(b,390,844,'en',false)}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
