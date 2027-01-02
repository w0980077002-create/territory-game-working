// Living harbor (#81, L01): the mine shows the real clock, one tap collects once, reload and background add nothing,
// the way back continues the march. Usage: BASE_URL=http://localhost:5173/ node scripts/qa/harbor-life-ui.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.OUT||'.tmp/harbor-life',base=(process.env.BASE_URL||'http://localhost:5173/')+'?hero=harbor-life';
fs.mkdirSync(out,{recursive:true});
const HOUR=3_600_000;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const open=async(lang,width,height,options={})=>{
  const context=await browser.newContext({hasTouch:true,viewport:{width,height},...options}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  await page.route('https://**',r=>r.abort());await page.addInitScript(l=>localStorage.setItem('vvr-lang',l),lang);
  const ready=()=>page.waitForFunction(()=>!!window.__lootborn?.battle,null,{timeout:60000});
  await page.goto(base,{waitUntil:'domcontentloaded'});await ready();
  const edit=patch=>page.evaluate(v=>window.__lootborn.useGame.getState().mutate(p=>{Object.assign(p,v)}),patch);
  const read=()=>page.evaluate(()=>{const {gold,chaosite,mineAt,stage}=window.__lootborn.useGame.getState().p;return {gold,chaosite,mineAt,stage,running:window.__lootborn.useGame.getState().battle.running}});
  const harbor=async()=>{await page.locator('nav.bottom button').first().tap();await page.locator('.harbor-mine').waitFor()};
  return {page,context,errors,ready,edit,read,harbor,phase:()=>page.locator('.harbor-mine').getAttribute('data-phase')};
 };
 try{
  const overlap=()=>{
   const boxes=[...document.querySelectorAll('.harbor-building,.harbor-mine-pick,.harbor-march')].map(e=>[e.dataset.place||e.className,e.getBoundingClientRect()]),bad=[];
   boxes.forEach(([n,a],i)=>{if(a.width<44||a.height<44||a.left<0||a.right>innerWidth)bad.push(n+' size');
    for(const [m,b] of boxes.slice(i+1))if(!(a.right<=b.left+.6||b.right<=a.left+.6||a.bottom<=b.top+.6||b.bottom<=a.top+.6))bad.push(n+' × '+m)});
   return bad;
  };
  const sizes=async lang=>{
   const s=await open(lang,390,844),{page}=s;
   await s.edit({gold:5000,stage:12,mineAt:Date.now()-5*HOUR});await s.harbor();
   for(const [w,h] of [[320,760],[320,568],[360,760],[390,844],[430,932]]){
    await page.setViewportSize({width:w,height:h});await page.waitForTimeout(350);
    // The window rises with a short scale: measure it at rest.
    await page.evaluate(()=>new Promise(done=>{let last=0,still=0;const scene=document.querySelector('.harbor-scene');const f=()=>{const w=scene.getBoundingClientRect().width;still=w===last?still+1:0;last=w;still>10?done():requestAnimationFrame(f)};f()}));
    assert.deepEqual(await page.evaluate(overlap),[],lang+' '+w+'x'+h);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // Phones bring their own fonts: a wider letter must not push the signs into each other either.
    const wide=await page.addStyleTag({content:'.harbor-scene button>span{font-family:"DejaVu Sans",Verdana,sans-serif!important}'});
    assert.deepEqual(await page.evaluate(overlap),[],lang+' wide letters '+w+'x'+h);await wide.evaluate(e=>e.remove());
    await page.screenshot({path:`${out}/harbor-${lang}-${w}x${h}.png`});
    await page.locator('.harbor-mine-pick').tap();await page.waitForTimeout(800);
    const state=page.locator('.harbor-near-state');assert.ok(await state.evaluate(e=>{const a=e.getBoundingClientRect(),b=e.closest('.harbor-scene').getBoundingClientRect();return a.left>=b.left&&a.right<=b.right&&a.bottom<=b.bottom}));
    if(lang==='en')assert.doesNotMatch(await page.locator('.harbor-scene').innerText(),/[а-яё]/i);
    await page.screenshot({path:`${out}/mine-${lang}-${w}x${h}.png`});await page.locator('.harbor-near-back').tap();await page.waitForTimeout(700);
   }
   assert.deepEqual(s.errors,[]);await s.context.close();console.log(lang+': five sizes, signs apart, close view readable PASS');
  };
  const collectOnce=async()=>{
   const s=await open('ru',390,844),{page}=s,collect=page.locator('.mine-collection .action');
   // Not ready: the mine works, the button is closed, nothing is drawn as received.
   await s.edit({gold:100,chaosite:0,stage:1,mineAt:Date.now()-60_000});await s.harbor();
   assert.equal(await s.phase(),'work');assert.equal(await page.locator('.mine-driller').count(),0);assert.equal(await collect.isDisabled(),true);
   await page.locator('.harbor-mine-pick').tap();await page.waitForTimeout(700);assert.equal((await s.read()).gold,100,'Looking at the mine paid');assert.equal(await page.locator('.mine-haul').count(),0);
   await page.locator('.harbor-near-back').tap();await page.waitForTimeout(700);
   // Ready: the open chest, the collect button takes the focus.
   await s.edit({stage:5,mineAt:Date.now()-6*HOUR});await page.waitForFunction(()=>document.querySelector('.harbor-mine').dataset.phase==='ready');
   assert.equal(await page.locator('.mine-driller').count(),1,'The beaten Senior Driller is not at work');
   await page.locator('.harbor-mine-pick').tap();await page.waitForFunction(()=>document.activeElement?.closest('.mine-collection'));
   const before=await s.read(),box=await collect.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
   await page.touchscreen.tap(x,y);await page.touchscreen.tap(x,y);await page.locator('.mine-haul b').waitFor();
   const after=await s.read(),gain=after.gold-before.gold;assert.ok(gain>=1800&&gain<=1801,'One collection of six hours, got '+gain);assert.equal(after.chaosite-before.chaosite,5);
   assert.ok((await page.locator('.mine-haul b').innerText()).includes('+'+gain),'The shown haul differs from the wallet');
   await page.screenshot({path:out+'/haul.png'});assert.equal(await s.phase(),'work');await page.locator('.mine-haul').waitFor({state:'detached'});
   // Reload, background and a second look add nothing.
   await page.locator('.harbor-near-back').tap();await page.waitForTimeout(600);
   await page.reload({waitUntil:'domcontentloaded'});await s.ready();await s.harbor();
   const back=await s.read();assert.equal(back.mineAt,after.mineAt);assert.ok(back.gold-after.gold<1000&&back.chaosite===after.chaosite);assert.equal(await page.locator('.mine-haul').count(),0);
   await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});document.dispatchEvent(new Event('visibilitychange'))});
   assert.equal((await s.read()).mineAt,after.mineAt);
   // Twelve hours and more: the store is full and the crew rests, as the real accrual does.
   await s.edit({mineAt:Date.now()-50*HOUR});await page.waitForFunction(()=>document.querySelector('.harbor-mine').dataset.phase==='full');
   assert.equal(await page.locator('.mine-miner').evaluate(e=>getComputedStyle(e).animationName),'none');
   // The way back continues the march at once.
   await page.locator('.harbor-march').tap();await page.locator('.harbor-scene').waitFor({state:'detached'});
   await page.waitForFunction(()=>window.__lootborn.useGame.getState().battle.running,null,{timeout:4000});
   assert.equal(await page.locator('.mine-bell').count(),1,'No mark on the map button');
   assert.deepEqual(s.errors,[]);await s.context.close();console.log('work → ready → one collection → reload, background → full → march PASS');
  };
  const still=async()=>{
   const s=await open('ru',360,760,{reducedMotion:'reduce'}),{page}=s;await s.edit({mineAt:Date.now()-HOUR});await s.harbor();
   const moving=await page.evaluate(()=>document.querySelector('.harbor-scene').getAnimations({subtree:true}).filter(a=>a.playState==='running').map(a=>a.animationName||'transition'));
   assert.deepEqual(moving,[],'Motion with reduced motion');
   await page.locator('.harbor-mine-pick').tap();await page.locator('.mine-collection .action').tap();await page.locator('.mine-haul b').waitFor();
   await page.screenshot({path:out+'/reduced.png'});assert.deepEqual(s.errors,[]);await s.context.close();console.log('reduced motion: still picture, collection works PASS');
  };
  const done=await Promise.allSettled([sizes('ru').then(()=>sizes('en')),collectOnce(),still()]);
  const failed=done.filter(r=>r.status==='rejected');for(const r of failed)console.error(r.reason);assert.equal(failed.length,0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
