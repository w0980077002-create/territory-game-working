// The first finds of a newcomer: one tap between fights wears them, an experienced hero never sees the hint.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',output=process.env.OUT||'.tmp/window-qa/first-gear';fs.mkdirSync(output,{recursive:true});
const words={ru:['Надеть находку','Надеть находки','Получить награду!'],en:['Wear your find','Wear your finds','Claim reward!']};
async function scenario(browser,width,height,lang){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.SHOTS?2:1}),errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());await context.addInitScript(lang=>localStorage.setItem('vvr-lang',lang),lang);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 // The finds: a stronger copy of what is worn, so the drop table does not decide the check.
 const find=n=>page.evaluate(n=>window.__lootborn.useGame.getState().mutate(p=>{for(const slot of ['helmet','boots'].slice(0,n)){const worn=p.equipment[slot];p.inventory.push({...worn,id:'find-'+slot+'-'+n,level:worn.level+3,hp:worn.hp+40,atk:worn.atk+9,def:worn.def+9})}}),n);
 const cp=()=>page.locator('button.power').getAttribute('aria-label').then(s=>Number(s.replace(/\D/g,'')));
 try{
  await page.goto(base+'?testProfile=newcomer');await page.waitForFunction(()=>window.__lootborn?.battle);
  const hint=page.locator('.wear-finds');await find(1);await page.waitForTimeout(150);
  assert.equal(await hint.count(),0,'before the first fight the only gold button starts it');
  await page.locator('button.battle-status.first-start').tap();await hint.waitFor();
  assert.ok((await hint.innerText()).includes(words[lang][0]));assert.ok(!(await hint.innerText()).includes(words[lang][1]));
  await find(2);await page.waitForFunction(text=>document.querySelector('.wear-finds')?.innerText.includes(text),words[lang][1]);
  const box=await hint.boundingBox();assert.ok(box.height>=44&&box.x>=0&&box.x+box.width<=width,JSON.stringify(box));
  assert.ok(await hint.evaluate(e=>e.scrollWidth<=e.clientWidth&&e.scrollHeight<=e.clientHeight),'the text fits');
  if(process.env.SHOTS)await page.screenshot({path:`${output}/${lang}-${width}.png`});
  const before=await cp(),promised=Number((await hint.locator('small').innerText()).replace(/\D/g,''));
  await hint.tap();await hint.waitFor({state:'detached'});
  assert.equal(await cp(),before+promised,'the button promises exactly what the hero gets');
  assert.equal(await page.locator('dialog[open]').count(),0);assert.ok(await page.evaluate(()=>window.__lootborn.battle.running),'the walk goes on');
  // The first chapter reward glows, an experienced hero keeps the usual screen.
  await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{p.bosses=1}));
  await page.locator('.mission.has-reward').waitFor();assert.ok((await page.locator('.mission').innerText()).includes(words[lang][2]),await page.locator('.mission').innerText());
  await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{p.bosses=20;p.mission=19}));await find(2);await page.waitForTimeout(200);
  assert.equal(await hint.count(),0);assert.equal(await page.locator('.mission.has-reward').count(),0);
  assert.deepEqual(errors,[]);console.log(`${lang} ${width}: finds worn with one tap, power +${promised}`);
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{await Promise.all([[320,568,'ru'],[360,740,'en'],[390,844,'ru'],[430,932,'en']].map(a=>scenario(browser,...a)))}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
