import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGamePixLifecycle,type GamePixLifecycleSdk,type GamePixPauseEvent} from '../src/platform/gamepixLifecycle.ts';

function fixture(){
  const calls:string[]=[];
  const listeners=new Map<GamePixPauseEvent,Set<()=>void>>([['pause',new Set()],['resume',new Set()]]);
  const sdk:GamePixLifecycleSdk={
    lifecycle:{
      loading(n){calls.push('loading:'+n);return n},
      async loaded(){calls.push('loaded');return {}},
      gameStart(){calls.push('start');return true},
    },
    events:{
      on(event,fn){listeners.get(event)!.add(fn);return ()=>{listeners.get(event)!.delete(fn)}},
    },
  };
  const errors:string[]=[];
  const portal:boolean[]=[];
  const hooks={setPortalPaused:(value:boolean)=>portal.push(value),
    onError:(phase:string)=>errors.push(phase)};
  const emit=(event:GamePixPauseEvent)=>{for(const fn of listeners.get(event)!)fn()};
  return {sdk,calls,portal,errors,hooks,emit,listeners};
}

test('absent SDK: no calls, no fake readiness, no pause',async()=>{
  const f=fixture(), bridge=createGamePixLifecycle(null,f.hooks);
  assert.equal(bridge.available,false);
  assert.equal(bridge.reportLoading(0),false);
  assert.equal(await bridge.markReady(),false);
  assert.equal(bridge.markGameplayStarted(),false);
  bridge.dispose();
  assert.deepEqual(f.portal,[]);
});
test('actual monotonic loading; invalid, duplicate and regressive percentages ignored',async()=>{
  const f=fixture(), bridge=createGamePixLifecycle(f.sdk,f.hooks);
  for(const n of [NaN,Infinity,-1,101,1.5])assert.equal(bridge.reportLoading(n),false);
  assert.equal(bridge.reportLoading(0),true);
  assert.equal(bridge.reportLoading(35),true);
  assert.equal(bridge.reportLoading(30),false);
  assert.equal(bridge.reportLoading(35),false);
  assert.equal(bridge.reportLoading(100),true);
  assert.equal(await bridge.markReady(),true);
  assert.equal(bridge.reportLoading(100),false);
  assert.deepEqual(f.calls,['loading:0','loading:35','loading:100','loaded']);
  bridge.dispose();
});
test('start waits for loaded acknowledgement; both readiness and start are idempotent',async()=>{
  const f=fixture();
  let resolve!:()=>void;
  f.sdk.lifecycle.loaded=()=>{f.calls.push('loaded');return new Promise<void>(r=>{resolve=r})};
  const bridge=createGamePixLifecycle(f.sdk,f.hooks);
  assert.equal(bridge.markGameplayStarted(),false);
  const one=bridge.markReady(),two=bridge.markReady();
  assert.equal(one,two);
  await Promise.resolve();
  assert.equal(bridge.markGameplayStarted(),false);
  assert.equal(bridge.reportLoading(50),false);
  resolve();
  assert.equal(await one,true);
  assert.equal(await bridge.markReady(),true);
  assert.equal(bridge.markGameplayStarted(),true);
  assert.equal(bridge.markGameplayStarted(),false);
  assert.deepEqual(f.calls,['loaded','start']);
  bridge.dispose();
});
test('repeat pause/resume notifications only modify portal reason once',async()=>{
  const f=fixture(), bridge=createGamePixLifecycle(f.sdk,f.hooks);
  await bridge.markReady();
  f.emit('pause');f.emit('pause');
  assert.equal(bridge.portalPaused,true);
  assert.equal(bridge.markGameplayStarted(),false);
  f.emit('resume');f.emit('resume');
  assert.equal(bridge.markGameplayStarted(),true);
  assert.deepEqual(f.portal,[true,false]);
  bridge.dispose();
  f.emit('pause');
  assert.deepEqual(f.portal,[true,false]);
  assert.equal(f.listeners.get('pause')!.size,0);
  assert.equal(f.listeners.get('resume')!.size,0);
});
test('disposal during pending readiness prevents late start and releases only portal reason',async()=>{
  const f=fixture();
  let resolve!:()=>void;
  f.sdk.lifecycle.loaded=()=>new Promise<void>(r=>{resolve=r});
  const bridge=createGamePixLifecycle(f.sdk,f.hooks);
  const pending=bridge.markReady();
  await Promise.resolve();
  f.emit('pause');
  bridge.dispose();bridge.dispose();
  resolve();
  assert.equal(await pending,false);
  assert.equal(bridge.available,false);
  assert.equal(bridge.markGameplayStarted(),false);
  assert.deepEqual(f.portal,[true,false]);
});
test('SDK error does not create fake ready/start; retry remains possible',async()=>{
  const f=fixture(), bridge=createGamePixLifecycle(f.sdk,f.hooks);
  f.sdk.lifecycle.loading=()=>{throw new Error('failed')};
  assert.equal(bridge.reportLoading(1),false);
  f.sdk.lifecycle.loaded=async()=>{throw new Error('failed')};
  assert.equal(await bridge.markReady(),false);
  assert.equal(bridge.markGameplayStarted(),false);
  f.sdk.lifecycle.loaded=async()=>({});
  assert.equal(await bridge.markReady(),true);
  f.sdk.lifecycle.gameStart=()=>{throw new Error('failed')};
  assert.equal(bridge.markGameplayStarted(),false);
  f.sdk.lifecycle.gameStart=()=>true;
  assert.equal(bridge.markGameplayStarted(),true);
  assert.deepEqual(f.errors,['loading','loaded','gameStart']);
  bridge.dispose();
});
test('partial event connection fails closed and cleans first listener',async()=>{
  const f=fixture();
  const on=f.sdk.events.on;
  f.sdk.events.on=(event,fn)=>{if(event==='resume')throw new Error('failed');return on(event,fn)};
  const bridge=createGamePixLifecycle(f.sdk,f.hooks);
  assert.equal(bridge.available,false);
  assert.equal(await bridge.markReady(),false);
  assert.equal(f.listeners.get('pause')!.size,0);
  assert.deepEqual(f.errors,['subscribe']);
});
test('legacy off hook fallback removes exact callbacks',()=>{
  const f=fixture();
  f.sdk.events.on=(event,fn)=>{f.listeners.get(event)!.add(fn);return undefined};
  f.sdk.events.off=(event,fn)=>{f.listeners.get(event)!.delete(fn)};
  const bridge=createGamePixLifecycle(f.sdk,f.hooks);
  assert.equal(bridge.available,true);
  bridge.dispose();
  assert.equal(f.listeners.get('pause')!.size,0);
  assert.equal(f.listeners.get('resume')!.size,0);
});
test('misbehaving SDK without listener removal cannot send late pause events to game',()=>{
  const f=fixture();
  f.sdk.events.on=(event,fn)=>{f.listeners.get(event)!.add(fn);return undefined};
  const bridge=createGamePixLifecycle(f.sdk,f.hooks);
  assert.equal(bridge.available,false);
  f.emit('pause');
  assert.deepEqual(f.portal,[]);
  assert.deepEqual(f.errors,['subscribe']);
});
test('immediate disposal before readiness microtask avoids SDK invocation',async()=>{
  const f=fixture(),bridge=createGamePixLifecycle(f.sdk,f.hooks);
  const pending=bridge.markReady();
  bridge.dispose();
  assert.equal(await pending,false);
  assert.deepEqual(f.calls,[]);
});
