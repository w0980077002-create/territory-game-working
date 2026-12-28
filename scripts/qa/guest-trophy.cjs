const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const out=process.env.OUT||'.tmp/boot';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const {preview}=await import('vite'),server=await preview({preview:{host:'127.0.0.1',port:18920,strictPort:true}});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 try{
  for(const lang of ['ru','en']){
   const ctx=await browser.newContext({viewport:{width:360,height:740},hasTouch:true,isMobile:true});
   const page=await ctx.newPage(),key='lootborn-codex-v1';
   await ctx.route('https://**',r=>r.abort());
   await page.addInitScript(l=>localStorage.setItem('vvr-lang',l),lang);
   const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   await page.goto('http://127.0.0.1:18920/');
   await page.getByRole('button',{name:lang==='ru'?'Скорость боя':'Battle speed',exact:true}).tap();
   await page.locator('button.central').tap();
   await page.locator('button.central[aria-pressed=true]').waitFor();
   await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.bosses===1,key,{timeout:240000});
   await page.locator('button.gear-weapon.has-better').waitFor();
   const won=await read();
   assert.equal(won.stage,2);assert.equal(won.claimed.filter(s=>s==='first-boss-relic').length,1);
   await page.locator('button.gear-weapon').tap();
   await page.screenshot({path:out+'/trophy-'+lang+'.png'});
   await page.getByRole('button',{name:lang==='ru'?'Надеть':'Equip',exact:true}).first().tap();
   await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).equipment.weapon.uniqueId==='ice_silk',key);
   await page.reload();await page.locator('button.central').waitFor();
   const p=await read();
   assert.equal(p.equipment.weapon.uniqueId,'ice_silk');assert.equal(p.claimed.filter(s=>s==='first-boss-relic').length,1);
   assert.equal(p.inventory.filter(i=>i.id===won.equipment.weapon.id).length,1);
   console.log(lang,p.stage,p.bosses,p.kills,'PASS');await ctx.close();
  }
 }finally{await browser.close();await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
