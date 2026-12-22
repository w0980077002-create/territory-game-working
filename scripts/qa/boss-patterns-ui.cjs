/* A1: the scripted Lair keepers on phones. Real entry by touch, then the fight is stepped to every announced attack.
 * Checks ground telegraphs on the canvas, feedback words, phases, reload in the middle of a series, victory once.
 * Generate fixtures first: node --import tsx scripts/qa/fixtures.ts
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/',output=process.env.OUT||'.tmp/window-qa/boss-patterns';
const fixture={...JSON.parse(fs.readFileSync('.tmp/qa/fixtures.json','utf8')).find(p=>p.stage===13),stage:3,wave:1,chaosite:45,
 sound:false,preferences:{auto:false,speed:1,continueOnVictory:false,stopOnDeath:true}};
// [mark, name, phase, finished attacks]; `series` is an attack of several blows used for the reload check.
const keepers=[
 {id:'capybara_bruiser',ru:/^Капибара-Громила/,en:/capybara/i,series:['Дробь булавой',2],attacks:[['smash','Удар булавой',1,0],['flurry','Дробь булавой',1,2],['wave','Двойной раскол',2,0],['crush','Сокрушительный замах',3,0]]},
 {id:'senior_driller',ru:/^Старший бурильщик/i,en:/drill/i,series:['Дробящий бур',2],attacks:[['drill','Буровой прорыв',1,0],['grind','Дробящий бур',1,2],['overheat','Перегрев бура',2,0]]},
 {id:'moss_eater',ru:/^Мохоед|^Пожиратель мха/i,en:/moss/i,series:['Жадные корни',2],attacks:[['drain','Поглощение мха',1,0],['greedy','Жадные корни',1,2],['spikes','Шипы корней',2,0],['lash','Хлёст корней',2,1],['wrath','Гнев чащи',3,1]]},
 // Lords of the Dark Realm on their named floors, where a new phase brings an ultimate.
 {id:'spider_queen',floor:5,series:['Залп паутины',1],attacks:[['web','Ловчая сеть',1,0],['volley','Залп паутины',1,1],['venom','Паутина и яд',2,0],['cocoon','Кокон матриарха',3,0]]},
 {id:'fungal_king',floor:10,series:['Споровая капель',1],attacks:[['spores','Споровое облако',1,0],['drip','Споровая капель',1,1],['burst','Взрыв спор',2,0],['bloom','Великое цветение',3,0]]},
 {id:'minotaur_echo',floor:15,series:['Тройной топот',2],attacks:[['stomp','Топот минотавра',1,0],['charge','Бросок быка',1,1],['triple','Тройной топот',1,2],['avalanche','Грохот лавины',2,0],['horns','Рога лабиринта',3,0]]},
 {id:'fire_abyss_lord',floor:20,series:['Град метеоров',1],attacks:[['breath','Дыхание Бездны',1,0],['meteors','Град метеоров',1,1],['storm','Огненный шторм',2,0],['cinder','Испепеление',3,0]]},
];
fs.mkdirSync(output,{recursive:true});

async function scenario(browser,width,height,lang,keeper){
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.SHOTS?2:1});
 const id='boss-patterns-'+keeper.id,key='lootborn-codex-v1:test:'+id,errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.addInitScript(({key,fixture,lang})=>{localStorage.setItem('vvr-lang',lang);if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture))},{key,fixture,lang});
 // Phones differ in fonts: WIDE_FONT=1.2 lays words out as if every letter were 20 % wider.
 if(process.env.WIDE_FONT)await context.addInitScript(k=>{const m=CanvasRenderingContext2D.prototype.measureText;CanvasRenderingContext2D.prototype.measureText=function(t){return {width:m.call(this,t).width*k}}},Number(process.env.WIDE_FONT));
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const boot=()=>page.waitForFunction(()=>window.__lootborn?.battle);
 const state=()=>page.evaluate(()=>window.__lootborn.useGame.getState().p);
 const tap=async name=>{await page.getByRole('button',{name,exact:typeof name==='string'}).first().tap();await page.waitForTimeout(350)};
 const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:`${output}/${keeper.id}-${lang}-${width}-${name}.png`})};
 const ru=lang==='ru';
 try{
  await page.goto(base+'?testProfile='+id);await boot();
  if(keeper.floor){
   await page.waitForFunction(async()=>(await import('/src/dark/session.ts')).realmSessionWritable());
   await page.evaluate(async floor=>{
    const {useGame,battle}=window.__lootborn,{realmStart}=await import('/src/dark/actions.ts'),{realmRun,realmBox}=await import('/src/dark/realm.ts');
    if(!useGame.getState().mutate(p=>{p.darkFloor=floor})||!realmStart(floor,'ward'))throw Error('Paid Realm start failed');
    // Straight to the last room of the paid run.
    useGame.getState().mutate(p=>{const r=realmRun(p);Object.assign(r,{r:6,stage:'FINAL_BOSS',killed:0,total:1});realmBox(p).run=r});
    battle.continueRealm();
   },keeper.floor);
   await page.waitForFunction(()=>window.__lootborn.battle.running&&window.__lootborn.battle.mode==='darkness'&&window.__lootborn.battle.realmScenery.ready());await page.waitForLoadState('networkidle');
  }else{
  await tap(ru?'Приключения':'Adventures');await tap(ru?/^Логово мини-босса/:/lair/i);
  await tap(keeper[lang]);await tap(ru?'Выбрать бой':/choose (the )?(fight|battle)|select (the )?(fight|battle)/i);
  await page.locator('button.central').tap();
  await page.waitForFunction(()=>window.__lootborn.battle.running&&window.__lootborn.battle.mode==='dungeon');
  }
  assert.equal((await state()).chaosite,40,'one entry fee');
  assert.equal(await page.evaluate(()=>window.__lootborn.battle.units[0].id),keeper.id);
  // Freeze the frame loop: every state below is stepped and painted explicitly.
  const freeze=()=>page.evaluate(()=>{const b=window.__lootborn.battle;cancelAnimationFrame(b.raf);b.frame=()=>{};for(let i=0;i<4000&&b.phase!=='fight';i++)b.update(.05);b.intro=0;b.hp=b.maxHp;b.brain.guard=99});
  await freeze();
  for(const [kind,ability,phase,strikes] of keeper.attacks){
   const r=await page.evaluate(({phase,strikes})=>{
    const b=window.__lootborn.battle,u=b.units[0];
    Object.assign(u,{bossPhase:phase,hp:u.max*[1,.6,.3][phase-1],strikes,windup:0,actionTime:0,cd:.01,ability:'',exposed:0});
    b.hp=b.maxHp;b.autoCd=9;b.heroPending=0;b.compCd=[9,9];b.stun=0;b.fx=[];b.update(.02);
    const named=u.ability,total=u.castTotal;while(u.windup>total*.45)b.update(.02);
    b.fx=[];b.vfx.reset();b.projectiles=[];b.shake=0;b.rasterDirty=true;
    // Ground strip around the hero with and without the mark: only the telegraph differs.
    const c=b.canvas,k=()=>c.width/864,strip=()=>c.getContext('2d').getImageData(Math.round((b.heroX-110)*k()),Math.round(775*k()),Math.round(330*k()),Math.round(42*k())).data;
    const random=Math.random;Math.random=()=>.5;
    try{b.draw();const on=strip();const mode=b.mode;b.mode='arena';b.draw();const off=strip();b.mode=mode;b.draw();
     let changed=0;for(let i=0;i<on.length;i+=4)if(Math.abs(on[i]-off[i])+Math.abs(on[i+1]-off[i+1])+Math.abs(on[i+2]-off[i+2])>24)changed++;
     return {named,changed:changed/(on.length/4),labels:b.lastLabels.map(l=>l.text)};
    }finally{Math.random=random}
   },{phase,strikes});
   assert.equal(r.named,ability,kind);
   assert.ok(r.changed>.03,`${kind}: telegraph is visible, ${r.changed}`);
   assert.ok(ru?r.labels.includes(ability):r.labels.length&&r.labels.every(l=>!/[А-Яа-я]/.test(l)),`${kind}: the name is on screen, ${r.labels}`);
   await shot(kind);
  }
  if(keeper.floor){
   const named=await page.evaluate(()=>{const b=window.__lootborn.battle,u=b.units[0];Object.assign(u,{bossPhase:1,hp:u.max*.6,windup:0,actionTime:0,cd:1,ability:''});b.stun=0;b.hazard.remaining=0;b.projectiles=[];b.update(.02);
    while(u.windup>.5)b.update(.02);b.fx=[];b.vfx.reset();b.draw();return {ultimate:b.ultimate(u),answer:b.swordAnswer(u),labels:b.lastLabels.map(l=>l.text)}});
   assert.equal(named.ultimate,true);assert.notEqual(named.answer,'none');assert.ok(named.labels.length&&(ru||named.labels.every(l=>!/[А-Яа-я]/.test(l))),`the named blow is announced, ${named.labels}`);
   await shot('named');
   await page.evaluate(()=>{const b=window.__lootborn.battle;b.perk.stagger=0;b.units[0].exposed=0;b.hazard.remaining=0;b.poison=0});
  }
  // A precise answer, by the same skill call as the sword button.
  const word=await page.evaluate(ability=>{const b=window.__lootborn.battle,u=b.units[0];u.max=u.hp=1e9;Object.assign(u,{bossPhase:1,windup:.2,castTotal:1.15,actionTime:0,ability});
   b.fx=[];b.cooldowns=[0,0,0];b.skill(0);b.projectiles.forEach(p=>{p.launchDelay=0;p.t=p.duration});if(u.windup>0)b.stepProjectiles(.01);b.vfx.step(.12);b.draw();return {fx:b.fx.map(f=>f.text).filter(Boolean),drawn:b.lastLabels.map(l=>l.text)}},keeper.attacks[0][1]);
  assert.ok(word.fx.includes('КОНТРУДАР!'),String(word.fx));
  assert.ok(word.drawn.includes(ru?'КОНТРУДАР!':'COUNTER!'),String(word.drawn));await shot('counter');
  // The second answer completes three marks and staggers the boss.
  const stagger=await page.evaluate(ability=>{const b=window.__lootborn.battle,u=b.units[0],marks=b.perk.stagger;Object.assign(u,{windup:.2,castTotal:1.15,actionTime:0,ability});
   b.fx=[];b.projectiles=[];b.cooldowns=[0,0,0];b.skill(0);b.projectiles.forEach(p=>{p.launchDelay=0;p.t=p.duration});if(u.windup>0)b.stepProjectiles(.01);b.vfx.step(.12);b.draw();
   const r={marks,stun:b.stun,left:b.perk.stagger,drawn:b.lastLabels.map(l=>l.text)};b.stun=0;return r},keeper.attacks[0][1]);
  assert.equal(stagger.marks,2);assert.equal(stagger.left,0);assert.equal(stagger.stun,2.5);
  assert.ok(stagger.drawn.includes(ru?'ОШЕЛОМЛЁН!':'STAGGERED!'),String(stagger.drawn));await shot('stagger');
  // Reload between two blows of the series: the rest lands once.
  const before=await page.evaluate(([ability,strikes])=>{const b=window.__lootborn.battle,u=b.units[0];Object.assign(u,{bossPhase:1,strikes,windup:0,actionTime:.5,ability,exposed:0});b.projectiles=[];b.checkpoint();return {id:b.id,action:u.actionTime}},keeper.series);
  // Leaving the page saves once more; the stored series must be the same one.
  await page.reload();await boot();
  const after=await page.evaluate(()=>{const b=window.__lootborn.battle,u=b.units[0];return {id:b.id,action:u.actionTime,ability:u.ability,running:b.running}});
  assert.equal(after.id,before.id);assert.equal(after.ability,keeper.series[0]);assert.ok(after.action>0&&after.action<=before.action);
  if(!after.running)await page.locator('button.central').tap();
  await freeze();
  // Victory by ordinary updates: one reward, the paid attempt is closed.
  await page.evaluate(()=>{const b=window.__lootborn.battle,u=b.units[0];u.max=1000;u.hp=1;b.autoCd=0;b.cooldowns=[0,0,0];for(let i=0;i<400&&b.phase==='fight';i++){b.hp=b.maxHp;b.update(.05)}});
  if(keeper.floor){
   const result=()=>page.evaluate(async()=>{const {realmLast,realmRun}=await import('/src/dark/realm.ts'),p=window.__lootborn.useGame.getState().p,l=realmLast(p);return {id:l?.resultId,win:l?.win,run:!!realmRun(p),floor:p.darkFloor,gold:p.gold}});
   const won=await result();assert.equal(won.win,true);assert.equal(won.run,false);
   await page.reload();await boot();assert.deepEqual(await result(),won,'one result after a reload');
  }else{
   const won=await state();
   assert.equal(won.lastBattleReward,before.id);assert.equal(won.lairAttempt,undefined);assert.equal(won.chaosite>=40,true);
   await page.reload();await boot();
   const again=await state();assert.equal(again.gold,won.gold);assert.equal(again.lastBattleReward,won.lastBattleReward);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal scroll');
  assert.deepEqual(errors,[]);
  console.log(`${keeper.id} ${lang} ${width} px: ${keeper.attacks.length} attacks marked, precise counter, stagger, reload inside a series, one reward`);
 }finally{await context.close()}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{for(const keeper of keepers.filter(k=>!process.env.KEEPER||k.id===process.env.KEEPER))for(const lang of ['ru','en'])await Promise.all([[320,568],[360,780],[390,844],[430,932]].map(([w,h])=>scenario(browser,w,h,lang,keeper)))}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
