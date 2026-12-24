// One frame that cannot be painted must not freeze the battle. The canvas is broken once from outside, so the same
// check runs against any build, minified ones too: BASE_URL=… node scripts/qa/frame-loop-ui.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.BASE_URL||'http://127.0.0.1:18791/';
async function scenario(browser,width,height,lang){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),errors=[];
 await context.route(url=>url.origin!==new URL(base).origin,route=>route.abort());
 await context.addInitScript(lang=>{
  localStorage.setItem('vvr-lang',lang);
  const p=CanvasRenderingContext2D.prototype,clear=p.clearRect;window.frames_=0;window.breakNext=false;
  p.clearRect=function(...a){if(a[2]===864){window.frames_++;if(window.breakNext){window.breakNext=false;this.save();this.createRadialGradient(0,0,0,0,0,-1)}}return clear.apply(this,a)};
 },lang);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(base);const start=page.locator('button.battle-status');await start.waitFor();await start.tap();
  const moving=async()=>{const from=await page.evaluate(()=>window.frames_);await page.waitForTimeout(1200);return await page.evaluate(()=>window.frames_)-from};
  const before=await moving();assert.ok(before>5,`the battle is running: ${before}`);assert.deepEqual(errors,[]);
  await page.evaluate(()=>{window.breakNext=true});await page.waitForFunction(()=>!window.breakNext);
  const after=await moving();
  assert.ok(after>5,`the battle froze after one broken frame: ${after} frames`);
  assert.equal(errors.length,1,'reported once');assert.match(errors[0],/r1/);
  console.log(`${lang} ${width}: one broken frame, then ${after} more in 1.2 s`);
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{await Promise.all([[320,568,'ru'],[430,932,'en']].map(a=>scenario(browser,...a)))}finally{await browser.close()}
})().catch(error=>{console.error(error.message);process.exitCode=1});
