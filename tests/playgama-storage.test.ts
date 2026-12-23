import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlaygamaStorage,PLAYGAMA_SAVE_KEY} from '../src/platform/playgamaStorage.ts';
const valid=(raw:string)=>JSON.parse(raw).version===1;
const first='{"version":1,"kills":1}',next='{"version":1,"kills":2}';
test('restore and acknowledge exact remote checkpoint before allowing writes',async()=>{
 const writes:unknown[]=[];
 const store=createPlaygamaStorage({get:async(keys)=>{assert.deepEqual(keys,[PLAYGAMA_SAVE_KEY]);return [first]},set:async(...args)=>{writes.push(args)}},valid,1000);
 assert.equal(await store.save(next),'locked');assert.deepEqual(await store.load(),{status:'found',raw:first});
 assert.equal(store.acknowledge(null),false);assert.equal(store.acknowledge(next),false);
 assert.equal(await store.save(next),'locked');assert.equal(store.acknowledge(first),true);
 assert.equal(await store.save(first),'unchanged');assert.equal(await store.save(next),'saved');
 assert.deepEqual(writes,[[[PLAYGAMA_SAVE_KEY],[next]]]);
});
test('an explicitly missing slot permits a first checkpoint, never on read error',async()=>{
 const store=createPlaygamaStorage({get:async()=>[null],set:async()=>undefined},valid,1000);
 assert.deepEqual(await store.load(),{status:'empty'});assert.equal(store.acknowledge(null),true);assert.equal(await store.save(first),'saved');
});
test('malformed/invalid/oversized remote saves remain protected',async()=>{
 for(const response of [undefined,[],[undefined],['bad'],['{"version":2}'],[first.repeat(100)]]){
  let writes=0;const s=createPlaygamaStorage({get:async()=>response,set:async()=>{writes++}},valid,1000);
  assert.deepEqual(await s.load(),{status:'damaged'});assert.equal(s.acknowledge(null),false);
  assert.equal(await s.save(first),'locked');assert.equal(writes,0);
 }
});
test('read error remains unavailable and can be retried, never treated as empty',async()=>{
 let attempts=0;const s=createPlaygamaStorage({get:async()=>{if(++attempts===1)throw Error('offline');return [first]},set:async()=>undefined},valid,1000);
 assert.deepEqual(await s.load(),{status:'unavailable'});assert.equal(await s.save(next),'locked');
 assert.deepEqual(await s.load(),{status:'found',raw:first});assert.equal(s.acknowledge(first),true);
});
test('single in-flight write; no acknowledgement of a failed or ambiguous provider write',async()=>{
 let release!:(value:boolean)=>void;
 const s=createPlaygamaStorage({get:async()=>[first],set:()=>new Promise<boolean>(r=>{release=r})},valid,1000);
 await s.load();s.acknowledge(first);
 const pending=s.save(next);assert.equal(await s.save(first),'busy');assert.deepEqual(await s.load(),{status:'unavailable'});
 release(false);assert.equal(await pending,'failed');assert.equal(await s.save(next),'locked');assert.equal(s.acknowledge(first),false);
});
test('disposal never acknowledges late writes or permits new ones',async()=>{
 let release!:()=>void;
 const s=createPlaygamaStorage({get:async()=>[first],set:()=>new Promise<void>(r=>{release=r})},valid,1000);
 await s.load();s.acknowledge(first);const pending=s.save(next);s.dispose();release();
 assert.equal(await pending,'locked');assert.equal(await s.save(first),'locked');
});
test('reject invalid or byte-oversize checkpoint before calling SDK',async()=>{
 let writes=0;
 const s=createPlaygamaStorage({get:async()=>[null],set:async()=>{writes++}},valid,50);
 await s.load();s.acknowledge(null);assert.equal(await s.save('broken'),'invalid');assert.equal(await s.save('{"version":1,"x":"'+('é'.repeat(20))+'"}'),'invalid');
 assert.equal(writes,0);
});
