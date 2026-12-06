const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');

const base=process.env.BASE_URL||'http://localhost:5173/';
const key='lootborn-codex-v1:telegram:900000066';

(async()=>{
 const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
 });
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.route('**/index.html?gift-clock=*',route=>route.fulfill({status:503}));
  await page.route('https://telegram.org/**',route=>route.fulfill({body:'',contentType:'application/javascript'}));
  await page.addInitScript(()=>{
   const events=new EventTarget();
   window.qaActivate=()=>events.dispatchEvent(new Event('activated'));
   window.Telegram={WebApp:{ready(){},expand(){},
    onEvent:(name,fn)=>events.addEventListener(name,fn),
    offEvent:(name,fn)=>events.removeEventListener(name,fn),
    initData:new URLSearchParams({
    user:JSON.stringify({id:900000066}),
   }).toString()}};
  });
  const start=new Date('2026-12-04T23:59:58Z');
  await page.clock.install({time:start});
  await page.clock.pauseAt(new Date(+start+100));
  await page.goto(base);
  const open=()=>page.getByRole('button',{name:'Награды',exact:true}).tap();
  const claim=page.getByRole('button',{name:'Забрать подарок',exact:true});
  const claimed=page.getByRole('button',{name:'Сегодня уже получено',exact:true});
  const calendar=page.getByRole('group',{name:'Календарь подарков'});
  const day=(date,status)=>calendar.getByRole('button',{name:new RegExp(date+' · '+status)});
  const save=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);

  await open();
  await claim.tap();
  await claimed.waitFor({timeout:3000});
  const friday=await save();
  assert.equal(friday.daily,'2026-12-04');
  await page.clock.runFor(2000);
  await claim.waitFor({timeout:3000});
  assert.equal(await day('05\\.12','Сегодня').getAttribute('aria-pressed'),'true');
  await day('04\\.12','Получено').tap();
  assert.equal(await claim.count(),0);
  await day('05\\.12','Сегодня').tap();
  await claim.tap();
  await claimed.waitFor({timeout:3000});
  const saturday=await save();
  assert.equal(saturday.gold,friday.gold+200);

  const visibility=hidden=>page.evaluate(hidden=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
   document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  await visibility(true);
  // The WebView is suspended, so jump the wall clock without running pending timers.
  await page.clock.setSystemTime(new Date('2026-12-06T03:03:00Z'));
  await visibility(false);
  await claim.waitFor({timeout:3000});
  assert.equal(await day('06\\.12','Сегодня').getAttribute('aria-pressed'),'true');
  assert.deepEqual((await save()).saga.box['daily-gifts'],saturday.saga.box['daily-gifts']);

  await page.reload();
  await open();
  await claim.waitFor({timeout:3000});
  await day('05\\.12','Получено').waitFor({timeout:3000});
  const beforeFailure=await save();
  await claim.evaluate((button,key)=>{
   const setItem=Storage.prototype.setItem;
   Storage.prototype.setItem=function(name,value){
    if(name===key)throw new DOMException('Test storage error','QuotaExceededError');
    return setItem.call(this,name,value);
   };
   try{button.click()}finally{Storage.prototype.setItem=setItem}
  },key);
  assert.deepEqual(await save(),beforeFailure);
  assert.ok(await claim.isEnabled());
  await claim.evaluate(button=>{button.click();button.click()});
  await claimed.waitFor({timeout:3000});
  const sunday=await save();
  assert.equal(sunday.gold,saturday.gold+200);
  assert.deepEqual(sunday.saga.box['daily-gifts'].days,['2026-12-04','2026-12-05','2026-12-06']);
  for(const field of ['stage','wave','equipment','inventory','pendingLoot','claimed','redDiamonds']){
   assert.deepEqual(sunday[field],friday[field],field);
  }

  await page.reload();
  await open();
  await claimed.waitFor({timeout:3000});
  assert.deepEqual(await save(),sunday);
  await page.getByRole('button',{name:'Закрыть',exact:true}).tap();
  await page.getByRole('button',{name:/^Сундук сокровищ/}).tap();
  const chest=page.getByRole('region',{name:'Подарок дня'});
  await chest.getByText('Получено',{exact:false}).waitFor({timeout:3000});
  await page.clock.setSystemTime(new Date('2026-12-07T00:00:01Z'));
  await page.evaluate(()=>window.qaActivate());
  const chestClaim=chest.getByRole('button',{name:'Забрать',exact:true});
  await chestClaim.waitFor({timeout:3000});
  assert.deepEqual(await save(),sunday);

  await page.clock.setSystemTime(new Date('2026-12-08T00:00:01Z'));
  await chestClaim.evaluate(button=>button.click());
  assert.deepEqual(await save(),sunday,'a click on a stale preview cannot claim the new day');
  await verifyReturningPlayer(browser,friday,false);
  await verifyReturningPlayer(browser,friday,true);
  console.log('Daily gifts survive rollover, Telegram resume, and three missed days with either a correct or stale device clock.');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});


