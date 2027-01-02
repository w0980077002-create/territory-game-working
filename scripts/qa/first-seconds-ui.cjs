// A newcomer who presses nothing still sees the game move: the very first fight starts by itself after a few seconds.
// It never starts behind an open window, a player who pauses stays paused, and the next launch goes on by itself.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',output=process.env.OUT||'.tmp/window-qa/first-seconds';fs.mkdirSync(output,{recursive:true});
async function scenario(browser,width,height,lang){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());await context.addInitScript(lang=>localStorage.setItem('vvr-lang',lang),lang);
 const launch=async panel=>{
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'?testProfile=newcomer&autostart');
  // The very first march begins within a second, so the window opens in the same step.
  await page.waitForFunction(panel=>{const game=window.__lootborn;if(!game?.battle)return false;if(panel)game.useGame.getState().open(panel);return true},panel,{polling:20});
  await page.locator('.battle-status.first-start').waitFor();return page;
 };
 const running=page=>page.evaluate(()=>window.__lootborn.battle.running);
 try{
  // An open window holds the start; closing it lets the march begin.
  const page=await launch('quests');
  await page.waitForTimeout(4500);assert.equal(await running(page),false,'nothing starts behind a window');
  await page.locator('.modal-header .close').first().tap();
  await page.locator('button.central[aria-pressed=true]').waitFor({timeout:8000});
  assert.equal(await page.locator('.battle-status.first-start').count(),0);
  await page.screenshot({path:`${output}/${lang}-${width}.png`});
  // A pause before the first victory is the player's own choice.
  await page.waitForTimeout(1600); // past the guard of a late tap
  await page.locator('button.central').tap();await page.locator('button.central[aria-pressed=false]').waitFor();
  await page.waitForTimeout(4500);assert.equal(await running(page),false,'a pause is respected');
  assert.equal(await page.evaluate(()=>window.__lootborn.useGame.getState().p.kills),0);
  // The pause has one large action, and it continues the fight.
  const again=page.locator('.battle-status.first-start'),go=page.locator('button.central[aria-pressed=true]');
  await again.tap();await go.waitFor();
  await page.waitForFunction(()=>window.__lootborn.useGame.getState().p.kills>0,null,{timeout:60000});
  assert.equal(await page.evaluate(()=>window.__lootborn.useGame.getState().p.world.counts.cache),1,'the dog digs up the first find');
  await page.locator('button.central').tap();await page.locator('button.central[aria-pressed=false]').waitFor();
  assert.equal((await again.innerText()).trim(),lang==='en'?'Continue the battle':'Продолжить бой');
  const button=await again.boundingBox();assert.ok(button.height>=43&&button.x>=0&&button.x+button.width<=width,JSON.stringify(button));
  await page.screenshot({path:`${output}/${lang}-${width}-pause.png`});
  await again.tap();await go.waitFor();
  // The next launch, in the middle of the first stage: the march goes on without a tap.
  await page.close();const back=await launch();
  assert.equal(await running(back),false);await back.locator('button.central[aria-pressed=true]').waitFor({timeout:8000});
  assert.ok(await back.evaluate(()=>window.__lootborn.useGame.getState().p.kills)>0,'the same hero');
  assert.deepEqual(errors,[]);console.log(`${lang} ${width} px: starts by itself, waits for windows, respects a pause, goes on at the next launch`);
 }finally{await context.close()}
}
// A finger already on its way when the march begins by itself: the late tap neither pauses the fight nor opens a window.
async function lateTap(browser,target){
 const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});await context.route('https://telegram.org/**',route=>route.abort());
 try{
  const page=await context.newPage();await page.goto(base+'?testProfile=newcomer&autostart');await page.waitForFunction(()=>window.__lootborn?.battle);
  const box=await page.locator(target).first().boundingBox();
  await page.waitForFunction(()=>window.__lootborn.battle.running);await page.waitForTimeout(200);
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(()=>[window.__lootborn.battle.running,window.__lootborn.useGame.getState().panel]),[true,null],target);
  // A moment later the axes pause as always.
  await page.waitForTimeout(1500);await page.locator('button.central').tap();await page.locator('button.central[aria-pressed=false]').waitFor();
  console.log('late tap on '+target+': the fight goes on');
 }finally{await context.close()}
}
// Android WebView before 98 and iOS before 15.4 have none of these. Every action used to throw there, so nothing could be played.
async function olderPhone(browser){
 const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true}),errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.addInitScript(()=>{for(const [o,k] of [[window,'structuredClone'],[Object,'hasOwn'],[Array.prototype,'at'],[String.prototype,'at'],[Crypto.prototype,'randomUUID'],[AbortSignal,'timeout'],[AbortSignal,'any'],[CanvasRenderingContext2D.prototype,'roundRect'],[Navigator.prototype,'locks'],[window,'reportError'],[window,'requestIdleCallback']])delete o[k]});
 try{
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'?testProfile=newcomer&autostart');await page.waitForFunction(()=>window.__lootborn?.battle);
  assert.deepEqual(await page.evaluate(()=>[typeof AbortSignal.any,typeof navigator.locks]),['undefined','undefined']);
  await page.waitForFunction(()=>window.__lootborn.useGame.getState().p.kills>0,{},{timeout:60000}).catch(()=>{throw Error('no victory on an older phone: '+errors[0])});
  const kills=()=>page.evaluate(()=>window.__lootborn.useGame.getState().p.kills),before=await kills();
  await page.reload();await page.waitForFunction(()=>window.__lootborn?.battle);assert.ok(await kills()>=before,'progress kept');
  await page.screenshot({path:output+'/older-phone.png'});assert.deepEqual(errors,[]);console.log('older phone: first fight, victory, reload with progress');
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{for(const lang of ['ru','en'])await Promise.all([[320,568],[360,780],[390,844],[430,932]].map(([w,h])=>scenario(browser,w,h,lang)));for(const target of ['button.central','.battle-status'])await lateTap(browser,target);await olderPhone(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
