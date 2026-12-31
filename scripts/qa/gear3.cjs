const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME});
 try{
 for(const lang of ['en','ru']){const width=320;
  const page=await browser.newPage({viewport:{width,height:760},hasTouch:true});
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=>console.error(e.message));
  await page.route('https://**',r=>r.abort());
  await page.addInitScript(l=>localStorage.setItem('vvr-lang',l),lang);
  await page.goto('http://localhost:5181/?testProfile=gear3',{waitUntil:'domcontentloaded'});
  const ready=()=>page.waitForFunction(()=>!!window.__lootborn?.battle);
  await ready();
  await page.evaluate(()=>{
   const g=window.__lootborn.useGame.getState();
   g.mutate(p=>{
    Object.assign(p,{stage:61,bosses:60,mission:3,level:50,sound:false});
    p.saga??={v:1,n:{},flags:[],seen:[],box:{},trophies:[]};
    Object.assign(p.saga.n,{'mat:ice':18,'lair:clear:moss_eater':12});
   });
  });
  const open=async()=>{
   await page.evaluate(()=>window.__lootborn.useGame.getState().open('inventory'));
   await page.locator('.hero-hunt').waitFor();
   if(!await page.locator('.hero-hunt').evaluate(el=>el.open))await page.locator('.hero-hunt summary').tap();
  };
  for(const [k,id] of ['sun','crag','jade'].entries()){
   await page.evaluate(k=>window.__lootborn.useGame.getState().setClass(['berserker','ranger','runologist'][k]),k);
   await open();
   await page.locator('.hunt-switch button').nth(k).tap();
   await page.locator('[data-part="'+id+'-boots"]').waitFor();
   const hunt=page.locator('.hero-hunt');
   for(const size of [320,360,390,430]){
    await page.setViewportSize({width:size,height:760});
    await page.waitForTimeout(100);
   assert(await hunt.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   if(lang==='en')assert.doesNotMatch(await hunt.innerText(),/[а-яё]/i);
   if(process.env.OUT)await hunt.screenshot({path:process.env.OUT+'/'+size+'-'+lang+'-'+id+'.png'});
   }
   await page.setViewportSize({width:320,height:760});
   for(const slot of ['boots','helmet','armor','shield','cloak','weapon']){
    const key=id+'-'+slot;
    await page.locator('[data-part="'+key+'"]').tap();
    await page.locator('.stat-delta').first().waitFor();
    assert(await page.locator('.item-decisions button').last().isDisabled());
    assert.match(await page.locator('.item-confirm').innerText(),lang==='ru'?/нельзя распылить/:/cannot be dismantled/);
    await page.getByRole('button',{name:lang==='ru'?'Надеть':'Equip',exact:true}).first().tap();
    await page.waitForFunction(({key,slot})=>window.__lootborn.useGame.getState().p.equipment[slot]?.id===key,{key,slot});
    await open();
   }
   assert.match(await hunt.innerText(),/6\/6/);
   await page.reload({waitUntil:'domcontentloaded'});await ready();await open();
   await page.locator('[data-part="'+id+'-boots"]').tap();
   await page.waitForFunction(()=>!window.__lootborn.useGame.getState().p.equipment.boots);
   await page.locator('[data-part="'+id+'-boots"]').tap();
   await page.getByRole('button',{name:lang==='ru'?'Надеть':'Equip',exact:true}).first().tap();
  }
  // Include a normal item so the batch selector itself is enabled.
  await page.evaluate(async()=>{
   const {makeItem,useGame}=await import('/src/core/store.ts');
   useGame.getState().mutate(p=>{p.inventory.push(makeItem('belt',1,1))});
   useGame.getState().open('inventory');
  });
  await page.locator('.bulk-mode').last().tap();
  const guarded=page.locator('.inventory-grid button:disabled:has([data-art])');
  await guarded.first().waitFor();
  assert.equal(await guarded.count(),12);
  assert.match(await guarded.first().innerText(),lang==='ru'?/Куётся один раз/i:/One-time forge/i);
  console.log('PASS',lang,'320 clicks, 320–430 layout');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
