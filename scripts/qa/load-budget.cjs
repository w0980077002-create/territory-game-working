// Load budget (Мастер-ТЗ №14): one simulated player in the real Pages build, against local fixtures only.
// Counts every request by where it would land in production: an Edge Function (billed against the monthly invocation
// quota) or the database REST API (not billed per call). The clock is virtual, so 30 minutes take a few seconds.
// Scenario: launch, 25 minutes on the main screen (campaign fights run on their own), then 5 minutes on the world boss.
// Usage: BASE_URL=http://127.0.0.1:18791/ node scripts/qa/load-budget.cjs > result.json
const {chromium}=require('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const origin='http://127.0.0.1:18792';
const boss='http://127.0.0.1:18794/functions/v1/vvr-world-boss';
const initData='user='+encodeURIComponent(JSON.stringify({id:93001,first_name:'Нагрузка'}));
const saveKey='lootborn-codex-v1:telegram:93001';
const MAIN_MIN=Number(process.env.MAIN_MIN||25),BOSS_MIN=Number(process.env.BOSS_MIN||5);

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const counts={edge:{},rest:{},other:{}},events={battle:0,battles:0,fights:0,rows:0};
 const bump=(bucket,key)=>{counts[bucket][key]=(counts[bucket][key]??0)+1};
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization,apikey'};
 const now=()=>new Date(Date.now()).toISOString();
 const bossState=()=>({serverNow:now(),isAdmin:false,history:[],mail:[],event:{id:'11111111-1111-4111-8111-111111111111',title:'Эхо',boss:'minotaur_echo',
  startsAt:now(),endsAt:new Date(Date.now()+3600_000).toISOString(),maxHp:100000,hp:90000,status:'open',active:true,cooldownSeconds:60,dailyHits:20,
  damageMin:10,damageMax:20,finishedAt:null,participants:3,expiredMultiplier:1,rewards:{participation:{gold:1},lastHit:{gold:1},ranks:[]},lastHit:null,
  me:{damage:0,hits:0,rank:null,hitsToday:0,nextHitAt:null},top:[]}});
 const answer=(action,body)=>{
  if(action==='login')return {token:'load-session'};
  if(action==='track'){for(const e of body.events){events.rows++;if(e.kind==='battle'){events.battle++;events.fights++}if(e.kind==='battles'){events.battles++;events.fights+=e.count}}return {stored:body.events.length}}
  if(action==='rewarded_claims')return {status:'ok',receipts:[],left:{}};
  if(action==='assortment')return {adsOpen:false,editions:[],bundles:[]};
  if(action==='boss_state'||action==='boss_attack')return bossState();
  if(action==='mail_inbox')return {letters:[]};
  return {};
 };
 await context.route('https://telegram.org/**',r=>r.abort());
 await context.route(/libtl\.com/,r=>r.abort());
 await context.route(origin+'/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const body=req.postDataJSON?.()??{};
  if(url.pathname==='/rest/v1/rpc/vvr_direct'){bump('rest',body.p_action);return route.fulfill({headers,json:answer(body.p_action,body.p_body)})}
  const m=url.pathname.match(/^\/functions\/v1\/([^/]+)(\/.*)?$/);
  if(m){const key=m[1]+(m[2]??'')+(m[1]==='vvr-community'&&!m[2]?':'+body.action:body.action?':'+body.action:'');bump('edge',key);
   if(m[2]==='/backup')return route.fulfill({headers,json:null});
   return route.fulfill({headers,json:answer(body.action,body.body??body)})}
  bump('other',url.pathname);return route.fulfill({headers,json:{}});
 });
 await context.route(boss,async route=>{
  const req=route.request();
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  bump('edge','vvr-world-boss:'+req.postDataJSON().action);
  return route.fulfill({headers,json:bossState()});
 });
 const seed=require('./ui-fixture.cjs')(34,false);
 await context.addInitScript(({initData,saveKey,seed})=>{
  window.Telegram={WebApp:{initData,ready(){},expand(){},openTelegramLink(){}}};
  if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,JSON.stringify(seed));
 },{initData,saveKey,seed});
 const page=await context.newPage();
 await page.clock.install();
 await page.goto(site);
 await page.waitForFunction(()=>document.querySelector('.viewport'));
 await page.clock.runFor(2_000);
 // The axes start the march; campaign fights then follow one another on their own (the player only watches).
 await page.locator('button.central').tap();
 await page.clock.runFor(2_000);
 const state=()=>page.evaluate(()=>{const g=window.__lootborn?.useGame.getState();return g?{stage:g.p.stage,running:g.battle.running,panel:g.panel}:null});
 const start=await state();
 for(let m=0;m<MAIN_MIN;m++){await page.clock.runFor(60_000);const s=await state();if(s&&!s.running&&!s.panel){await page.locator('button.central').tap().catch(()=>{})}}
 const end=await state();
 const main=JSON.parse(JSON.stringify(counts));
 await page.getByRole('button',{name:'Приключения',exact:true}).click();
 await page.getByRole('button',{name:/^Мировой босс/}).click();
 for(let m=0;m<BOSS_MIN;m++)await page.clock.runFor(60_000);
 // Leaving the Mini App: the page hides (analytics flush with keepalive).
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))});
 await page.clock.runFor(5_000);
 const sum=o=>Object.values(o).reduce((a,b)=>a+b,0);
 console.log(JSON.stringify({minutes:MAIN_MIN+BOSS_MIN,edgeTotal:sum(counts.edge),restTotal:sum(counts.rest),counts,mainOnly:main,analytics:events,progress:{start,end}},null,1));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
