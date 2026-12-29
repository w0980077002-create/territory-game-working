// A newcomer who presses nothing still sees the game move: the very first fight starts by itself after a few seconds.
// It never starts behind an open window, and a player who pauses stays paused.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',output=process.env.OUT||'.tmp/window-qa/first-seconds';fs.mkdirSync(output,{recursive:true});
async function scenario(browser,width,height,lang){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());await context.addInitScript(lang=>localStorage.setItem('vvr-lang',lang),lang);
 const open=async()=>{
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'?testProfile=newcomer&autostart');await page.waitForFunction(()=>window.__lootborn?.battle);
  await page.locator('.battle-status.first-start').waitFor();return page;
 };
 const running=page=>page.evaluate(()=>window.__lootborn.battle.running);
 try{
  // An open window holds the start; closing it lets the march begin.
  const page=await open();
  await page.evaluate(()=>window.__lootborn.useGame.getState().open('quests'));
  await page.waitForTimeout(4500);assert.equal(await running(page),false,'nothing starts behind a window');
  await page.locator('.modal-header .close').first().tap();
  await page.locator('button.central[aria-pressed=true]').waitFor({timeout:8000});
  assert.equal(await page.locator('.battle-status.first-start').count(),0);
  await page.screenshot({path:`${output}/${lang}-${width}.png`});
  // A pause before the first victory is the player's own choice.
  await page.locator('button.central').tap();await page.locator('button.central[aria-pressed=false]').waitFor();
  await page.waitForTimeout(4500);assert.equal(await running(page),false,'a pause is respected');
  assert.equal(await page.evaluate(()=>window.__lootborn.useGame.getState().p.kills),0);
  assert.deepEqual(errors,[]);console.log(`${lang} ${width} px: starts by itself, waits for windows, respects a pause`);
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
 try{for(const lang of ['ru','en'])await Promise.all([[320,568],[360,780],[390,844],[430,932]].map(([w,h])=>scenario(browser,w,h,lang)));await olderPhone(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
