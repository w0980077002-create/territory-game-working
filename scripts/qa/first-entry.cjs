// #81 C2 acceptance: a signed Telegram player (the real sender) opens the game for the first time and the entry's send is
// lost (network error, then the Mini App is closed). On the next launch the queued entry goes out with the new launch's
// entry and the first campaign battle: each event once, each with its id, none claiming «first» (the server decides).
// Run after `npm run build` with the VITE_* URLs of window-ui.yml and `vite preview --port 18791`. OUT=file saves the batch.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {writeFileSync}=require('node:fs');

const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const endpoint=process.env.COMMUNITY_URL||'http://127.0.0.1:18792/functions/v1/vvr-community';
const initData='user='+encodeURIComponent(JSON.stringify({id:92077,first_name:'Астрид'}))+'&auth_date=1796000000&hash='+'b'.repeat(64);

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  let online=false;const received=[];
  await context.route('https://telegram.org/**',route=>route.abort());
  await context.addInitScript(({initData})=>{
   window.Telegram={WebApp:{initData,initDataUnsafe:{},ready(){},expand(){}}};
   localStorage.setItem('vvr-lang','ru');
  },{initData});
  await context.route(endpoint,async route=>{
   const request=route.request();
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
   if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
   const {action,body}=request.postDataJSON();
   if(action==='track'){
    if(!online){await route.abort('internetdisconnected');return;}
    received.push(...body.events);
   }
   await route.fulfill({json:action==='login'?{token:'first-entry-session'}:action==='mail_inbox'?[]:{},headers});
  });
  // First launch: a brand-new player; the entry's send fails and the app is closed without a hide event.
  const first=await context.newPage();
  await first.goto(site);
  await first.waitForTimeout(5000);
  const queued=await first.evaluate(()=>Object.entries(localStorage).find(([k])=>k.endsWith(':analytics-queue'))?.[1]);
  assert.ok(queued&&JSON.parse(queued).some(e=>e.kind==='enter'),'the first entry waits in storage: '+queued);
  await first.close({runBeforeUnload:false});
  assert.equal(received.length,0);
  // Second launch, network back: the stored entry, the new one and the first campaign battle reach the server.
  online=true;
  const second=await context.newPage();
  await second.goto(site);
  // Nothing is pressed except the double speed: the first march of a real newcomer starts by itself.
  await second.getByRole('button',{name:'Начать первый бой',exact:true}).waitFor();
  await second.getByRole('button',{name:'Скорость боя',exact:true}).first().tap();
  await second.locator('button.central[aria-pressed=true]').waitFor();
  assert.equal(await second.locator('.battle-status.first-start').count(),0,'first action disappears when battle starts');
  const deadline=Date.now()+120_000;
  while(Date.now()<deadline&&!received.some(e=>e.kind==='battle'))await second.waitForTimeout(2000);
  await second.waitForTimeout(500);
  const enters=received.filter(e=>e.kind==='enter'),battles=received.filter(e=>e.kind==='battle');
  assert.equal(enters.length,2,JSON.stringify(received));
  // The first launch's batch also holds its active time, recorded when the page went away.
  assert.notEqual(enters[0].session,enters[1].session,'two launches, two sessions');
  assert.ok(enters[0].ago>=enters[1].ago,'the lost entry keeps its own time');
  assert.ok(enters.every(e=>!('first' in e)),'no client-side first flag');
  assert.ok(battles.length>=1&&battles[0].session===enters[1].session,'the first battle belongs to the second launch: '+JSON.stringify(received.map(e=>[e.kind,e.session.slice(0,4)])));
  assert.equal(new Set(received.map(e=>e.id)).size,received.length,'every event has its own id');
  assert.ok(!JSON.stringify(received).includes('92077')&&!JSON.stringify(received).includes('Астрид'),'no Telegram id or name');
  assert.equal(JSON.parse(await second.evaluate(()=>Object.entries(localStorage).find(([k])=>k.endsWith(':analytics-queue'))?.[1]??'[]')).length,0,'nothing left queued');
  if(process.env.OUT)writeFileSync(process.env.OUT,JSON.stringify(received.slice(0,25)));
  console.log(`lost first entry delivered on relaunch: ${enters.length} entries in 2 sessions, ${battles.length} battle(s), ${received.length} events with unique ids`);
  await context.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
