// Only called by gear-guard.sh against a local, flag-off candidate and scratch PG17.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
export async function recoverInBrowser(token,handler,raw,old){
 const key='lootborn-codex-v1:telegram:71661';
 const damaged=JSON.parse(raw);
 damaged.inventory=damaged.inventory.filter(i=>i.id!=='sun-boots');
 const broken=JSON.stringify(damaged);
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:18813/')?route.continue():route.abort());
  let refused=0;
  const endpoint='http://127.0.0.1:18792/functions/v1/vvr-community';
  await page.route(endpoint+'**',async route=>{
   const req=route.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(req.url()===endpoint+'/backup'){
    const response=await handler(new Request('http://localhost/backup',{method:'POST',headers:{authorization:req.headers().authorization},body:req.postData()}));
    if(response.status===409)refused++;
    return route.fulfill({status:response.status,headers,json:await response.json()});
   }
   if(req.postDataJSON()?.action==='login')return route.fulfill({headers,json:{token}});
   return route.fulfill({status:503,headers});
  });
  await page.addInitScript(({key,broken})=>{
   localStorage.setItem('vvr-lang','ru');
   if(!localStorage.getItem(key))localStorage.setItem(key,broken);
   window.Telegram={WebApp:{initData:new URLSearchParams({user:JSON.stringify({id:71661,first_name:'Fixture'})}).toString(),ready(){},expand(){}}};
  },{key,broken});
  await page.goto('http://127.0.0.1:18813/');
  const tap=name=>page.getByRole('button',{name,exact:true}).tap();
  await tap('Открыть импорт и резервную копию');
  await tap('Открыть облачную копию');
  await page.getByRole('button',{name:'Восстановить этот прогресс'}).waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),broken);
  if(process.env.OUT)await page.screenshot({path:process.env.OUT+'/recovery.png'});
  await tap('Восстановить этот прогресс');
  await page.waitForFunction(k=>localStorage.getItem(k+':before-import')!==null,key);
  await page.reload();await page.locator('button.central').waitFor();
  const [restored,original]=await page.evaluate(k=>[JSON.parse(localStorage.getItem(k)),localStorage.getItem(k+':before-import')],key);
  assert.equal(original,broken);
  assert.equal(restored.saga.box.hunt.made.length,18);
  assert.deepEqual(restored.inventory,JSON.parse(raw).inventory);
  for(const field of ['gold','gems','bosses','kills'])assert.equal(restored[field],damaged[field]);
  assert.equal(await page.locator('[data-panel=recovery]').count(),0);
  // Restore over a valid pre-gear save. Its automatic backup must fail visibly.
  await page.evaluate(({key,old})=>{localStorage.setItem(key,old);localStorage.removeItem(key+':before-import')},{key,old});
  await page.reload();
  const menu=async()=>{
   await tap('Меню');await tap('Сохранение и восстановление');
  };
  await menu();await tap('Открыть облачную копию');await tap('Восстановить этот прогресс');
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).saga?.box?.hunt?.made?.length===18,key);
  await page.getByText(/Серверная копия не обновлена/).first().waitFor();
  assert.ok(refused>0);
  if(!await page.locator('[data-panel=save-tools]').count())await menu();
  await page.locator('[data-backup-warning]').waitFor();
  if(process.env.OUT)await page.screenshot({path:process.env.OUT+'/refused.png'});
  console.log('PASS rejected automatic backup warning');
  console.log('PASS disabled release, manual recovery through /backup, original retained, no extra resources');
 }finally{await browser.close()}
}
