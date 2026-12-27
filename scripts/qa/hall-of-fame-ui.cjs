// «Зал славы»: the bosses beaten so far and the next one, readable on every phone width, in both languages.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',out=process.env.OUT||'.tmp/window-qa/hall';fs.mkdirSync(out,{recursive:true});
const words={ru:['Зал славы','Повержен','Следующий'],en:['Hall of Fame','Defeated','Next']};
async function scenario(browser,width,height,lang,stage,beaten,victories){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.SHOTS?2:1}),errors=[];
 await context.route(url=>url.origin!==new URL(base).origin,route=>route.abort());await context.addInitScript(l=>localStorage.setItem('vvr-lang',l),lang);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(base+'?testProfile=newcomer');await page.waitForFunction(()=>window.__lootborn?.battle);
  await page.evaluate(stage=>{const g=window.__lootborn.useGame.getState();g.mutate(p=>{p.stage=stage;p.bosses=stage-1;p.wave=1});g.open('collection')},stage);
  const before=await page.evaluate(()=>{const p=window.__lootborn.useGame.getState().p;return JSON.stringify([p.gold,p.gems,p.stage,p.saga])});
  await page.getByRole('button',{name:words[lang][0]}).tap();const hall=page.locator('.hall');await hall.waitFor();
  assert.equal(await hall.locator('.coll-progress b').innerText(),beaten+'/60');assert.equal((await hall.locator('.hall-count b').innerText()).replace(/\D/g,''),String(victories));
  assert.equal(await hall.locator('details').count(),6);assert.equal(await hall.locator('details[open]').count(),1);
  assert.equal(await hall.locator('.ahead').count(),1);assert.ok((await hall.locator('.ahead').innerText()).includes(words[lang][2]));
  await page.waitForTimeout(400);await page.screenshot({path:`${out}/${lang}-${width}-${stage}.png`});
  const cut=await page.evaluate(()=>{const dialog=document.querySelector('.hall').closest('[role=dialog]').getBoundingClientRect();
   return [...document.querySelectorAll('.hall *,.compact-tabs button')].filter(e=>e.getClientRects().length).filter(e=>{const r=e.getBoundingClientRect();return r.left<dialog.left-1||r.right>dialog.right+1||e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline'}).map(e=>e.className+':'+e.textContent.slice(0,40))});
  assert.deepEqual(cut,[],'nothing leaves the window');
  if(lang==='en')assert.ok(!/[а-яё]/i.test(await hall.innerText()),await hall.innerText());
  const scout=hall.locator('.hall-scout');assert.equal(await scout.locator('.scout-phases > li').count(),3);
  assert.ok((await scout.locator('.scout-trophy').innerText()).includes(lang==='ru'?(stage===1?'Гарантированный':'Возможный'):(stage===1?'Guaranteed':'Possible')));
  if(stage===1)assert.match(await scout.innerText(),lang==='ru'?/Ледяной кокон[^]*Ядовитый прилив[^]*Молот Тора очищает паутину/:/Ice cocoon[^]*Poison tide[^]*Thor/i,'the first boss shows her own attacks and advice');
  await scout.scrollIntoViewIfNeeded();await page.screenshot({path:`${out}/scout-${lang}-${width}-${stage}.png`});
  const far=hall.locator('details').nth(victories%60<50?5:0);await far.locator('summary').tap();await page.waitForTimeout(150);assert.equal(await hall.locator('details[open]').count(),2);
  if(victories<50)assert.ok(!(await far.innerText()).includes('Владыка'),'a boss still ahead keeps the secret');
  assert.equal(await page.evaluate(()=>{const p=window.__lootborn.useGame.getState().p;return JSON.stringify([p.gold,p.gems,p.stage,p.saga])}),before,'looking changes nothing');
  for(const [index,panel] of [[0,'equipment'],[1,'skills']]){
   const button=page.locator('.scout-prepare button').nth(index);assert.ok((await button.boundingBox()).height>=44);await button.tap();
   await page.waitForFunction(name=>window.__lootborn.useGame.getState().panel===name,panel);
   await page.evaluate(()=>window.__lootborn.useGame.getState().open('collection'));await page.getByRole('button',{name:words[lang][0]}).tap();await hall.waitFor();
  }
  assert.deepEqual(errors,[]);console.log(`${lang} ${width}: ${beaten}/60 beaten, ${victories} wins, next is shown`);
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{await Promise.all([[320,568,'ru',6,5,5],[360,740,'en',26,25,25],[390,844,'ru',3953,60,3952],[430,932,'en',1,0,0]].map(a=>scenario(browser,...a)))}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
