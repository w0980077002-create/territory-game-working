// Fresh isolated profiles; no seeded progress. This smoke test checks the visible starting goal and navigation.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/';
const dims=[[320,568],[360,780],[390,844],[430,932]];
async function scenario(b,width,height,lang){
 const c=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),p=await c.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await c.route('https://**',r=>r.abort());
 await p.addInitScript(l=>localStorage.setItem('vvr-lang',l),lang);
 try{
  await p.goto(base+'?hero=next-step-'+lang+'-'+width);await p.waitForFunction(()=>!!window.__lootborn?.battle);
  const state=()=>p.evaluate(()=>{const {p,battle,panel}=window.__lootborn.useGame.getState();return {bosses:p.bosses,gold:p.gold,gems:p.gems,mission:p.mission,running:battle.running,panel}});
  const before=await state();assert.equal(before.bosses,0);assert.equal(before.running,false);
  await p.locator('.side').first().tap();const card=p.locator('[data-next-step="firstBoss"]');await card.waitFor();
  assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.ok(await card.evaluate(el=>el.getBoundingClientRect().height<=145),'fresh card stays compact at '+width+'×'+height);
  // A flex/grid child is blockified in computed styles even when inline-flex was authored.
  // Measure the visible geometry instead: icon and text must sit beside one another on the same row.
  assert.ok(await card.locator('.next-step-title').evaluate(el=>{
   const icon=el.querySelector('.icon').getBoundingClientRect(),label=el.querySelector('.next-step-label').getBoundingClientRect();
   return icon.width>0&&label.width>0&&icon.right<=label.left+1&&Math.abs((icon.top+icon.bottom-label.top-label.bottom)/2)<=4;
  }),'map icon and heading are visibly side by side');
  if(lang==='en')assert.doesNotMatch(await card.innerText(),/[а-яё]/i);
  await card.locator('button').tap();
  await p.waitForFunction(()=>!window.__lootborn.useGame.getState().panel);
  const after=await state();assert.equal(after.bosses,before.bosses);assert.equal(after.gold,before.gold);assert.equal(after.gems,before.gems);assert.equal(after.mission,before.mission);assert.equal(after.running,false);
  await p.reload();await p.waitForFunction(()=>!!window.__lootborn?.battle);
  await p.locator('.side').first().tap();await p.locator('[data-next-step="firstBoss"]').waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);console.log(lang,width,'natural fresh profile first-step card and repeat open PASS');
 }finally{await c.close()}
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});try{for(const lang of ['ru','en'])await Promise.all(dims.map(([w,h])=>scenario(b,w,h,lang)))}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
