// Phones report a departure in different ways: hidden, hidden twice, pagehide before or after it, with or without a pageshow.
// Whatever the order, the fight goes on and progress is saved after the return; the player's own pause stays a pause.
// At the next launch a hero of any stage goes on fighting, also when the last launch ended on a boss trophy: it is kept.
// Without «Авто-переход после победы», or after a defeat, the hero waits for the axes.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.BASE_URL||'http://127.0.0.1:5173/';
const open=async browser=>{
 const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true}),errors=[];
 await context.route('https://telegram.org/**',route=>route.abort());
 await context.addInitScript(()=>{
  localStorage.setItem('vvr-lang','ru');let hidden=false;
  Object.defineProperty(document,'hidden',{get:()=>hidden});Object.defineProperty(document,'visibilityState',{get:()=>hidden?'hidden':'visible'});
  window.__step=s=>{
   if(s==='hide'||s==='show'){hidden=s==='hide';document.dispatchEvent(new Event('visibilitychange'))}
   else{const [name,persisted]=s.split(':');window.dispatchEvent(new PageTransitionEvent(name,{persisted:persisted!=='new'}))}
  };
 });
 const launch=async()=>{const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'?testProfile=newcomer&autostart');await page.waitForFunction(()=>window.__lootborn?.battle);return page};
 return {context,errors,launch};
};
const running=page=>page.evaluate(()=>window.__lootborn.battle.running);
const marching=page=>page.waitForFunction(()=>window.__lootborn.battle.running,null,{timeout:20000});
const saves=page=>page.evaluate(()=>{
 const game=window.__lootborn.useGame,ok=game.getState().mutate(p=>{p.gold+=7});
 const key=Object.keys(localStorage).find(k=>k.endsWith(':test:newcomer'));
 return [ok,JSON.parse(localStorage.getItem(key)).gold===game.getState().p.gold,/другой вкладке/.test(game.getState().toast)];
});
const ways=[['hide','show'],['hide','hide','show'],['pagehide','hide','show'],['hide','pagehide','show'],['hide','pagehide','pageshow','show'],['pagehide','pageshow:new'],['pagehide','hide','pageshow','show']];
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  await Promise.all(ways.map(async steps=>{
   const {context,errors,launch}=await open(browser),page=await launch(),name=steps.join(' → ');await marching(page);
   for(const step of steps){await page.evaluate(s=>window.__step(s),step);await page.waitForTimeout(250);if(step==='hide')assert.equal(await running(page),false,name+': paused while away')}
   // A loaded machine needs longer than a phone; a fight that is really stuck never comes back.
   const from=Date.now();await page.waitForFunction(()=>window.__lootborn.battle.running,null,{timeout:8000}).catch(()=>{});
   if(process.env.TIMES)console.log(name,Date.now()-from,'ms');
   assert.equal(await running(page),true,name+': the fight goes on');assert.deepEqual(await saves(page),[true,true,false],name+': progress is saved');
   await page.waitForTimeout(1600);await page.locator('button.central').tap();await page.locator('button.central[aria-pressed=false]').waitFor();
   for(const step of steps)await page.evaluate(s=>window.__step(s),step);await page.waitForTimeout(600);
   assert.equal(await running(page),false,name+': the own pause stays');assert.deepEqual(errors,[]);await context.close();
  }));
  // A background write that falls between the departure and the return is refused without a false «another tab» notice.
  {const {context,launch}=await open(browser),page=await launch();await marching(page);
   const between=await page.evaluate(()=>{window.__step('pagehide');const g=window.__lootborn.useGame;return [g.getState().mutate(p=>{p.gold+=7}),/другой вкладке/.test(g.getState().toast)]});
   assert.deepEqual(between,[false,false]);await page.evaluate(()=>window.__step('pageshow:new'));await page.waitForTimeout(600);
   assert.deepEqual(await saves(page),[true,true,false]);await context.close()}
  // Another tab that owns the save keeps it: the first tab, back from the background, still may not write.
  {const {context,launch}=await open(browser),first=await launch();await marching(first);
   await first.evaluate(()=>{window.__step('pagehide');window.__step('hide')});
   const second=await launch();await marching(second);assert.deepEqual(await saves(second),[true,true,false]);
   await first.evaluate(()=>window.__step('show'));await first.waitForTimeout(600);
   assert.equal((await saves(first))[0],false,'two tabs never write the same hero');
   await first.waitForTimeout(3000);assert.deepEqual((await saves(first)).filter((_,i)=>i!==1),[false,true],'and the first tab says so');await context.close()}
  for(const [stage,goes,left] of [[5,true],[138,true],[138,false,'no auto'],[138,false,'defeat'],[2,true,'trophy']]){
   const {context,launch}=await open(browser),page=await launch();
   if(left==='trophy'){
    await marching(page);await page.waitForFunction(()=>{const o=window.__lootborn.useGame.getState().p.rewardOffer;return o&&!o.resolved},null,{timeout:150000,polling:50});
    await page.evaluate(()=>window.__lootborn.battle.pause());
   }else await page.evaluate(([s,left])=>{const g=window.__lootborn.useGame.getState();
    g.mutate(p=>{Object.assign(p,{stage:s,bosses:s-1,mission:s-1,level:s,kills:5*(s-1),wave:1})});
    if(left==='no auto')g.configure({continueOnVictory:false});
   },[stage,left]);
   if(left==='defeat'){
    await page.reload();await page.waitForFunction(()=>window.__lootborn?.battle);await marching(page);
    await page.evaluate(()=>{const b=window.__lootborn.battle;b.hp=0;b.defeat()});assert.equal(await running(page),false);
   }
   const trophy=await page.evaluate(()=>window.__lootborn.useGame.getState().p.rewardOffer?.itemId);await page.close();
   const back=await launch();await back.waitForTimeout(6000);assert.equal(await running(back),goes,`stage ${stage} ${left??''}`);
   if(left==='trophy')assert.deepEqual(await back.evaluate(id=>{const p=window.__lootborn.useGame.getState().p;return [p.rewardOffer.itemId!==id||p.rewardOffer.resolved,[...p.inventory,...(p.pendingLoot??[])].some(i=>i.id===id)]},trophy),[true,true],'the trophy is kept');
   assert.equal(await back.locator('.battle-status.first-start:not(.wear-finds)').count(),0);await context.close();
  }
  console.log(`${ways.length} ways to minimise: the fight and saving go on, a pause stays; one writer per hero; the march goes on at launch, a trophy is kept, no auto and defeat wait`);
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