async function verifyReturningPlayer(browser,previous,skewed){
 const page=await browser.newPage({
  viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Pacific/Honolulu',
 });
 try{
  const last='2026-12-02',today='2026-12-06';
  const profile=structuredClone(previous);
  profile.daily=last;
  profile.saga.box['daily-gifts']={days:[last],horn:{[last]:0}};
  profile.savedAt=Date.parse(last+'T03:03:00Z');
  const raw=JSON.stringify(profile);
  const values=Object.fromEntries((raw.match(/[\s\S]{1,3000}/g)??[]).map((chunk,i)=>['save_0_'+i,chunk]));
  values.save_meta=JSON.stringify({generation:'0',count:Object.keys(values).length});
  const serverDate=new Date(today+'T03:03:00Z');
  const deviceDate=new Date((skewed?last:today)+'T03:03:00Z');
  await page.route('**/index.html?gift-clock=*',route=>route.fulfill({
   status:200,headers:{date:serverDate.toUTCString(),age:'0'},
  }));
  await page.route('https://telegram.org/**',route=>route.fulfill({body:'',contentType:'application/javascript'}));
  await page.addInitScript(values=>{
   window.Telegram={WebApp:{ready(){},expand(){},initData:new URLSearchParams({
    user:JSON.stringify({id:900000066}),
   }).toString(),CloudStorage:{
    getItem:(name,done)=>done(null,values[name]??''),
    getItems:(names,done)=>done(null,Object.fromEntries(names.map(name=>[name,values[name]??'']))),
    setItem:(name,value,done)=>{values[name]=value;done(null,true)},
   }}};
  },values);
  await page.clock.install({time:deviceDate});
  await page.goto(base);
  const save=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  await page.waitForFunction(key=>!!localStorage.getItem(key),key);
  assert.deepEqual(await save(),profile);
  await page.getByRole('button',{name:'Награды',exact:true}).tap();
  const claim=page.getByRole('button',{name:'Забрать подарок',exact:true});
  await claim.waitFor({timeout:4000});
  const calendar=page.getByRole('group',{name:'Календарь подарков'});
  assert.equal(await calendar.getByRole('button',{name:/06.12 · Сегодня/}).getAttribute('aria-pressed'),'true');
  await calendar.getByRole('button',{name:/02.12 · Получено/}).waitFor();
  assert.equal(await calendar.getByRole('button',{name:/0[345].12 · Нет отметки/}).count(),3);
  await claim.evaluate(button=>{button.click();button.click()});
  await page.getByRole('button',{name:'Сегодня уже получено',exact:true}).waitFor();
  const after=await save();
  assert.equal(after.daily,today);
  assert.equal(after.gold,profile.gold+200);
  assert.deepEqual(after.equipment,profile.equipment);
  assert.deepEqual(after.saga.box['daily-gifts'].days,[last,today]);
  // The copy remains older. Reload must keep the newer local claim.
  await page.reload();
  await page.getByRole('button',{name:'Награды',exact:true}).tap();
  await page.getByRole('button',{name:'Сегодня уже получено',exact:true}).waitFor();
  assert.equal((await save()).gold,after.gold);
 }finally{await page.close()}
}
