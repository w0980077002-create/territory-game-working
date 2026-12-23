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
test('lost/rejected write and unequal readback never count as confirmed or retry',async()=>{
 const f=fake(),c=createPlaygamaProgress({...f.sdk,async set(){throw Error('network')}},null,{delayMs:5000});
 assert.ok(c.activate(valid));c.stagePlayer(raw(8));assert.equal(await c.flush(),false);assert.equal(c.status().confirmedWrites,0);assert.equal(c.status().phase,'failed');assert.equal(await c.flush(),false);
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
 const f=fake(),c=createPlaygamaProgress({...f.sdk,async set(){return new Promise(()=>{})}},null,{delayMs:5000,timeoutMs:15});
 assert.ok(c.activate(valid));c.stagePlayer(raw(1));assert.equal(await c.flush(),false);assert.equal(c.status().phase,'failed');assert.equal(c.status().confirmedWrites,0);assert.equal(await c.flush(),false);
});
