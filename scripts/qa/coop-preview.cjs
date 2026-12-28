const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const fixture=JSON.parse(fs.readFileSync(process.argv[2]));
assert.equal(fixture.boss.me.hits,1);
assert.equal(fixture.quest.damage,100);
assert.equal(fixture.boss.maxHp-fixture.boss.hp,200);
const out=process.env.OUT||'.tmp/coop';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const lang of ['ru','en'])for(const width of [320,360,390,430,1280]){
   const page=await browser.newPage({viewport:{width,height:width===320?568:800},hasTouch:true});
   const requests=[];
   await page.route(/^https?:/,r=>{requests.push(1);return r.abort()});
   await page.route('http://127.0.0.1/preview**',r=>r.fulfill({path:'docs/qa/phase3/coop/index.html',contentType:'text/html'}));await page.goto('http://127.0.0.1/preview?'+lang);
   const choose=v=>page.selectOption('select',v),tap=()=>page.locator('section button').tap();
   for(const state of ['offline','denied','empty','old','timeout','sample']){
    await choose(state);assert.equal(await page.isVisible('#stats'),false);await tap();
    assert.equal(await page.inputValue('select'),'pending');
   }
   await choose('solo');await tap();await tap();assert.equal(await page.inputValue('select'),'solo');
   await page.evaluate(v=>window.pgFixture=v,fixture);
   await choose('sample');await tap();await tap();await choose('sample');
   assert.equal(await page.innerText('b'),'100 / 200');
   assert.ok(await page.isVisible('#stats'));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:out+'/'+lang+'-'+width+'.png',fullPage:true});
   await page.evaluate(()=>{window.pgFixture.quest.id='different';render('sample')});
   assert.equal(await page.isVisible('#stats'),false);
   await page.reload();assert.equal(await page.isVisible('#stats'),false);
   assert.equal(await page.evaluate(()=>localStorage.length),0);
   assert.deepEqual(requests,[]);await page.close();console.log(lang,width,'PASS');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
