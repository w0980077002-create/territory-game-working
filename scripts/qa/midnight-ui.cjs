// «Полночь 2027»: the card, a real victory, the chest, the title after a reload and what an ordinary player sees before, during and after the season.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',output=process.env.OUT||'.tmp/window-qa/midnight';fs.mkdirSync(output,{recursive:true});
const day=n=>base+'?hero=midnight-2027&midnightDay='+n;
const box=(page,sel)=>page.locator(sel).evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom}});
const apart=(a,b)=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1;
async function open(browser,{width=390,height=844,lang='ru',url,reduced}){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.SHOTS?2:1,reducedMotion:reduced?'reduce':'no-preference'}),errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());await context.addInitScript(lang=>localStorage.setItem('vvr-lang',lang),lang);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.waitForFunction(()=>window.__lootborn?.battle);
 return {context,page,errors};
}
const hero=(page,change)=>page.evaluate(change=>window.__lootborn.useGame.getState().mutate(p=>{Object.assign(p,change)}),change);
const state=page=>page.evaluate(()=>window.__lootborn.useGame.getState().p.saga?.box.midnight_2027);
async function journey(browser,width,height,lang){
 const {context,page,errors}=await open(browser,{width,height,lang,url:day(1)}),shot=name=>process.env.SHOTS?page.screenshot({path:`${output}/${lang}-${width}-${name}.png`}):undefined;
 try{
  assert.equal(await page.locator('.midnight-entry').count(),0,'the first fights of a newcomer stay free of the card');
  await hero(page,{bosses:20,mission:20,level:14,gold:5000});
  const entry=page.locator('.midnight-entry');await entry.waitFor();
  const card=await box(page,'.midnight-entry');
  for(const other of ['.treasure-chest','[aria-label="Арена"],[aria-label="Arena"]','.hp-panel','.battle-row'])assert.ok(apart(card,await box(page,other)),'the card covers '+other);
  assert.ok(card.right<=width&&card.right-card.left>=44&&card.bottom-card.top>=44);
  await shot('main');await entry.tap();
  const first=page.locator('.midnight-paths article').first();await first.locator('.action').tap();
  assert.equal((await state(page)).path,'defender');assert.equal(await page.locator('.midnight-garland i').count(),7);
  assert.equal(await page.locator('.midnight-paths article[data-locked] .action').count(),0,'a closed path has no button');
  assert.ok(await page.evaluate(()=>{const b=document.querySelector('.modal-body');return b.scrollWidth<=b.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth}),'no sideways scroll');
  const heights=await page.locator('.midnight-panel .action').evaluateAll(all=>all.map(e=>e.getBoundingClientRect().height));assert.ok(heights.every(h=>h>=44),heights.join());
  if(lang==='en')assert.ok(!/[А-Яа-яЁё]/.test(await page.locator('.midnight-panel').innerText()),'untranslated text');
  await shot('paths');await first.locator('.action').tap();
  await page.waitForFunction(()=>window.__lootborn.battle.running,null,{timeout:4000});
  assert.equal(await page.locator('.midnight-panel').count(),0,'«В бой» closes the window and the fight goes on');
  // A real fight won by the real engine: only its last blow is hurried.
  await page.waitForFunction(()=>window.__lootborn.battle.phase==='fight',null,{timeout:20000});
  await page.evaluate(()=>{for(const u of window.__lootborn.battle.units)u.hp=1});
  await page.waitForFunction(()=>window.__lootborn.useGame.getState().p.saga?.box.midnight_2027.done.defender===1,null,{timeout:15000});
  assert.equal((await page.locator('.midnight-count').innerText()).trim(),'1/7');await page.waitForTimeout(600);await shot('salute');
  await page.reload();await page.waitForFunction(()=>window.__lootborn?.battle);assert.equal((await state(page)).done.defender,1,'a reload neither loses nor repeats the lamp');
  for(let i=0;i<6;i++)await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{p.saga.n['win:farm']=(p.saga.n['win:farm']??0)+1}));
  const money=()=>page.evaluate(()=>{const p=window.__lootborn.useGame.getState().p;return [p.gold,p.gems,p.chaosite,p.inventory.length].join()}),before=await money();
  await page.locator('.midnight-entry').tap();await page.locator('.midnight-chest .action').dblclick();
  await page.locator('.midnight-chest.is-open').waitFor();assert.deepEqual((await state(page)).chests,['defender']);assert.equal(await money(),before,'the chest changes no currency');await shot('chest');
  // After the season the title stays and the card is gone.
  await page.goto(day(8));await page.waitForFunction(()=>window.__lootborn?.battle);await page.locator('.midnight-title').waitFor();
  assert.equal(await page.locator('.midnight-entry').count(),0);{const title=await box(page,'.midnight-title');for(const other of ['.avatar','.stage-path','[aria-label="Задания"],[aria-label="Quests"]'])if(await page.locator(other).count()===1)assert.ok(apart(title,await box(page,other)),'the title covers '+other)}
  await shot('title');assert.deepEqual(errors,[]);console.log(`${lang} ${width}: card → fight → chest → title`);
 }finally{await context.close()}
}
/** The Troll: starts from the window, leaves the card, loses nothing on a reload, and gives the interrupted fight back. */
async function troll(browser,width,height,lang){
 const {context,page,errors}=await open(browser,{width,height,lang,url:day(1)}),shot=name=>process.env.SHOTS?page.screenshot({path:`${output}/${lang}-${width}-${name}.png`}):undefined;
 const mode=()=>page.evaluate(()=>window.__lootborn.battle.mode),fight=()=>page.evaluate(()=>{const e=window.__lootborn.useGame.getState().p.encounter;return e.id+e.mode+e.hp});
 // The road to the Troll takes ten seconds; the same steps are made at once.
 const arrive=()=>page.evaluate(()=>{const b=window.__lootborn.battle;for(let i=0;i<900&&b.phase==='walk';i++)b.update(.05)});
 const start=async()=>{await page.locator('.midnight-entry').tap();const path=page.locator('.midnight-paths article').last();if(!(await state(page))?.path)await path.locator('.action').tap();await path.locator('.action').tap();await page.waitForFunction(()=>window.__lootborn.battle.mode==='yule'&&window.__lootborn.battle.running,null,{timeout:5000})};
 try{
  await hero(page,{bosses:20,mission:20,level:14,gold:5000});await start();const saved=await fight();
  assert.equal(await page.locator('.midnight-entry').count(),0,'one Troll on the screen');assert.equal(await page.locator('.midnight-panel').count(),0);
  await arrive();assert.equal(await fight(),saved,'the interrupted fight stays in the save');
  await page.waitForFunction(()=>window.__lootborn.battle.units[0].windup>0,null,{timeout:10000});await shot('troll');
  await page.reload();await page.waitForFunction(()=>window.__lootborn?.battle);assert.equal(await mode(),'campaign');assert.equal(await fight(),saved);
  await start();await arrive();
  const money=()=>page.evaluate(()=>{const p=window.__lootborn.useGame.getState().p;return [p.gold,p.gems,p.chaosite,p.kills,p.bosses,p.inventory.length].join()}),before=await money();
  await page.evaluate(()=>{window.__lootborn.battle.units[0].hp=1});await page.waitForFunction(()=>window.__lootborn.battle.phase==='victory',null,{timeout:15000});await page.waitForTimeout(500);await shot('troll-win');
  await page.locator('.midnight-chest .action').waitFor({timeout:8000});assert.equal(await mode(),'campaign');assert.equal(await fight(),saved);assert.equal(await money(),before,'the fight pays nothing');
  await page.locator('.midnight-chest .action').tap();await page.locator('.midnight-chest.is-open').waitFor();assert.deepEqual((await state(page)).chests,['hero']);
  await page.locator('.midnight-paths article').last().locator('.action.secondary').waitFor();
  if(lang==='en')assert.ok(!/[А-Яа-яЁё]/.test(await page.locator('.midnight-panel').innerText()),'untranslated text');
  assert.deepEqual(errors,[]);console.log(`${lang} ${width}: the Troll → reload → victory → the old fight is back`);
 }finally{await context.close()}
}
/** The seventh day: a player who comes only today still gets the finale, the title, the hat, the greeting and the archive. */
async function finale(browser,width,height,lang){
 const {context,page,errors}=await open(browser,{width,height,lang,url:day(7)}),shot=name=>process.env.SHOTS?page.screenshot({path:`${output}/${lang}-${width}-${name}.png`}):undefined;
 try{
  await hero(page,{bosses:20,mission:20,level:14,gold:5000});await page.locator('.midnight-entry').tap();
  const fires=page.locator('.midnight-fires button');assert.equal(await fires.count(),7);assert.equal(await page.locator('.midnight-fires [data-closed]').count(),0);
  assert.ok((await fires.evaluateAll(all=>all.map(e=>{const r=e.getBoundingClientRect();return Math.min(r.width,r.height)}))).every(size=>size>=36),'the fires are easy to tap');
  await shot('road');await fires.nth(6).tap();await page.locator('.midnight-road .action').tap();
  await page.waitForFunction(()=>window.__lootborn.battle.mode==='yule',null,{timeout:5000});
  await page.evaluate(()=>{const b=window.__lootborn.battle;for(let i=0;i<900&&b.phase==='walk';i++)b.update(.05);b.units[0].hp=1});
  await page.waitForFunction(()=>window.__lootborn.battle.phase==='victory',null,{timeout:15000});await page.waitForTimeout(700);await shot('new-year');
  await page.locator('.midnight-epilogue').waitFor({timeout:8000});assert.equal((await state(page)).wear,'legend');await page.waitForTimeout(300);await shot('epilogue');
  await page.evaluate(()=>{window.open=url=>{window.shared=url}});await page.locator('.midnight-epilogue .action').tap();
  const link=new URL(await page.evaluate(()=>window.shared));assert.equal(link.origin+link.pathname,'https://t.me/share/url');assert.equal(link.searchParams.get('url'),'https://t.me/VikingRomeGame');
  // Three fires: the goose wears the hat, and it can be taken off.
  await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{Object.assign(p.saga.box.midnight_2027.steps,{1:1,2:2})}));
  const hat=page.locator('.midnight-hat .action');await hat.waitFor();assert.equal(await hat.getAttribute('aria-pressed'),'true');await hat.tap();assert.equal((await state(page)).bare,true);await hat.tap();assert.equal((await state(page)).bare,undefined);await shot('hat');
  assert.ok(await page.evaluate(()=>{const b=document.querySelector('.modal-body');return b.scrollWidth<=b.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth}),'no sideways scroll');
  if(lang==='en')assert.ok(!/[А-Яа-яЁё]/.test(await page.locator('.midnight-panel').innerText()),'untranslated text');
  await page.goto(day(8));await page.waitForFunction(()=>window.__lootborn?.battle);await page.waitForTimeout(500);await shot('goose');
  await page.evaluate(()=>window.__lootborn.useGame.getState().open('collection'));await page.locator('.midnight-archive-link').tap();await page.locator('.midnight-archive').waitFor();
  assert.equal(await page.locator('.midnight-road,.midnight-paths').count(),0,'nothing to do after the season');await shot('archive');
  assert.deepEqual(errors,[]);console.log(`${lang} ${width}: day 7 → finale → greeting → hat → archive`);
 }finally{await context.close()}
}
async function quiet(browser,name,url,extra){
 const {context,page,errors}=await open(browser,{url,...extra});
 try{
  await hero(page,{bosses:20,mission:20,level:14});await page.waitForTimeout(200);
  if(extra?.reduced){const run=await page.locator('.midnight-entry img').evaluate(e=>getComputedStyle(e).animationName);assert.equal(run,'none');assert.equal(await page.locator('.midnight-entry').count(),1)}
  else{assert.equal(await page.locator('.midnight-entry').count(),0,name);assert.equal(await state(page),undefined,name)}
  assert.deepEqual(errors,[]);console.log(name+': ok');
 }finally{await context.close()}
}
// No test hero here: the published game decides by the date our server answers with, whatever the phone clock says.
async function player(browser,name,date,shown){
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.route(url=>url.searchParams.has('clock'),route=>route.fulfill({status:200,headers:{date:new Date(date).toUTCString()},body:''}));
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.clock.install();
 try{
  await page.goto(base+'?testProfile=midnight-player');await page.waitForFunction(()=>window.__lootborn?.battle);
  await hero(page,{bosses:20,mission:20,level:14});
  // The card looks at the clock twice a minute.
  await page.waitForTimeout(700);await page.clock.fastForward(31_000);await page.waitForTimeout(700);
  assert.equal(await page.locator('.midnight-entry').count(),shown?1:0,name);
  assert.deepEqual(errors,[]);console.log(name+': ok');
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  // ONLY=finale runs one part while working on it; CI runs all of them.
  const part=async(name,runs)=>{if(!process.env.ONLY||process.env.ONLY===name)await Promise.all(runs())};
  await part('card',()=>[journey(browser,320,568,'ru'),journey(browser,390,844,'en')]);
  await part('card',()=>[journey(browser,360,780,'en'),journey(browser,430,932,'ru')]);
  await part('troll',()=>[troll(browser,320,568,'ru'),troll(browser,390,844,'en')]);
  await part('finale',()=>[finale(browser,320,568,'en'),finale(browser,390,844,'ru')]);
  await part('quiet',()=>[player(browser,'an ordinary player a minute before midnight','2026-12-31T21:59:00Z',false),player(browser,'an ordinary player after midnight in Kyiv','2026-12-31T22:00:30Z',true),player(browser,'an ordinary player after the season','2027-01-07T22:00:30Z',false),quiet(browser,'the day before',day(0)),quiet(browser,'reduced motion',day(1),{reduced:true})]);
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
