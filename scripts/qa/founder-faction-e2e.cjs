// Started by founder-faction-e2e.sh. Nothing between the game and the database is faked except Telegram itself.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto'),{execFileSync}=require('node:child_process'),{readFileSync}=require('node:fs');
const site='http://127.0.0.1:18791/',out=process.env.OUT;
const sql=q=>execFileSync('psql',['-XqAt','-v','ON_ERROR_STOP=1','-U','postgres','-c',q],{encoding:'utf8'}).trim();
const signed=(id,name)=>{const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:name})});p.sort();
 const key=createHmac('sha256','WebAppData').update(process.env.TELEGRAM_BOT_TOKEN).digest();
 p.set('hash',createHmac('sha256',key).update([...p].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString()};
const key=id=>'lootborn-codex-v1:telegram:'+id;
async function open(browser,id,lang,width,height,hero){
 // The save the game itself writes for a new account, one wave before the first boss.
 const seed={...JSON.parse(readFileSync('.tmp/qa/fixtures.json','utf8')).find(p=>p.stage===1),heroClass:hero,wave:5,sound:false,reducedMotion:true};
 const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:out?2:1}),errors=[];
 await context.route('https://telegram.org/**',r=>r.abort());
 await context.addInitScript(({initData,lang,key,seed})=>{localStorage.setItem('vvr-lang',lang);if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(seed));window.Telegram={WebApp:{initData,ready(){},expand(){}}}},{initData:signed(id,'Гость'+id),lang,key:key(id),seed});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(site);await page.locator('.hud').waitFor();
 return {context,page,errors};
}
const player=id=>`(select id from vvr.players where telegram_id='${id}')`;
/** An ordinary first fight from a new account to the first boss, as the player sees it. */
async function firstVictory(browser,[id,hero,lang,width,height]){
 const {context,page,errors}=await open(browser,id,lang,width,height,hero);
 const save=()=>page.evaluate(k=>{const p=JSON.parse(localStorage.getItem(k));return [p.stage,p.gems,p.claimed.length]},key(id));
 try{
  const replies=[];page.on('response',async r=>{if(r.url().includes('/vvr-campaign')&&r.request().method()==='POST'){const j=await r.json().catch(()=>null);replies.push([r.request().postDataJSON()?.action,j])}});
  assert.equal(await page.locator('.founder-title').count(),0);
  await page.locator('button.central').tap();
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).stage>=2,key(id),{timeout:60000});const won=Date.now();
  await page.locator('.founder-title').waitFor({timeout:45000});const seconds=(Date.now()-won)/1000;
  const last=replies.filter(([a])=>a==='replay').at(-1);assert.equal(last[1].status,'verified');assert.equal(last[1].first1000.founder,true,'the title comes with the victory reply');
  assert.equal(sql(`select count(*) from vvr.founders_1000_titles where player_id=${player(id)}`),'1');
  if(out)await page.screenshot({path:`${out}/founder-${lang}-${width}.png`});
  const before=await save();await page.reload();await page.locator('.founder-title').waitFor();assert.deepEqual(await save(),before);
  assert.deepEqual(errors,[]);console.log(`${hero} ${lang} ${width} px: Founder ${seconds.toFixed(1)} s after the victory, one title, same save after reload`);
 }finally{await context.close()}
}
/** The weekly battle of factions of confirmed players: hidden while closed, one final choice, one point each. */
async function rankings(page,lang){
 await page.getByRole('button',{name:lang==='en'?'Menu':'Меню',exact:true}).tap();await page.getByRole('button',{name:lang==='en'?'Rankings':'Рейтинги',exact:true}).tap();
}
async function factions(browser,[id,hero,lang,width,height],side,score){
 const {context,page,errors}=await open(browser,id,lang,width,height,hero),card=page.locator('.faction-week'),names=lang==='en'?{viking:'Vikings',rome:'Rome'}:{viking:'Викинги',rome:'Рим'};
 const refresh=()=>page.getByRole('button',{name:lang==='en'?'Refresh':'Обновить',exact:true}).tap(),numbers=()=>card.locator('.faction-score strong').allInnerTexts();
 try{
  sql("update vvr.network_features set enabled=false where name='faction_week'");
  const answered=page.waitForResponse(r=>r.request().method()==='POST'&&r.request().postDataJSON()?.action==='faction_week');
  await rankings(page,lang);assert.deepEqual(await (await answered).json(),{enabled:false});assert.equal(await card.count(),0,'closed: nothing on the screen');
  sql("update vvr.network_features set enabled=true where name='faction_week'");await refresh();await card.waitFor();
  await card.getByRole('button',{name:names[side],exact:true}).tap();await card.getByRole('button',{name:(lang==='en'?'Confirm: ':'Подтвердить: ')+names[side]}).tap();
  await card.getByText(lang==='en'?'Your point is counted.':'Твой вклад засчитан.').waitFor();assert.deepEqual(await numbers(),score);
  if(out)await card.screenshot({path:`${out}/faction-${lang}-${width}.png`});
  await page.reload();await page.locator('.hud').waitFor();await rankings(page,lang);await card.waitFor();assert.deepEqual(await numbers(),score);assert.equal(await card.getByRole('button').count(),0,'the choice is final');
  const other=side==='viking'?'rome':'viking';
  assert.equal(sql(`select public.vvr_faction_week(${player(id)},'${other}',to_char(date_trunc('week',now() at time zone 'UTC'),'YYYY-MM-DD'))->>'selection'`),'locked');
  // The result of last week, once somebody has scored in it.
  sql(`insert into vvr.faction_week_choices(week_start,player_id,faction) values(date_trunc('week',now() at time zone 'UTC')::date-7,${player(7100003)},'rome') on conflict do nothing;update vvr.campaign_boss_attempts set verified_at=now()-interval '7 days' where player_id=${player(7100003)}`);
  await refresh();await card.locator('.faction-last').waitFor();assert.match(await card.locator('.faction-last').innerText(),lang==='en'?/Rome won · 0 : 1/:/победил Рим · 0 : 1/);
  if(lang==='en')assert.doesNotMatch(await card.innerText(),/[А-Яа-яЁё]/);
  if(out)await card.screenshot({path:`${out}/faction-last-${lang}-${width}.png`});
  assert.deepEqual(errors,[]);console.log(`${side} ${lang} ${width} px: hidden while closed, ${score.join(':')}, final after reload`);
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const heroes=[[7100001,'berserker','ru',320,568],[7100002,'ranger','en',390,844],[7100003,'runologist','ru',430,932]];
  await Promise.all(heroes.map(h=>firstVictory(browser,h)));
  assert.equal(sql('select string_agg(place::text,\',\' order by place) from vvr.founders_1000_titles'),'1,2,3');
  await factions(browser,heroes[0],'viking',['1','0']);await factions(browser,heroes[1],'rome',['1','1']);
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
