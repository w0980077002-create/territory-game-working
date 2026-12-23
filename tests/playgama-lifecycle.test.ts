import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlaygamaLifecycle} from '../src/platform/playgamaLifecycle.ts';
test('await initialization, then report first playable frame only once',async()=>{
 const events:string[]=[];
 let release!:()=>void;
 const life=createPlaygamaLifecycle({initialize:()=>new Promise<void>(r=>{events.push('init');release=r}),
  platform:{sendMessage:s=>events.push(s)}});
 const a=life.init(),b=life.init();
 assert.equal(a,b);
 assert.equal(await life.markReady(),false);
 release();assert.equal(await a,true);assert.equal(life.available,true);assert.equal(life.ready,false);
 const c=life.markReady(),d=life.markReady();
 assert.equal(c,d);assert.equal(await c,true);assert.equal(life.ready,true);
 assert.deepEqual(events,['init','game_ready']);
 life.dispose();assert.equal(life.ready,false);assert.equal(await life.markReady(),false);
});
test('missing or rejected SDK never signals ready',async()=>{
 const missing=createPlaygamaLifecycle(undefined);assert.equal(await missing.init(),false);
 let notices=0;
 const failure=createPlaygamaLifecycle({initialize:async()=>{throw Error('offline')},platform:{sendMessage:()=>notices++}});
 assert.equal(await failure.init(),false);assert.equal(await failure.markReady(),false);assert.equal(notices,0);
});
test('failed game_ready invocation does not claim readiness',async()=>{
 const life=createPlaygamaLifecycle({initialize:async()=>{},platform:{sendMessage:()=>{throw Error('SDK unavailable')}}});
 assert.equal(await life.init(),true);assert.equal(await life.markReady(),false);assert.equal(life.ready,false);
});
test('dispose before delayed initialization prevents stale calls',async()=>{
 let calls=0;const life=createPlaygamaLifecycle({initialize:async()=>{calls++},platform:{sendMessage:()=>{calls++}}});
 const pending=life.init();life.dispose();assert.equal(await pending,false);assert.equal(calls,0);
});
