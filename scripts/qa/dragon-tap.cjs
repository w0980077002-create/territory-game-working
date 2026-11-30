// Reward dragon taps at 320-430 px against a local dev server (npx vite --port 5173): both passes without ads show
// the "not available yet" note and grant nothing; with ads ready (test hook) the offer opens. Usage: node scripts/qa/dragon-tap.cjs <out-dir>
const {chromium}=require('playwright');const assert=require('node:assert/strict');
const out=process.argv[2];
async function start(b,W,H){
 const c=await b.newContext({viewport:{width:W,height:H},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 const seed=require(process.cwd()+'/scripts/qa/ui-fixture.cjs')(34);seed.reducedMotion=false;
 const key='tp'+W+Date.now().toString(36);
 await c.addInitScript(({seed,key})=>{if(!localStorage.getItem('lootborn-codex-v1:test:'+key))localStorage.setItem('lootborn-codex-v1:test:'+key,JSON.stringify(seed))},{seed,key});
 const page=await c.newPage();const errs=[],adRequests=[];
 page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/ERR_TUNNEL|Failed to load resource/.test(m.text()))errs.push(m.text())});
 page.on('request',r=>{if(/monetag|rewarded_ad|libtl|sdk/i.test(r.url()))adRequests.push(r.url())});
 await page.goto('http://localhost:5173/?hero='+key);await page.waitForFunction(()=>window.__lootborn);await page.waitForTimeout(800);
 await page.locator('button.central').tap();
 await page.waitForFunction(()=>window.__lootborn.useGame.getState().battle.phase==='fight',null,{timeout:60000});
 await page.waitForTimeout(1500);await page.locator('button.central').tap();await page.waitForTimeout(500); // pause: no road popups over the dragon
 return {c,page,errs,adRequests};
}
const fire=(page,t)=>page.evaluate(t=>window.dispatchEvent(new CustomEvent('vvr:dragon-test',{detail:{tappable:t}})),t);
const gold=page=>page.evaluate(()=>window.__lootborn.useGame.getState().p.gold);
async function tapAt(page){const b=await page.locator('.ad-dragon').boundingBox();await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);}
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']});
 for(const [W,H] of [[320,568],[360,780],[390,844],[430,932]]){
  const {c,page,errs,adRequests}=await start(b,W,H);
  for(const [pass,at] of [['first',3300],['second',10400]]){
   const g0=await gold(page);
   await fire(page,false);await page.waitForTimeout(at);
   assert.equal(await page.locator('.ad-dragon').count(),1);
   await tapAt(page);
   const dlg=page.getByRole('dialog',{name:'Дракон с подарком'});
   await dlg.getByText('Дракон пока бережёт подарок для героев').waitFor({timeout:4000});
   assert.equal(await dlg.getByRole('button',{name:'Смотреть рекламу'}).count(),0,'no ad offer when ads are unavailable');
   assert.equal(await page.locator('.ad-dragon').count(),0,'dragon leaves after the tap');
   if(W===390)await page.screenshot({path:`${out}/closed-${pass}-${W}.png`});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await dlg.getByRole('button',{name:'Понятно'}).tap();await dlg.waitFor({state:'detached'});
   assert.equal(await gold(page),g0,'no reward granted');
   console.log(W,pass,'pass: tap → unavailable note, no reward');
  }
  // Ads ready (test hook): the existing offer opens, nothing is granted before a confirmed view.
  await fire(page,true);await page.waitForTimeout(9500);await tapAt(page);
  const dlg=page.getByRole('dialog',{name:'Дракон с подарком'});
  await dlg.getByRole('button',{name:'Смотреть рекламу'}).waitFor({timeout:4000});
  if(W===390)await page.screenshot({path:`${out}/ready-${W}.png`});
  await dlg.getByRole('button',{name:'Нет, спасибо'}).tap();await dlg.waitFor({state:'detached'});
  console.log(W,'ads ready → offer; ad requests:',adRequests.length,'errors:',JSON.stringify(errs));
  assert.equal(adRequests.length,0);assert.deepEqual(errs,[]);
  await c.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
