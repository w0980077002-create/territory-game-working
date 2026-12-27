const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.OUT||'.tmp/screens';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 for(const lang of ['en','ru']){
 const page=await browser.newPage({hasTouch:true,viewport:{width:320,height:760}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(12000);
 await page.route('https://**',r=>r.abort());
 await page.addInitScript(l=>localStorage.setItem('vvr-lang',l),lang);
 const tap=s=>page.locator(s).first().tap();
 const close=async()=>{await tap('.modal-header .close');await page.locator('.modal-header').waitFor({state:'hidden'})};
 const read=()=>page.evaluate(()=>{const {equipment,skills,runes,talents,gold,inventory,gems,level,stage,companions}=window.__lootborn.useGame.getState().p;return {equipment,skills,runes,talents,gold,inventory,gems,level,stage,companions}});
 try{
 await page.goto((process.env.BASE_URL||'http://localhost:5173/')+'?hero=path-test',{waitUntil:'domcontentloaded',timeout:60000});
 const ready=()=>page.waitForFunction(()=>!!window.__lootborn?.battle,null,{timeout:60000});await ready();
 for(const old of [false,true]){
 if(old){
  await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{Object.assign(p,{level:88,stage:61,bosses:60,mission:3,gold:50000,sound:false});p.saga??={v:1,n:{},flags:[],seen:[],box:{},trophies:[]};p.saga.box.honor={rank:7}}));
  await page.reload({waitUntil:'domcontentloaded'});await ready();assert.equal((await read()).level,88);
 }
 for(const width of [320,360,390,430]){
  await page.setViewportSize({width,height:760});
  const before=await read();
  const shot=async(selector,name)=>{
   const loc=page.locator(selector).first();await loc.waitFor();
   await loc.scrollIntoViewIfNeeded();await page.waitForTimeout(200);
   assert(await loc.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=innerWidth+1));
   if(lang==='en')assert.doesNotMatch(await loc.innerText(),/[а-яё]/i);
   await page.screenshot({path:out+'/'+name+'-'+lang+'-'+width+'-'+(old?'old':'new')+'.png'});
  };
  await tap('nav.bottom button:first-child');await shot('.harbor-links','map');
  const signs=page.locator('.harbor-building');
  assert.equal(await signs.count(),11);
  assert(await signs.evaluateAll(els=>els.every((e,i)=>{
   const a=e.getBoundingClientRect();return a.width>=76&&a.height>=44&&els.slice(i+1).every(f=>{
    const b=f.getBoundingClientRect();return a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top;
   });
  })));
  await tap('.harbor-routes');await shot('.port-routes','guide');await tap('.context-close');
  for(const route of ['skills','inventory','forge','relic','realm','companions','shipyard']){
   await tap('[data-place="'+route+'"]');await page.locator('[data-panel="'+route+'"]').waitFor();
   await page.waitForTimeout(350);await tap('.harbor-back');await page.locator('[data-panel=port]').waitFor();await page.waitForTimeout(250);
  }
  await close();
  assert.deepEqual(await read(),before);
  console.log('PASS',lang,width,old);
 }
 }
 assert.deepEqual(errors,[]);
 }catch(e){await page.screenshot({path:out+'/failed.png'});throw e}
 await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
