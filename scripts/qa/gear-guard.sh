set -eu
box="gear-pg-$$"
docker run --network none --name "$box" -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
trap 'docker rm -f "$box" >/dev/null' EXIT
until docker exec "$box" pg_isready -h 127.0.0.1 -U postgres -q; do sleep 1; done
export PGBOX="$box"
NODE_TEST_CONTEXT=fixture node --import tsx --input-type=module <<'JS'
import {execFileSync,execFile} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const sql=input=>execFileSync('docker',['exec','-i',process.env.PGBOX,'psql','-U','postgres','-AtXq','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',stdio:'pipe'});
import {readdirSync} from 'node:fs';
import {installHeadless} from './scripts/sim/bot.ts';
import {freshPlayer,grantMaterial,useGame,exportSave,parseSave} from './src/core/store.ts';
import {forgePart,selectSet} from './src/saga/hunt.ts';
import {heroIds} from './src/saga/heroSets.ts';
import {noteLairWin} from './src/saga/lair.ts';
import {miniIds} from './src/data/catalog.ts';
import {issueVvrSession} from './supabase/functions/_shared/vvr-identity.ts';
sql('create role anon; create role authenticated; create role service_role;');
const dir='supabase/migrations/';
sql(readdirSync(dir).filter(f=>f.endsWith('.sql')).sort().map(f=>'begin;\n'+readFileSync(dir+f,'utf8')+'\ncommit;').join('\n'));
sql(readFileSync('tests/pg/w066-personal-gear.sql','utf8'));
const player=sql("select public.vvr_resolve_player('71661','Gear fixture')").trim();
const other=sql("select public.vvr_resolve_player('71662','Other fixture')").trim();
assert.equal(sql("select has_function_privilege('service_role','vvr.seal_gear_snapshot(uuid,integer,uuid,text)','execute') or has_table_privilege('service_role','vvr.personal_gear_guard','UPDATE')").trim(),'f');
const key=crypto.randomUUID();
let handler;
const env={SUPABASE_URL:'http://localhost',SUPABASE_SERVICE_ROLE_KEY:'fixture',VVR_SESSION_SECRET:key,TELEGRAM_BOT_TOKEN:'test-fixture'};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
globalThis.fetch=async(url,{body})=>{
 const rpc=url.split('/').pop();
 assert.match(url,/^http:\/\/localhost\/rest\/v1\/rpc\/vvr_snapshot_(read|store|store_guarded)$/);
 const args=Object.entries(JSON.parse(body)).map(([k,v])=>k+'=>'+q(v));
 try{return Response.json(JSON.parse(sql('set role service_role; select to_json(public.'+rpc+'('+args.join(',')+'))')))}
 catch(e){
  if(/personal_gear_legacy_writer|personal_gear_changed|personal_gear_unverified|snapshot_revision_conflict/.test(e.stderr))return Response.json({code:'23505'},{status:409});
  if(/invalid_personal/.test(e.stderr))return Response.json({code:'22023'},{status:400});
  throw e;
 }
};
await import('./supabase/functions/vvr-community/index.ts');
const token=async(id,ago)=>issueVvrSession(id,key,Date.now()-ago);
const a=await token(player,5000),b=await token(player,3000),foreign=await token(other,1000);
async function send(auth,body,status=200){
 const r=await handler(new Request('http://localhost/backup',{method:'POST',headers:{authorization:'Bearer '+auth},body:JSON.stringify(body)}));
 assert.equal(r.status,status,JSON.stringify(await r.clone().json()));return r.json();
}
const write=(expected,raw)=>({expected,requestId:crypto.randomUUID(),raw});
const seal=(revision,raw)=>+sql('select vvr.seal_gear_snapshot('+q(player)+','+revision+',gen_random_uuid(),'+q(raw)+')');
installHeadless();
const p=freshPlayer();p.bosses=60;p.stage=61;p.level=30;p.gold=100000;
grantMaterial(p,'ice',18);
for(let i=0;i<12;i++)noteLairWin(p,miniIds[i%3]);
useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
const old=exportSave();
import {applyVerifiedGear} from './server/gear/verified.ts';
const verified=async(before,action,revision,save=false)=>{
 const request=crypto.randomUUID();
 const event={owner:player,request,revision,before,action};
 const tx={lockVerifiedEvent:async()=>event,consumeAndSeal:async(e,raw)=>{
  const next=JSON.parse(raw),client=JSON.parse(exportSave());
  for(const k of ['inventory','equipment','pendingLoot','gold'])assert.deepEqual(next[k],client[k]);
  assert.deepEqual(next.saga.box.hunt,client.saga.box.hunt);
  assert.equal(next.saga.n['mat:ice'],client.saga.n['mat:ice']);
  if(!save)return 0;
  return +sql('select vvr.seal_gear_snapshot('+q(player)+','+revision+','+q(request)+','+q(raw)+')');
 }};
 await assert.rejects(applyVerifiedGear(tx,other,request,revision),/unverified_event/);
 await assert.rejects(applyVerifiedGear(tx,player,request,revision+1),/unverified_event/);
 return applyVerifiedGear(tx,player,request,revision);
};
assert.equal(await send(a,write(0,old)),1);
for(const id of heroIds){
 assert.ok(selectSet(id));
 for(let i=0;i<6;i++){
  const before=JSON.parse(exportSave()),action={kind:'forge',set:id,index:i};
  assert.ok(forgePart(id,i));
  await verified(before,action,1);
  await assert.rejects(verified(JSON.parse(exportSave()),action,1),/insufficient_progress/);
 }
}
const g=useGame.getState;
g().equip('sun-boots');
const plain=exportSave();
await send(a,write(1,plain),409);
assert.equal(seal(1,plain),2);
g().upgrade('boots');
const good=exportSave(),hero=JSON.parse(good);
assert.equal(hero.equipment.boots.upgrade,1);
const upgrade={kind:'upgrade',slot:'boots',id:'sun-boots',rank:0};
await assert.rejects(verified({...JSON.parse(plain),gold:0},upgrade,2),/insufficient_gold/);
await assert.rejects(verified(hero,upgrade,2),/wrong_item/);
assert.equal(await verified(JSON.parse(plain),upgrade,2,true),3);
await assert.rejects(verified(JSON.parse(plain),upgrade,2,true),/snapshot_revision_conflict/);
assert.throws(()=>seal(3,plain),/personal_gear_regression/);
await send(foreign,write(0,good),409);
await send(b,write(2,old),409);
await send(b,write(3,old),409);
await send(b,write(3,plain),409);
for(const mutate of [
 x=>delete x.equipment.boots,
 x=>x.inventory.push(x.equipment.boots),
 x=>x.saga.box.hunt.made.pop()
]){
 const broken=structuredClone(hero);mutate(broken);await send(b,write(3,JSON.stringify(broken)),400);
}
const fake=structuredClone(hero);fake.equipment.boots.attack++;await send(a,write(3,JSON.stringify(fake)),409);
g().unequip('boots');
const latest=exportSave(),request={...write(3,latest),gearVersion:1};
await send(b,write(3,latest),409); // even an intact copy from an old writer
await send(b,{...write(3,plain),gearVersion:1},409);
await send(b,{...write(3,JSON.stringify(fake)),gearVersion:1},409);
const overflow=JSON.parse(latest);
overflow.saga.box.padding=Array(300).fill('x'.repeat(390));
await send(b,{...write(3,JSON.stringify(overflow)),gearVersion:1},400);
assert.equal(await send(a,request),4);
assert.equal(await send(b,request),4);
await send(b,write(4,old),409);
const c=await token(player,100);
const recovery=await send(c,{previous:false});
assert.equal(recovery.raw,latest);assert.equal(recovery.revision,4);
assert.deepEqual(JSON.parse((await send(c,{previous:true})).raw).equipment,hero.equipment);
const restored=parseSave(recovery.raw,true);
assert.equal(restored.inventory.find(x=>x.id==='sun-boots').upgrade,1);
assert.equal(restored.saga.box.hunt.made.length,18);
assert.equal(restored.gold,hero.gold);
assert.equal(restored.bosses,hero.bosses);
// Two independent PostgreSQL connections. The old writer cannot win even
// with the current revision. The only published image remains the guarded one.
const concurrent=statement=>new Promise((resolve,reject)=>{
 const proc=execFile('docker',['exec','-i',process.env.PGBOX,'psql','-U','postgres','-AtXq','-v','ON_ERROR_STOP=1'],
  (err,out,stderr)=>err?reject(new Error(stderr)):resolve(out.trim()));
 proc.stdin.end('set role service_role; '+statement);
});
const change=JSON.parse(latest);
change.sound=!change.sound;
const next=JSON.stringify(change);
const [guarded,legacy]=await Promise.allSettled([
 concurrent('select public.vvr_snapshot_store_guarded('+q(player)+',4,gen_random_uuid(),'+q(next)+')'),
 concurrent('select public.vvr_snapshot_store('+q(player)+',4,gen_random_uuid(),'+q(old)+')')
]);
assert.deepEqual(guarded,{status:'fulfilled',value:'5'});
assert.equal(legacy.status,'rejected');
assert.match(legacy.reason.message,/personal_gear_legacy_writer|snapshot_revision_conflict/);
await send(b,write(5,old),409);
assert.equal((await send(c,{previous:false})).raw,next);
assert.equal((await send(c,{previous:true})).raw,latest);
if(process.env.RECOVERY_UI==='1')await (await import('./scripts/qa/gear-recovery.mjs')).recoverInBrowser(c,handler,next,old);
console.log('PASS PG17 + Edge /backup: 18 forged, upgrade, other owner, stale and refreshed legacy, forgery, duplicates, retry, exact recovery');
JS
