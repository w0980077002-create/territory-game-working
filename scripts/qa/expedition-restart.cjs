// Localhost only. Exercise competing tabs, actual defeat and reload without modifying any battle result.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fixture=require('./ui-fixture.cjs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/';
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/);
const key='lootborn-codex-v1:test:expedition',route=key+':expedition-preview-v1';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const ctx=await browser.newContext({viewport:{width:360,height:760},hasTouch:true,timezoneId:'Pacific/Auckland'});
  await ctx.route('https://**',r=>r.abort());
  const player=fixture(1,true);
  Object.assign(player,{stage:60,wave:5,bosses:59,mission:59});
  await ctx.addInitScript(({p,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(p));localStorage.setItem('vvr-lang','ru')},{p:player,key});
  const open=async page=>{
   await page.goto(base+'?testProfile=expedition');
   await page.waitForFunction(()=>!!window.__lootborn?.battle);
   await page.locator('.side').nth(1).tap();await page.locator('[data-expedition-preview]').tap();
  };
  const a=await ctx.newPage(),b=await ctx.newPage();
  await open(a);await open(b);
  await b.locator('[data-expedition-route="bridge"]').tap();
  await a.locator('[data-expedition-phase=outbound]').waitFor();
  const read=p=>p.evaluate(k=>localStorage.getItem(k),route);
  const saved=await read(b);
  assert.equal(JSON.parse(saved).route,'bridge');
  assert.equal(await read(a),saved);
  await b.close();
  await open(a);
  await a.locator('[data-expedition-battle]').tap();await a.locator('.route-campaign').tap();
  await a.locator('.central').tap();
  await a.waitForFunction(()=>window.__lootborn.battle.phase==='defeat',null,{timeout:90000});
  assert.equal(await read(a),saved);
  await a.locator('.central').tap();
  await a.waitForFunction(()=>window.__lootborn.battle.running);
  await open(a);
  assert.equal(await read(a),saved);
  assert.equal(await a.locator('progress.game-progress').last().getAttribute('value'),'0');
  assert.equal(await a.evaluate(()=>window.__lootborn.battle.running),false);
  console.log('PASS two tabs, real defeat, retry, restart, no background victory');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
