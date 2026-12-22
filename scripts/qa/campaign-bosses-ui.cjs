// Campaign bosses by the real start button: marks, names, precise counters, pacing for a strong hero, reload, next stage.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',output=process.env.OUT||'.tmp/window-qa/campaign-bosses';
const fixtures=JSON.parse(fs.readFileSync('.tmp/qa/fixtures.json','utf8')),strong=[...fixtures].sort((a,b)=>b.stage-a.stage)[0];
const cases=[{stage:1,id:'spider_queen',scripted:false},{stage:3,id:'moss_eater',scripted:true},{stage:10,id:'spider_queen',scripted:true,named:true}];
fs.mkdirSync(output,{recursive:true});
async function scenario(browser,width,height,lang,{stage,id,scripted,named}){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.SHOTS?2:1}),ru=lang==='ru';
 const profile='campaign-boss-'+stage,key='lootborn-codex-v1:test:'+profile,errors=[];
 const fixture={...strong,stage,wave:5,sound:false,encounter:undefined,preferences:{auto:false,speed:1,continueOnVictory:false,stopOnDeath:true}};
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.addInitScript(({key,fixture,lang})=>{localStorage.setItem('vvr-lang',lang);if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture))},{key,fixture,lang});
 // Phones differ in fonts: lay the words out as if every letter were 20 % wider, as the CI font showed.
 await context.addInitScript(k=>{const m=CanvasRenderingContext2D.prototype.measureText;CanvasRenderingContext2D.prototype.measureText=function(t){return {width:m.call(this,t).width*k}}},Number(process.env.WIDE_FONT||1.2));
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const boot=()=>page.waitForFunction(()=>window.__lootborn?.battle);
 const freeze=()=>page.evaluate(()=>{const b=window.__lootborn.battle;cancelAnimationFrame(b.raf);b.frame=()=>{};for(let i=0;i<4000&&b.phase!=='fight';i++)b.update(.05);b.intro=0;b.hp=b.maxHp;b.brain.guard=99;b.compCd=[99,99];b.autoCd=99});
 // A fight restored in the middle may resume by itself while the finger is on its way.
 const start=async()=>{for(let i=0;i<4;i++){await page.waitForTimeout(400);if(await page.evaluate(()=>window.__lootborn.battle.running))return freeze();await page.locator('button.central').tap()}
  throw Error('the fight does not start: '+await page.evaluate(()=>{const b=window.__lootborn.battle;return JSON.stringify([b.mode,b.phase,b.hp,window.__lootborn.useGame.getState().panel])}))};
 const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:`${output}/${stage}-${lang}-${width}-${name}.png`})};
 try{
  await page.goto(base+'?testProfile='+profile);await boot();await start();
  const first=await page.evaluate(()=>{const b=window.__lootborn.battle;return {mode:b.mode,id:b.units[0].id,scripted:b.scripted,stage:b.stage,wave:b.wave}});
  assert.deepEqual(first,{mode:'campaign',id,scripted,stage,wave:5});
  // Every phase: the attack is drawn on the ground and named.
  for(const phase of [1,2,3]){
   const r=await page.evaluate(({phase,change})=>{
    const b=window.__lootborn.battle,u=b.units[0];// A finale announces its named blow at the change of phase.
    Object.assign(u,{bossPhase:change?phase-1:phase,hp:u.max*[1,.6,.3][phase-1],strikes:0,windup:0,actionTime:0,cd:.01,ability:'',exposed:0});
    b.hp=b.maxHp;b.heroPending=0;b.stun=0;b.fx=[];b.update(.02);const total=u.castTotal;while(u.windup>total*.45)b.update(.02);
    b.fx=[];b.vfx.reset();b.projectiles=[];b.shake=0;b.rasterDirty=true;
    const c=b.canvas,k=c.width/864,strip=()=>c.getContext('2d').getImageData(Math.round((b.heroX-110)*k),Math.round(775*k),Math.round(330*k),Math.round(42*k)).data;
    const random=Math.random;Math.random=()=>.5;
    try{b.draw();const on=strip(),labels=b.lastLabels.map(l=>l.text);b.plainBosses=true;b.draw();const off=strip();b.plainBosses=false;b.draw();
     let n=0;for(let i=0;i<on.length;i+=4)if(Math.abs(on[i]-off[i])+Math.abs(on[i+1]-off[i+1])+Math.abs(on[i+2]-off[i+2])>24)n++;
     return {ability:u.ability,ultimate:b.ultimate(u),changed:n/(on.length/4),labels};
    }finally{Math.random=random}
   },{phase,change:!!named&&phase>1});
   assert.ok(r.changed>.03,`phase ${phase}: the mark is visible, ${r.changed}`);
   assert.ok(ru?r.labels.includes(r.ability):r.labels.length&&r.labels.every(l=>!/[А-Яа-я]/.test(l)),`phase ${phase}: ${r.ability} in ${r.labels}`);
   if(named&&phase>1)assert.equal(r.ultimate,true,'the finale keeps its named blow');
   await shot('phase'+phase);
  }
  // A precise answer by the skill of the sword button: a word always, a mark only for scripted bosses.
  const counter=await page.evaluate(()=>{const b=window.__lootborn.battle,u=b.units[0];Object.assign(u,{bossPhase:1,hp:u.max,windup:.2,castTotal:1.15,actionTime:0,ability:b.enemyAbility(u),guard:0});b.hazard.remaining=0;b.perk={};
   b.fx=[];b.projectiles=[];b.cooldowns=[0,0,0];b.skill(0);b.projectiles.forEach(p=>{p.launchDelay=0;p.t=p.duration});if(u.windup>0)b.stepProjectiles(.01);b.vfx.step(.12);b.draw();return {drawn:b.lastLabels.map(l=>l.text),marks:b.perk.stagger??0}});
  assert.ok(counter.drawn.includes(ru?'КОНТРУДАР!':'COUNTER!'),String(counter.drawn));assert.equal(counter.marks,scripted?1:0);await shot('counter');
  // Leaving in the middle of an attack keeps it.
  const before=await page.evaluate(()=>{const b=window.__lootborn.battle,u=b.units[0];Object.assign(u,{windup:.6,castTotal:1.15,actionTime:0,exposed:0,ability:b.enemyAbility(u)});b.projectiles=[];b.checkpoint();return {id:b.id,ability:u.ability}});
  await page.reload();await boot();await page.evaluate(()=>{const b=window.__lootborn.battle;cancelAnimationFrame(b.raf);b.frame=()=>{}});
  assert.deepEqual(await page.evaluate(()=>({id:window.__lootborn.battle.id,ability:window.__lootborn.battle.units[0].ability})),before);
  // This hero would win during a real-time restart, so frames are stopped first.
  await freeze();await page.evaluate(()=>{const b=window.__lootborn.battle;if(!b.running)b.toggle()});
  // A hero far ahead of the stage sees all phases by hand, wins once and stands at the next stage.
  const fight=await page.evaluate(()=>{const b=window.__lootborn.battle,u=b.units[0],seen=new Set();Object.assign(u,{hp:u.max,bossPhase:1,windup:0,actionTime:0,cd:.5});b.perk={};b.combatTime=0;
   for(let i=0;i<1500&&b.phase==='fight';i++){if(u.hp>0)b.hit(u,1e9);if(u.windup>0)seen.add(u.bossPhase);b.update(1/30,1/30)}
   const p=window.__lootborn.useGame.getState().p;return {phase:b.phase,seen:[...seen],stage:p.stage,wave:p.wave,gold:p.gold,state:JSON.stringify([b.running,b.hp,u.hp,u===b.units[0],b.combatTime,window.__lootborn.useGame.getState().panel,b.stun,u.dead])}});
  assert.equal(fight.phase,'victory',fight.state);assert.equal(fight.stage,stage+1);assert.equal(fight.wave,1);assert.deepEqual(fight.seen,scripted?[1,2,3]:[]);
  await page.reload();await boot();
  assert.deepEqual(await page.evaluate(()=>{const p=window.__lootborn.useGame.getState().p;return [p.stage,p.gold]}),[fight.stage,fight.gold],'one reward after a reload');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal scroll');assert.deepEqual(errors,[]);
  console.log(`stage ${stage} ${id} ${lang} ${width} px: marks and names in 3 phases, counter, reload, one reward`);
 }finally{await context.close()}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{for(const c of cases.filter(c=>!process.env.STAGE||c.stage===+process.env.STAGE))for(const lang of ['ru','en'])await Promise.all([[320,568],[360,780],[390,844],[430,932]].map(([w,h])=>scenario(browser,w,h,lang,c)))}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
