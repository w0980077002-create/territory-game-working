const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.OUT||'.tmp/screens';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 for(const lang of ['ru','en']){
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
 if(!old){assert.equal(await page.locator('button.side[aria-label="Коллекция"],button.side[aria-label="Collection"]').count(),0);await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{p.stage=3;p.bosses=2}))}
 if(old){
  await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{Object.assign(p,{level:88,stage:61,bosses:60,mission:3,gold:50000,sound:false});p.saga??={v:1,n:{},flags:[],seen:[],box:{},trophies:[]};p.saga.box.honor={rank:7}}));
  await page.reload({waitUntil:'domcontentloaded'});await ready();assert.equal((await read()).level,88);
 }
 if(process.env.CARD) await page.evaluate(()=>window.__lootborn.useGame.getState().mutate(p=>{Object.assign(p.equipment.weapon,{uniqueId:"ice_silk",name:"Клинок ледяного шёлка",origin:"Трофей Матриарха"});p.claimed.push("first-boss-relic")}));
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
  if(process.env.CARD){
  await tap('.gear-weapon');
  await tap('.item-card .trophy-guide summary');
  await shot('.item-card .trophy-guide','card');
  await tap('.item-card .trophy-guide button');await page.locator('[data-panel="adventure"]').waitFor();await close();
  }else{
  const collection='button.side[aria-label="'+(lang==='ru'?'Коллекция':'Collection')+'"]';
  const tab=n=>tap('.collection-hub .compact-tabs button:nth-child('+n+')');
  await tap(collection);await tab(4);await tap('.wing-fitting summary');
  for(const n of [2,3,1]){
   await tap('.wing-fitting .fitting-row:first-of-type button:nth-child('+n+')');
   assert.equal(await page.locator('.fitting-pair img').first().evaluate(e=>e.naturalWidth>0),true);
  }
  if(old)await tap('.wing-fitting .fitting-row:last-of-type button:last-child');
  await shot('.wing-fitting','wings');
  await tab(5);await tap('.companion-tales summary');await shot('.companion-tales','tales');
  await tap('.companion-tales button');await page.locator('[data-panel="companions"]').waitFor();await close();
  for(const [i,target] of ['adventure','lair','realm'].entries()){
   await tap(collection);await tab(3);await tap('.trophy-guide summary');
   if(!i)await shot('.trophy-guide','trophies');
   await page.locator('.trophy-guide button').nth(i).tap();
   await page.locator('[data-panel="'+target+'"]').waitFor();if(target==="realm"){await tap(".modal-header button");await page.locator(".collection-hub").waitFor()}await close();
  }
  }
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
