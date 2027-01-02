#!/usr/bin/env bash
set -euo pipefail
container="vvr-w066-qa-$$"
results=$(mktemp -d)
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf "$results"
}
trap cleanup EXIT
docker run --rm -d --name "$container" --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
# The image's temporary initialization server listens on a Unix socket only.
ready=false
for attempt in $(seq 1 40); do
  if docker exec "$container" pg_isready -q -h 127.0.0.1; then ready=true; break; fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  docker logs "$container" >&2
  exit 1
fi
pg() { docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres "$@"; }
pg -c 'create role anon; create role authenticated; create role service_role;'
for file in supabase/migrations/*.sql; do pg -1 < "$file"; done
export PGBOX="$container"
node --import tsx --input-type=module <<'JS'
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const sql=input=>execFileSync('docker',['exec','-i',process.env.PGBOX,'psql','-U','postgres','-AtXq','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8'});
const key=crypto.randomUUID();
let handler;
const env={VVR_WEB_ORIGIN:'http://127.0.0.1:18791',SUPABASE_URL:'http://localhost',SUPABASE_SERVICE_ROLE_KEY:'fixture',VVR_SESSION_SECRET:key,TELEGRAM_BOT_TOKEN:'test-fixture'};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
import {createHmac} from 'node:crypto';
import {victoryInvite} from './src/community/victoryInvite.ts';
globalThis.fetch=async(url,{body})=>{
 const rpc=url.split('/').pop();
 assert.match(url,/^http:\/\/localhost\/rest\/v1\/rpc\/vvr_\w+$/);
 const args=Object.entries(JSON.parse(body)).map(([k,v])=>{
  assert.match(k,/^p_\w+$/);
  return k+'=> '+(v===null?'null':"'"+(typeof v==='string'?v:JSON.stringify(v)).replaceAll("'","''")+"'");
 });
 return Response.json(JSON.parse(sql('set role service_role;select to_json(public.'+rpc+'('+args.join(',')+'))')));
};
await import('./supabase/functions/vvr-community/index.ts');
async function call(action,body,token='',status=200){
 const r=await handler(new Request('http://localhost',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({action,body})}));
 const reply=await r.json();
 assert.equal(r.status,status,reply.error);
 return reply;
}
const signed=(id,start='',invalid=false)=>{
 const data=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'Fixture'})});
 if(start)data.set('start_param',start);
 data.sort();
 const key=createHmac('sha256','WebAppData').update(env.TELEGRAM_BOT_TOKEN).digest();
 data.set('hash',createHmac('sha256',key).update([...data].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
 if(invalid)data.set('start_param','src_fake');
 return String(data);
};
const login=async(id,start='',invalid=false)=>(await call('login',{initData:signed(id,start,invalid)},'',invalid?401:200)).token;
const token=await login(82001),read=()=>call('referrals',{},token);
const {startParam}=await read();
const ref=new URL(victoryInvite(token,startParam)).searchParams.get('startapp');
await login(82001,ref);
await login(82002);await login(82002,ref);
await login(82003,ref,true);
assert.equal((await read()).brotherhood.invited,0);
await login(82003,ref);await login(82003,ref);
assert.equal((await read()).brotherhood.invited,1);
assert.equal(+sql('select count(*) from vvr.referrals'),1);
assert.equal(+sql('select count(*) from vvr.brotherhood_awards'),0);
console.log('PASS signed Edge handler, PG17, self/existing/tampered/reload, 1 referral, no awards');
if(process.env.RECIPIENT==='1'){
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  await context.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:18791/')?r.continue():r.abort());
  const endpoint='http://127.0.0.1:18792/functions/v1/vvr-community';
  let battle;
  await context.route(endpoint,async r=>{
   const req=r.request(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization'};
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   const {action,body}=req.postDataJSON();
   if(!['login','referrals','track'].includes(action))return r.fulfill({status:503,headers});
   const response=await handler(new Request('http://localhost',{method:'POST',body:req.postData(),headers:req.headers()}));
   assert.equal(response.status,200,action);
   if(action==='track'&&body.events.some(e=>e.kind==='battle')){
    battle=body;await call('track',body,req.headers().authorization.slice(7));
   }
   await r.fulfill({headers,json:await response.json()});
  });
  const link=victoryInvite(token,startParam);
  assert.equal(link,'https://t.me/VikingRomeGame?startapp='+startParam);
  await context.addInitScript(initData=>{
   window.Telegram={WebApp:{initData,ready(){},expand(){}}};
   localStorage.setItem('vvr-lang','ru');
  },signed(82004,new URL(link).searchParams.get('startapp')));
  const page=await context.newPage();
  await page.goto('http://127.0.0.1:18791/');
  await page.locator('[data-panel=invite]').waitFor();
  await page.locator('[data-first-march]').tap();
  await page.locator('button.central').waitFor();
  // Use the shipped first-fight rules. No scripted battle start.
  await page.locator('button.central[aria-pressed=true]').waitFor();
  const until=Date.now()+120000;
  while(!battle&&Date.now()<until)await page.waitForTimeout(500);
  assert.ok(battle);
  const counts=sql(`select count(*) filter(where kind='enter' and data->>'first'='true' and data->>'source'='referral'),
   count(*) filter(where kind='battle' and data->>'mode'='campaign'),count(distinct session_id)
   from vvr.analytics_events where player_id=(select id from vvr.players where telegram_id='82004')`).trim();
  assert.equal(counts,'1|1|1');
  assert.equal((await read()).brotherhood.invited,2);
  assert.equal(+sql('select count(*) from vvr.brotherhood_awards'),0);
  console.log('PASS signed fixture recipient, invitation panel, campaign, replayed batch, one first entry and one first battle, no awards');
 }finally{await browser.close()}
}
JS
