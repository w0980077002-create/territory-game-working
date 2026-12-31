// An English player never sees a Russian first screen: the game waits for its dictionary, asks again after a failure,
// and still opens (in Russian) when the dictionary cannot be had at all. Russian players never download it.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',output=process.env.OUT||'.tmp/window-qa/english-first';fs.mkdirSync(output,{recursive:true});
const dictionary=/\/en(\.polish)?(-[\w-]+)?\.json/;
async function open(browser,width,lang,answer){
 const context=await browser.newContext({viewport:{width,height:Math.round(width*2.1)},isMobile:true,hasTouch:true}),errors=[];let asked=0;
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.route(dictionary,route=>answer(route,++asked));
 await context.addInitScript(lang=>{
  localStorage.setItem('vvr-lang',lang);window.__russian=[];
  // Every painted frame: what the first action says.
  const look=()=>{const e=document.querySelector('.battle-status.first-start');if(e&&/[а-яё]/i.test(e.innerText))window.__russian.push(e.innerText);requestAnimationFrame(look)};requestAnimationFrame(look);
 },lang);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'?testProfile=newcomer',{waitUntil:'commit'});
 return {page,context,errors,asked:()=>asked,russian:()=>page.evaluate(()=>window.__russian)};
}
const ready=page=>page.locator('.battle-status.first-start').waitFor({timeout:40000});
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const width of [320,360,390,430]){
   const slow=await open(browser,width,'en',async route=>{await new Promise(r=>setTimeout(r,1500));await route.continue()});
   await slow.page.getByText('VS ROME').first().waitFor();
   if(!await slow.page.locator('.battle-status').count())await slow.page.screenshot({path:`${output}/loading-${width}.png`});
   await ready(slow.page);await slow.page.waitForTimeout(500);
   assert.deepEqual(await slow.russian(),[],'no Russian frame while the dictionary is slow');assert.deepEqual(slow.errors,[]);
   await slow.page.screenshot({path:`${output}/en-${width}.png`});await slow.context.close();
  }
  const lost=await open(browser,360,'en',(route,n)=>n<=2?route.abort():route.continue());
  await ready(lost.page);assert.deepEqual(await lost.russian(),[],'a lost answer is asked for again');assert.ok(lost.asked()>=4);await lost.context.close();
  const none=await open(browser,360,'en',route=>route.abort());
  await ready(none.page);await none.page.locator('button.central').tap();await none.page.waitForFunction(()=>window.__lootborn.battle.running);
  assert.deepEqual(none.errors,[]);await none.context.close();
  const ru=await open(browser,360,'ru',route=>route.continue());
  await ready(ru.page);await ru.page.waitForTimeout(500);assert.equal(ru.asked(),0,'Russian players do not download the dictionary');await ru.context.close();
  console.log('English first screen at 320–430, a lost dictionary asked again, playable without it, nothing extra for Russian');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
