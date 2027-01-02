// Isolated fixture for a reachable campaign, then real taps and real victories. No synthetic progress after launch.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fixture=require('./ui-fixture.cjs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',key='lootborn-codex-v1:test:expedition';
const state=p=>p.evaluate(()=>{const g=window.__lootborn.useGame.getState();return {dungeon:g.p.saga?.n['win:dungeon']??0,wins:g.p.saga?.n['win:campaign']??0,bosses:g.p.bosses,gold:g.p.gold,gems:g.p.gems,mission:g.p.mission,running:g.battle.running,panel:g.panel}});
async function scenario(browser,width,height,lang,full,bridge=false){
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
  const shot=async name=>{if(process.env.OUT)await page.screenshot({path:process.env.OUT+'/'+lang+'-'+width+'-'+name+'.png'})};
  await shot('choice');
  await page.locator('[data-expedition-route="'+(bridge?'bridge':'forest')+'"]').tap();
  // Wait for the cross-tab lock and the persisted decision before testing reload.
  await page.locator('[data-expedition-phase="outbound"]').waitFor();
  assert.equal(await page.locator('[data-expedition-choice]').count(),0,'no progress without victory');
  await page.reload();await page.waitForFunction(()=>!!window.__lootborn?.battle);await open();
  await page.locator('[data-expedition-phase="outbound"]').waitFor();
  assert.equal(await page.locator('[data-expedition-route]').count(),0,'route choice persists');
  await shot('route');
  if(!full)return;
  // Separate deliberate actions from App's 350 ms protection against double taps.
  const deliberate=async selector=>{
   const button=page.locator(selector).first();
   await button.waitFor();await button.scrollIntoViewIfNeeded();await page.waitForTimeout(400);
   await button.tap();
  };
  async function win(n,lair=false){
   const before=await state(page);
   await deliberate('[data-expedition-battle]');
   await page.locator('[data-panel="item"], [data-panel="adventure"], [data-panel="lair"]').first().waitFor();
   if(await page.evaluate(()=>window.__lootborn.useGame.getState().panel==='item')){
    await deliberate('.item-decisions button:nth-child(2)');
    await page.waitForFunction(()=>!window.__lootborn.useGame.getState().panel);
    await open();await deliberate('[data-expedition-battle]');
   }
   if(lair){
    await page.locator('[data-panel="lair"] .game-tile').first().tap();
    await page.locator('dialog').last().locator('button.action').first().tap();
   }else await deliberate('.route-campaign');
   await page.waitForFunction(()=>!window.__lootborn.useGame.getState().panel);
   if(!(await state(page)).running){await deliberate('button.central')}
   if(lair)await page.waitForFunction(goal=>(window.__lootborn.useGame.getState().p.saga?.n['win:dungeon']??0)>=goal,before.dungeon+1,{timeout:240000});
   else await page.waitForFunction(goal=>(window.__lootborn.useGame.getState().p.saga?.n['win:campaign']??0)>=goal,before.wins+n,{timeout:240000});
   await page.waitForFunction(()=>!window.__lootborn.useGame.getState().panel,undefined,{timeout:30000});
   console.log(lang,width,lair?'lair':'campaign',await state(page));
   await open();
  }
  if(bridge){await win(2);await win(1,true)}else await win(3);
  await shot('decision');
  assert.equal(await page.locator('[data-expedition-phase="outbound"]').count(),1);
  await page.locator('[data-expedition-choice="'+(bridge?'scout':'escort')+'"]').tap();
  await page.locator('[data-expedition-phase="return"]').waitFor();
  assert.equal(await page.locator('[data-expedition-finish]').count(),0,'second leg must earn its own wins');
  if(bridge){
   await page.reload();await page.waitForFunction(()=>!!window.__lootborn?.battle);await open();
   await page.locator('[data-expedition-phase="return"]').waitFor();
   assert.match(await page.locator('[data-expedition-phase="return"]').innerText(),/watchtower/i);
  }
  if(bridge){await win(1);await win(1,true)}else await win(2);
  await page.locator('[data-expedition-finish]').waitFor();
  const before=await state(page);await page.locator('[data-expedition-finish]').tap();
  await page.locator('[data-expedition-phase="done"]').waitFor();
  const after=await state(page);
  for(const k of ['gold','gems','mission','wins','bosses'])assert.equal(after[k],before[k],'preview completion does not grant '+k);
  assert.equal(await page.locator('[data-expedition-finish]').count(),0,'completion once');
  await page.reload();await page.waitForFunction(()=>!!window.__lootborn?.battle);await open();
  await page.locator('[data-expedition-phase="done"]').waitFor();
  await shot('done');
  console.log(lang,width,bridge?'bridge':'forest','3+2 combat wins, saved choice, no preview payout PASS');
 }catch(e){console.log(await state(page),await page.locator('body').innerText().then(t=>t.slice(-600)));if(process.env.OUT)await page.screenshot({path:process.env.OUT+'/failed-'+lang+'.png'});throw e}finally{assert.deepEqual(errors,[]);await ctx.close()}
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});try{if(process.env.MATRIX){
 for(const lang of ['ru','en'])for(const width of [320,360,390,430,1280])await scenario(b,width,780,lang,false,true)
}else if(process.env.BRIDGE)await scenario(b,390,844,'en',true,true);
else {await scenario(b,320,568,'ru',true);await scenario(b,390,844,'en',true,true)}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
