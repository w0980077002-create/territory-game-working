// The reward dragon's schedule in the real game with a controlled clock: 20 minutes of running battle bring exactly
// two flights, an open window and the background pause the count, there is never more than one dragon on screen,
// and a reload continues the schedule. Run after `npm run build` and `vite preview --port 18791`.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/';

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const seed=require('./ui-fixture.cjs')(34);seed.reducedMotion=true;
  await context.addInitScript(seed=>{
   if(!localStorage.getItem('lootborn-codex-v1:test:dragonclock'))localStorage.setItem('lootborn-codex-v1:test:dragonclock',JSON.stringify(seed));
   window.__flights=0;window.__maxDragons=0;
   new MutationObserver(()=>{const n=document.querySelectorAll('.ad-dragon-lane').length;window.__maxDragons=Math.max(window.__maxDragons,n)})
    .observe(document,{childList:true,subtree:true});
   addEventListener('DOMContentLoaded',()=>new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.classList?.contains('ad-dragon-lane'))window.__flights++})
    .observe(document.body,{childList:true,subtree:true}));
  },seed);
  await context.route('https://telegram.org/**',route=>route.abort());
  const page=await context.newPage();
  await page.clock.install();
  await page.goto(site+'?hero=dragonclock');
  await page.waitForFunction(()=>window.__lootborn);
  const g=()=>window.__lootborn.useGame.getState();
  // The schedule reads only "battle running"; the flag is set directly so minutes pass without simulating every frame.
  const keepRunning=()=>page.evaluate(()=>{const u=window.__lootborn.useGame,s=u.getState();if(!s.battle.running)u.setState({battle:{...s.battle,running:true}})});
  const minutes=async m=>{for(let i=0;i<m*2;i++){await keepRunning();await page.clock.runFor(30_000)}};
  await keepRunning();
  await minutes(20);
  assert.equal(await page.evaluate(()=>window.__flights),2,'two dragons in twenty minutes of play');
  assert.equal(await page.evaluate(()=>window.__maxDragons),1,'never two dragons at once');
  // A window open for 15 minutes pauses the count.
  await page.evaluate(()=>window.__lootborn.useGame.getState().open('forge'));
  for(let i=0;i<30;i++)await page.clock.runFor(30_000);
  await page.evaluate(()=>window.__lootborn.useGame.getState().open(null));
  assert.equal(await page.evaluate(()=>window.__flights),2,'no flight while a window is open');
  // Four more minutes, then a reload: the count continues, the third dragon comes six minutes later, not ten.
  await minutes(4);
  const saved=Number(await page.evaluate(()=>Object.entries(localStorage).find(([k])=>k.startsWith('vvr-dragon-active:'))?.[1]));
  assert.ok(saved>=230&&saved<=240,'saved '+saved);
  await page.reload();
  await page.waitForFunction(()=>window.__lootborn);
  await keepRunning();
  await minutes(5);
  assert.equal(await page.evaluate(()=>window.__flights),0,'not yet: five of the six remaining minutes');
  await minutes(1.5);
  assert.equal(await page.evaluate(()=>window.__flights),1,'the schedule continued across the reload');
  console.log('dragon schedule: 2 flights in 20 min, paused by windows, one at a time, continued after a reload');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
