const assert=require('node:assert/strict');
module.exports=async function gearSchools(browser,out){
 // Full sets belong to separate profiles. Never delete previously issued equipment.
 for(const lang of ['ru','en'])for(const [i,id] of ['fresh','sun','crag','jade'].entries()){
  const page=await browser.newPage({hasTouch:true,viewport:{width:320,height:790}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
   await page.route('https://**',route=>route.abort());
   await page.addInitScript(l=>localStorage.setItem('vvr-lang',l),lang);
   await page.goto(new URL('?testProfile=gear3',process.env.BASE_URL||'http://localhost:5173/').href);
   await page.waitForFunction(()=>!!window.__lootborn?.battle);
    if(i)assert.ok(await page.evaluate(async({i,id})=>{
     const {parts}=await import('/src/saga/heroSets.ts');
     const {makeItem}=await import('/src/core/store.ts');
     const g=window.__lootborn.useGame.getState();
     return g.mutate(p=>{
      Object.assign(p,{stage:61,bosses:60,mission:3,level:50,heroClass:['','berserker','ranger','runologist'][i]});
      for(const slot of parts)p.equipment[slot]={...makeItem(slot,30,4),id:id+'-'+slot,set:id,perk:'hero',locked:true};
      p.saga??={v:1,n:{},flags:[],seen:[],box:{},trophies:[]};
      p.saga.box.hunt={made:parts.map(s=>id+'-'+s),target:id};
     });
    },{i,id}));
    for(const width of [320,360,390,430]){
     await page.setViewportSize({width,height:790});
     const read=()=>page.evaluate(()=>{const {equipment,skills,runes,talents,heroClass,gold,gems}=window.__lootborn.useGame.getState().p;return {equipment,skills,runes,talents,heroClass,gold,gems}});
     const before=await read();
     await page.locator('nav.bottom button:nth-child(2)').tap();
     await page.locator('.hero-school summary').tap();
     await page.locator('.school-choice button').last().tap();
     const card=page.locator('.hero-school');
     assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     if(lang==='en')assert.doesNotMatch(await card.innerText(),/[а-яё]/i);
     if(id==='jade')assert.match(await card.locator('.school-skill small').first().innerText(),/4[.,]8.+6(?:[.,]0)?/);
     if(id==='crag')assert.match(await card.locator('.school-comparison').innerText(),lang==='ru'?/Арена/:/Arena/);
     await page.screenshot({path:out+'/schools-'+id+'-'+lang+'-'+width+'.png'});
     await page.locator('.modal-header .close').tap();
     await card.waitFor({state:'detached'});
     assert.deepEqual(await read(),before);
    }
   assert.deepEqual(errors,[]);
  }finally{await page.close()}
 }
};
