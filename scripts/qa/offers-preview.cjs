const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const url='http://127.0.0.1/preview.html';
const out=process.env.OUT||'.tmp/offers';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({hasTouch:true});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url()!==url)requests.push(r.url())});
  await page.route(/^https?:/,r=>r.request().url()===url?r.fulfill({path:'docs/qa/phase2/offers/preview.html',contentType:'text/html'}):r.abort());
  for(const width of [320,360,390,430]){
   await page.setViewportSize({width,height:760});
   await page.goto(url);
   for(const lang of ['ru','en']){
    if(lang==='en')await page.locator('#language').tap();
    for(const [i,stars] of [50,150,250].entries()){
     await page.locator('nav button').nth(i).tap();
     assert.equal(await page.locator('li').count(),3);
     assert.equal(await page.locator('nav [aria-pressed=true]').innerText(),stars+' ★');
     const body=await page.locator('main').innerText();
     if(lang==='en')assert.doesNotMatch(body,/[а-яё]/i);
     assert(body.includes([360.15,1115.45,2017][i].toLocaleString(lang)));
     await page.locator('summary').last().tap();
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('button,summary')].every(b=>b.offsetHeight>=44)));
     await page.evaluate(()=>scrollTo(0,0));
     await page.screenshot({fullPage:true,path:out+'/'+lang+'-'+width+'-'+stars+'.png'});
     await page.locator('summary').last().tap();
    }
   }
   await page.reload();assert.equal(await page.locator('nav [aria-pressed=true]').innerText(),'50 ★');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('24 layouts, 4 reloads, no network');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
