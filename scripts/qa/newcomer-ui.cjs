// The battle screen of a newcomer: sections appear step by step, nothing moves, an experienced hero sees everything.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',output=process.env.OUT||'.tmp/window-qa/newcomer';fs.mkdirSync(output,{recursive:true});
const all=['.side','.side-menu','.enter','.treasure-chest','.hud-mail'];
async function scenario(browser,width,height,lang){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.SHOTS?2:1}),errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());await context.addInitScript(lang=>localStorage.setItem('vvr-lang',lang),lang);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const boxes=()=>page.evaluate(all=>Object.fromEntries(all.flatMap(sel=>[...document.querySelectorAll(sel)].map(e=>{const r=e.getBoundingClientRect();return [(e.getAttribute('aria-label')||e.innerText).trim().replace(/\s*·.*/,''),[r.x,r.y,r.width,r.height].map(Math.round).join()]}))),all);
 const hero=change=>page.evaluate(change=>window.__lootborn.useGame.getState().mutate(p=>{Object.assign(p,change)}),change);
 try{
  await page.goto(base+'?testProfile=newcomer');await page.waitForFunction(()=>window.__lootborn?.battle);await page.locator('.central.first-start').waitFor();
  const first=await boxes(),steps=[first];if(process.env.SHOTS)await page.screenshot({path:`${output}/${lang}-${width}-1.png`});
  for(const bosses of [1,2,3]){await hero({bosses,mission:bosses});await page.waitForTimeout(150);steps.push(await boxes());if(process.env.SHOTS)await page.screenshot({path:`${output}/${lang}-${width}-${bosses+1}.png`})}
  const sizes=steps.map(s=>Object.keys(s).length);
  assert.deepEqual(sizes,[5,7,10,12],JSON.stringify(steps.map(s=>Object.keys(s))));
  // Every button stands exactly where it stands on the full screen.
  for(const step of steps)for(const [name,box] of Object.entries(step))assert.equal(box,steps[3][name],name);
  assert.equal(await page.locator('.side-fresh').count(),2,'the two new sections glow');
  await hero({bosses:20,mission:20});await page.waitForTimeout(150);assert.deepEqual(await boxes(),steps[3]);assert.equal(await page.locator('.side-fresh').count(),0);
  // The first fight starts by the same axes and nothing is lost after a reload.
  await page.locator('button.central').tap();await page.waitForFunction(()=>window.__lootborn.battle.running);
  await page.reload();await page.waitForFunction(()=>window.__lootborn?.battle);assert.deepEqual(await boxes(),steps[3]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  console.log(`${lang} ${width} px: ${sizes.join(' → ')} buttons around the battle, same places`);
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{for(const lang of ['ru','en'])await Promise.all([[320,568],[360,780],[390,844],[430,932]].map(([w,h])=>scenario(browser,w,h,lang)))}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
