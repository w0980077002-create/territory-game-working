import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlaygamaProgress,decodeProgress,readProgressResult,PLAYGAMA_TEST_PROGRESS_KEY} from '../src/platform/playgamaProgress.ts';
const raw=(kills:number)=>JSON.stringify({kills});
const valid=(value:string)=>{try{return Number.isInteger(JSON.parse(value).kills)}catch{return false}};
const encode=(player:string|null,language:'en'|'ru'|null=null)=>JSON.stringify({version:1,player,language});
function fake(initial:string|null=null){
 let stored=initial;const writes:string[]=[];
 return {writes,get stored(){return stored},change(value:string|null){stored=value},sdk:{
  async get(keys:string[],tryParseJson?:boolean){assert.deepEqual(keys,[PLAYGAMA_TEST_PROGRESS_KEY]);assert.equal(tryParseJson,false,'disable automatic JSON parsing');return [stored]},
  async set(keys:string[],values:string[]){assert.deepEqual(keys,[PLAYGAMA_TEST_PROGRESS_KEY]);writes.push(values[0]);stored=values[0]}
 }};
}
test('restore exact snapshot, stage RAM only, confirm latest player/settings via SDK readback',async()=>{
 const initial=encode(raw(4),'ru'),f=fake(initial),c=createPlaygamaProgress(f.sdk,initial,{delayMs:5000});
 assert.equal(c.getPlayer(),raw(4));assert.equal(c.getLanguage(),'ru');
 assert.throws(()=>c.stagePlayer(raw(5)),/locked/);
 assert.equal(c.activate(valid),true);c.stagePlayer(raw(5));c.stagePlayer(raw(6));c.stageLanguage('en');
 assert.equal(c.status().confirmedKills,4);assert.equal(c.status().pending,true);assert.equal(f.writes.length,0);
 assert.equal(await c.flush(),true);assert.equal(f.writes.length,1);assert.equal(f.stored,encode(raw(6),'en'));
 assert.equal(c.status().confirmedKills,6);assert.equal(c.status().pending,false);assert.equal(c.status().phase,'saved');
});
test('stale snapshot is never overwritten',async()=>{
 const f=fake(encode(raw(3))),c=createPlaygamaProgress(f.sdk,f.stored,{delayMs:5000});
 assert.ok(c.activate(valid));f.change(encode(raw(42)));c.stagePlayer(raw(4));
 assert.equal(await c.flush(),false);assert.equal(c.status().phase,'conflict');assert.equal(f.writes.length,0);
 assert.equal(f.stored,encode(raw(42)));assert.throws(()=>c.stagePlayer(raw(5)),/locked/);
});
test('two settled rejections and unequal successful readback fail closed',async()=>{
 const f=fake();let attempts=0;const c=createPlaygamaProgress({...f.sdk,async set(){attempts++;throw Error('network')}},null,{delayMs:5000,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(8));assert.equal(await c.flush(),false);assert.equal(c.status().confirmedWrites,0);assert.equal(c.status().phase,'failed');assert.equal(await c.flush(),false);assert.equal(attempts,2);
 const g=fake(),d=createPlaygamaProgress({...g.sdk,async set(){/* provider reports success but does not store */}},null,{delayMs:5000});
 assert.ok(d.activate(valid));d.stagePlayer(raw(9));assert.equal(await d.flush(),false);assert.equal(d.status().phase,'conflict');assert.equal(d.status().confirmedWrites,0);
});
test('serialize in-flight writes and preserve newer draft',async()=>{
 const f=fake();let release!:()=>void,entered!:()=>void;const started=new Promise<void>(r=>{entered=r}),wait=new Promise<void>(r=>{release=r});
 const c=createPlaygamaProgress({...f.sdk,async set(k,v){if(f.writes.length===0){entered();await wait}await f.sdk.set(k,v)}},null,{delayMs:5000});
 assert.ok(c.activate(valid));c.stagePlayer(raw(1));const pending=c.flush();await started;
 c.stagePlayer(raw(2));assert.equal(c.status().confirmedKills,0);assert.strictEqual(c.flush(),pending);release();
 assert.equal(await pending,true);assert.deepEqual(f.writes,[encode(raw(1)),encode(raw(2))]);assert.equal(c.status().confirmedKills,2);
});
test('malformed results, oversized/malformed envelope and invalid player fail closed',()=>{
 assert.throws(()=>readProgressResult([]));assert.throws(()=>readProgressResult([undefined]));assert.throws(()=>decodeProgress(''));assert.throws(()=>decodeProgress('{}'));assert.throws(()=>decodeProgress(encode(raw(1)),8));
 const f=fake(encode('{}')),c=createPlaygamaProgress(f.sdk,f.stored);assert.equal(c.activate(valid),false);assert.equal(c.status().phase,'failed');assert.equal(f.writes.length,0);
});
test('timeout quarantines potentially committed request',async()=>{
 const f=fake();let attempts=0;const c=createPlaygamaProgress({...f.sdk,async set(){attempts++;return new Promise(()=>{})}},null,{delayMs:5000,timeoutMs:15,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(1));assert.equal(await c.flush(),false);assert.equal(c.status().phase,'failed');assert.equal(c.status().confirmedWrites,0);assert.equal(await c.flush(),false);assert.equal(attempts,1);
});

test('transient preflight and readback transport errors recover without another write',async()=>{
 const f=fake();let reads=0;const c=createPlaygamaProgress({...f.sdk,async get(k,p){reads++;if(reads===1||reads===3)throw Error('network');return f.sdk.get(k,p)}},null,{delayMs:5000,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(8));assert.equal(await c.flush(),true);assert.equal(reads,4);assert.deepEqual(f.writes,[encode(raw(8))]);assert.equal(c.status().confirmedKills,8);
});
test('settled rejection retries once only after exact old readback',async()=>{
 const initial=encode(raw(3)),f=fake(initial);let attempts=0;const c=createPlaygamaProgress({...f.sdk,async set(k,v){attempts++;if(attempts===1)return false;return f.sdk.set(k,v)}},initial,{delayMs:5000,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(8));assert.equal(await c.flush(),true);assert.equal(attempts,2);assert.deepEqual(f.writes,[encode(raw(8))]);assert.equal(c.status().confirmedWrites,1);
});
test('settled error after commit confirms exact readback without another mutation',async()=>{
 const f=fake();let attempts=0;const c=createPlaygamaProgress({...f.sdk,async set(k,v){attempts++;await f.sdk.set(k,v);throw Error('lost acknowledgement')}},null,{delayMs:5000,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(8));assert.equal(await c.flush(),true);assert.equal(attempts,1);assert.equal(f.stored,encode(raw(8)));assert.equal(c.status().confirmedWrites,1);
});
test('other writer during rejection and retry is preserved',async()=>{
 const initial=encode(raw(3)),other=encode(raw(42)),f=fake(initial);let attempts=0;
 const c=createPlaygamaProgress({...f.sdk,async set(){attempts++;f.change(other);throw Error('network')}},initial,{delayMs:5000,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(4));assert.equal(await c.flush(),false);assert.equal(c.status().phase,'conflict');assert.equal(attempts,1);assert.equal(f.stored,other);
});
test('slow mutation that settles during grace confirms same request before newer draft',async()=>{
 const f=fake();let attempts=0,entered!:()=>void;const started=new Promise<void>(r=>{entered=r});
 const c=createPlaygamaProgress({...f.sdk,async set(k,v){attempts++;if(attempts===1){entered();await new Promise<void>(r=>setTimeout(r,35))}await f.sdk.set(k,v)}},null,{delayMs:5000,timeoutMs:25,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(1));const pending=c.flush();await started;c.stagePlayer(raw(2));
 assert.equal(await pending,true);assert.equal(attempts,2);assert.deepEqual(f.writes,[encode(raw(1)),encode(raw(2))]);assert.equal(c.status().confirmedKills,2);
});
test('malformed readback is not treated as retryable transport failure',async()=>{
 const f=fake();let reads=0;const c=createPlaygamaProgress({...f.sdk,async get(k,p){reads++;if(reads===2)return [];return f.sdk.get(k,p)}},null,{delayMs:5000,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(8));assert.equal(await c.flush(),false);assert.equal(reads,2);assert.equal(f.writes.length,1);assert.equal(c.status().phase,'failed');assert.equal(c.status().confirmedWrites,0);
});
test('re-read before retry catches a new external copy after old readback',async()=>{
 const initial=encode(raw(3)),other=encode(raw(42)),f=fake(initial);let attempts=0,reads=0;
 const c=createPlaygamaProgress({...f.sdk,async set(){attempts++;return false},async get(k,p){reads++;if(reads===3)f.change(other);return f.sdk.get(k,p)}},initial,{delayMs:5000,retryDelayMs:0});
 assert.ok(c.activate(valid));c.stagePlayer(raw(4));assert.equal(await c.flush(),false);assert.equal(c.status().phase,'conflict');assert.equal(reads,3);assert.equal(attempts,1);assert.equal(f.stored,other);
});
