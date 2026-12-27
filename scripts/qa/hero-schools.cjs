const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 try{
  for(const lang of ['en','ru']){
   const page=await browser.newPage();
   page.setDefaultTimeout(30000);
   await page.route('https://**',route=>route.abort());
   await page.addInitScript(l=>localStorage.setItem('vvr-lang',l),lang);
   await page.goto((process.env.BASE_URL||'http://localhost:5173')+'/?hero=f03test');
   await page.waitForFunction(()=>!!window.__lootborn?.battle);
   // Let the normal maintenance tick initialize daily quests before comparing save data.
   await page.waitForFunction(()=>!!window.__lootborn.useGame.getState().p.saga?.box?.quests);
   const read=()=>page.evaluate(()=>{const {heroClass,equipment,talents,skills,runes,gold,saga}=window.__lootborn.useGame.getState().p;return {heroClass,equipment,talents,skills,runes,gold,box:saga?.box}});
   for(const width of [320,360,390,430]){
    await page.setViewportSize({width,height:740});
    for(const role of ['berserker','ranger','runologist']){
     await page.evaluate(role=>{
      const g=window.__lootborn.useGame.getState();
      g.mutate(p=>{p.heroClass=role;p.reducedMotion=true});
      g.open('skills');
     },role);
     await page.locator('.hero-school summary').click();
     await page.locator(".school-body").waitFor();
     const before=await read();
     assert.equal(before.heroClass,role);
     const choices=page.locator('.school-choice button');
     assert.equal(await choices.count(),2);
     for(const i of [1,0]){
      await choices.nth(i).click();
      assert.equal(await choices.nth(i).getAttribute('aria-pressed'),'true');
      const body=page.locator('.hero-school');
      const content=await body.innerText();
      if(process.env.DEBUG_SCHOOL&&width===320)console.log(content);
      assert.match(content,/\+0% → \+4%/);
      if(lang==='en')assert.doesNotMatch(content,/[а-яё]/i);
      if(lang==='ru')assert.doesNotMatch(content,/Solo/);
      const comparison=await page.locator('.school-comparison').innerText();
      assert.equal(/→/.test(comparison.split('\n').slice(1).join(' ')),i===1);
      assert.equal(await page.locator('.school-body p').first().evaluate(el=>getComputedStyle(el).marginTop),'0px');
      assert.equal(await body.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth),true);
      assert.deepEqual(await read(),before);
     }
     if(process.env.DEBUG_SCHOOL)await page.screenshot({path:'/tmp/school-'+lang+'.png'});
     await page.locator('.school-rune').first().click();
     await page.locator('dialog[open]').waitFor();
     await page.keyboard.press('Escape');
     await page.locator('dialog[open]').waitFor({state:'detached'});
     await page.locator('.school-body .action').click();
     await page.locator('[data-panel="hero"] .spec-toggle').click();
     await page.locator('.spec-options').waitFor();
     assert.deepEqual(await read(),before);
    }
    console.log(lang,width,'all roles OK');
   }
   await page.close();
  }
 }finally{await browser.close()}
})();
