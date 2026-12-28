set -eu
box="gear-pg-$$"
docker run --network none --name "$box" -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
trap 'docker rm -f "$box" >/dev/null' EXIT
until docker exec "$box" pg_isready -h 127.0.0.1 -U postgres -q; do sleep 1; done
export PGBOX="$box"
node --import tsx --input-type=module <<'JS'
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const sql=input=>execFileSync('docker',['exec','-i',process.env.PGBOX,'psql','-U','postgres','-AtXq','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8'});
sql(readFileSync('scripts/qa/gear3-arena-pg.sql','utf8').split('\\ir')[0].replace('begin;','')+readFileSync('supabase/migrations/20261227010000_vvr_arena_gear.sql','utf8'));
const key=crypto.randomUUID(),player='00000000-0000-4000-8000-000000000001';
let handler;
const env={SUPABASE_URL:'http://localhost',SUPABASE_SERVICE_ROLE_KEY:'fixture',VVR_SESSION_SECRET:key,TELEGRAM_BOT_TOKEN:'test-fixture'};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
globalThis.fetch=async(url,{body})=>{
 assert.equal(url,'http://localhost/rest/v1/rpc/vvr_stage_arena_gear');
 const {p_player,p_snapshot}=JSON.parse(body);
 assert.equal(p_player,player);
 return Response.json(sql("select public.vvr_stage_arena_gear('"+player+"','"+JSON.stringify(p_snapshot).replaceAll("'","''")+"')").trim());
};
await import('./supabase/functions/vvr-community/index.ts');
const {issueVvrSession}=await import('./supabase/functions/_shared/vvr-identity.ts');
const send=(token,level)=>handler(new Request('http://localhost/arena-loadout',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({snapshot:{version:1,level,saga:{box:{hunt:{made:['sun-boots']}}}}})}));
const before=sql('select * from vvr.solo_snapshots order by revision');
assert.equal((await send('none',36)).status,401);
const a=await issueVvrSession(player,key,Date.now()-2000),b=await issueVvrSession(player,key,Date.now()-1000);
const get=async(token,n)=>{let r=await send(token,n);assert.equal(r.status,200);return r.json()};
const [x,y]=await Promise.all([get(a,36),get(b,80)]);
assert.notEqual(x,y);assert.equal(await get(a,36),x);
for(const [id,lv] of [[x,36],[y,80]])assert.equal(+sql("select public.vvr_arena_gear('fixture','1001','"+id+"')->>'level'"),lv);
assert.equal(sql('select * from vvr.solo_snapshots order by revision'),before);
console.log('PASS local Edge handler + PG17 two sessions, unauthorized, idempotence and unchanged recovery');
JS
