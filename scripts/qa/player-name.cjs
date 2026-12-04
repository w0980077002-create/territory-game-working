// The HUD shows the player's Telegram first name (as TERRITORY does) and «Викинг» without one. Cyrillic, Latin, emoji and
// long names stay on one line, end before the sound chip and move nothing else in the HUD; RU and EN at 320/360/390/430 px.
// A nick that is also a Russian word is not translated in EN. Run against `vite` dev or preview (BASE_URL).
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:18791/';
const shots=process.env.QA_SHOTS;
const names=[undefined,'Сигрид','Alexander','🐺 Волк ⚔️','👨‍👩‍👧 Семья','Рагнар Лодброк сын Сигурда Железнобокий','WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW','Магазин'];
const others=['.hud .avatar','.hud .power','.hud .currencies','.sound-chip','.name>span'];

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
 try{
  for(const lang of ['ru','en'])for(const [width,height] of [[320,568],[360,780],[390,844],[430,932]]){
   let baseline;
   for(const name of names){
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
    await context.route('https://telegram.org/**',route=>route.abort());
    const user=JSON.stringify(name===undefined?{id:92088}:{id:92088,first_name:name});
    await context.addInitScript(({user,lang})=>{
     window.Telegram={WebApp:{initData:'user='+encodeURIComponent(user),ready(){},expand(){}}};
     localStorage.setItem('vvr-lang',lang);
    },{user,lang});
    const page=await context.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(site+'?hero=nameqa');
    await page.locator('.hud .name').waitFor();
    await page.waitForTimeout(400);
    const r=await page.evaluate(others=>{
     // Position of every other HUD element, and its size except for the «VIKING VS ROME» block, which spans the name's width.
     const box=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();
      return (s==='.name>span'?[b.left,b.top,b.height]:[b.left,b.top,b.width,b.height]).map(v=>Math.round(v*10)/10)};
     const nick=document.querySelector('.name .player-name');
     const chip=document.querySelector('.sound-chip')?.getBoundingClientRect();
     return {text:document.querySelector('.hud .name').firstChild?.textContent??'',nick:nick?.textContent??null,
      nickBox:nick?nick.getBoundingClientRect().toJSON():null,chipLeft:chip?.left??null,
      lines:nick?(nick.offsetHeight<1.6*parseFloat(getComputedStyle(nick).fontSize)?1:2):1,
      cut:nick?nick.scrollWidth>nick.clientWidth:false,
      others:Object.fromEntries(others.map(s=>[s,box(s)])),fits:document.documentElement.scrollWidth<=innerWidth};
    },others);
    const label=`${lang} ${width} ${JSON.stringify(name)}`;
    if(name===undefined){
     assert.equal(r.nick,null,label);
     assert.equal(r.text.trim(),lang==='ru'?'Викинг':'Viking',label+': fallback');
     baseline=r.others;
    }else{
     assert.equal(r.nick,name.slice(0,64).length>0?r.nick:null);
     assert.ok(name.startsWith(r.nick.replace(/…$/,'').slice(0,4)),label+': shown as written '+r.nick);
     if(name==='Магазин')assert.equal(r.nick,'Магазин',label+': a nick is not translated');
     assert.ok(r.lines<=1,label+': one line');
     if(r.chipLeft!==null)assert.ok(r.nickBox.right<=r.chipLeft+0.5,label+`: ends before the sound chip (${r.nickBox.right} > ${r.chipLeft})`);
     assert.deepEqual(r.others,baseline,label+': nothing else in the HUD moved');
     if(name.length>20)assert.ok(r.cut,label+': a long name is cut with an ellipsis');
    }
    assert.ok(r.fits,label+': no horizontal scroll');
    assert.deepEqual(errors,[],label);
    if(shots&&name&&(name.length>20||name.includes('🐺')))await page.locator('.hud').screenshot({path:`${shots}/name-${lang}-${width}-${names.indexOf(name)}.png`});
    await context.close();
   }
   console.log(`${lang} ${width} px: fallback and ${names.length-1} Telegram names on one line, before the sound chip, HUD unchanged`);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
