const {chromium}=require('playwright'),fs=require('fs');
process.chdir('/tmp/claude-0/wt-gear');
const fixtures=JSON.parse(fs.readFileSync('.tmp/qa/fixtures.json'));
const css=`.side,.side-menu,.hud-mail,.treasure-chest,.enter,.horn-counter small,.ad-dragon,.encounter-ribbon,.trophy-ribbon{visibility:hidden!important}*{transition:none!important}`;
exports.open=async({stage,wave=1,strong=true,patch={},lang='ru',newcomer=false,dsf=3})=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 const ctx=await b.newContext({viewport:{width:360,height:640},deviceScaleFactor:dsf,isMobile:true,hasTouch:true});
 const profile='promo8-'+stage,key='lootborn-codex-v1:test:'+profile;
 const base=[...fixtures].sort((a,b)=>Math.abs(a.stage-stage)-Math.abs(b.stage-stage))[0];
 const seed={...base,stage,wave,sound:false,reducedMotion:false,encounter:undefined,rewardOffer:undefined,preferences:{auto:true,speed:1,continueOnVictory:true,stopOnDeath:true},...patch};
 await ctx.route('https://telegram.org/**',r=>r.abort());await ctx.route('**/*.supabase.co/**',r=>r.abort());
 await ctx.addInitScript(({key,seed,lang,newcomer})=>{localStorage.setItem('vvr-lang',lang);if(!newcomer&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(seed));
  let s=20261223;Math.random=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}},{key,seed,lang,newcomer});
 const p=await ctx.newPage();p.on('pageerror',e=>console.error('ERR',stage,e.message));
 await p.goto('http://127.0.0.1:5173/?testProfile='+profile);await p.waitForFunction(()=>window.__lootborn?.battle);await p.addStyleTag({content:css});await p.waitForTimeout(700);
 return {b,p};
};
// The game's own frame loop, driven 1/30 s at a time: every frame is a real frame of the game.
exports.manual=p=>p.evaluate(()=>{let t=performance.now()+50;const b=window.__lootborn.battle;const raf=window.requestAnimationFrame;let q=[];
 cancelAnimationFrame(b.raf);window.__q=q;window.requestAnimationFrame=f=>{q.push(f);return q.length};performance.now=()=>t;
 q.push(b.frame);window.__step=ms=>{t+=ms;const r=window.__q.splice(0);for(const f of r)f(t)};});
exports.step=(p,ms=1000/30)=>p.evaluate(ms=>new Promise(done=>{window.__step(ms);setTimeout(done,0)}),ms);
