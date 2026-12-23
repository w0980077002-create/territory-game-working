import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCrazyGamesLifecycle,type CrazyGamesLifecycleSdk} from '../src/platform/crazygamesLifecycle.ts';

function fixture(init:()=>Promise<unknown>=async()=>undefined){
 const calls:string[]=[];
 const sdk:CrazyGamesLifecycleSdk={
  async init(){calls.push('init');await init()},
  game:{
   loadingStart(){calls.push('loadingStart')},
   loadingStop(){calls.push('loadingStop')},
   gameplayStart(){calls.push('gameplayStart')},
   gameplayStop(){calls.push('gameplayStop')},
  },
 };
 return {sdk,calls};
}
test('init awaits SDK once; no lifecycle signal before initialization',async()=>{
 let release!:()=>void;
 const {sdk,calls}=fixture(()=>new Promise<void>(resolve=>{release=resolve}));
 const life=createCrazyGamesLifecycle(sdk);
 const first=life.init(),second=life.init();
 assert.equal(first,second);
 assert.equal(life.loadingStart(),false);
 assert.equal(life.gameplayStart(),false);
 await Promise.resolve();
 assert.deepEqual(calls,['init']);
 release();
 assert.equal(await first,true);
 assert.equal(life.ready,true);
 assert.deepEqual(calls,['init']);
});
test('loading and actual gameplay are distinct and idempotent',async()=>{
 const {sdk,calls}=fixture();
 const life=createCrazyGamesLifecycle(sdk);await life.init();
 assert.equal(life.loadingStart(),true);
 assert.equal(life.loadingStart(),false);
 assert.equal(life.gameplayStart(),false);
 assert.equal(life.loadingStop(),true);
 assert.equal(life.loadingStop(),false);
 assert.equal(life.gameplayStart(),true);
 assert.equal(life.gameplayStart(),false);
 assert.equal(life.loadingStart(),false);
 assert.equal(life.gameplayStop(),true);
 assert.equal(life.gameplayStop(),false);
 assert.equal(life.gameplayStart(),true);
 life.dispose();life.dispose();
 assert.deepEqual(calls,['init','loadingStart','loadingStop','gameplayStart','gameplayStop','gameplayStart','gameplayStop']);
 assert.equal(life.state,'disposed');
 assert.equal(life.ready,false);
});
test('missing SDK does not claim readiness or gameplay',async()=>{
 const life=createCrazyGamesLifecycle(undefined);
 assert.equal(await life.init(),false);
 assert.equal(life.state,'failed');
 assert.equal(life.gameplayStart(),false);
});
test('initialization failure is terminal for this adapter',async()=>{
 const {sdk,calls}=fixture(async()=>{throw new Error('blocked')});
 const life=createCrazyGamesLifecycle(sdk);
 assert.equal(await life.init(),false);
 assert.equal(await life.init(),false);
 assert.equal(life.loadingStart(),false);
 assert.deepEqual(calls,['init']);
 assert.equal(life.state,'failed');
});
test('SDK event failure fails closed and does not falsely count gameplay',async()=>{
 const {sdk}=fixture();
 sdk.game.gameplayStart=()=>{throw new Error('blocked')};
 const life=createCrazyGamesLifecycle(sdk);await life.init();
 assert.equal(life.gameplayStart(),false);
 assert.equal(life.ready,false);
 assert.equal(life.state,'failed');
 assert.equal(life.gameplayStop(),false);
});
test('dispose while initializing cannot resurrect a stale adapter',async()=>{
 let release!:()=>void;
 const {sdk,calls}=fixture(()=>new Promise<void>(resolve=>{release=resolve}));
 const life=createCrazyGamesLifecycle(sdk);
 const pending=life.init();await Promise.resolve();
 life.dispose();release();
 assert.equal(await pending,false);
 assert.equal(await life.init(),false);
 assert.equal(life.gameplayStart(),false);
 assert.deepEqual(calls,['init']);
 assert.equal(life.state,'disposed');
});
test('dispose closes a loading interval once',async()=>{
 const {sdk,calls}=fixture();
 const life=createCrazyGamesLifecycle(sdk);await life.init();
 life.loadingStart();life.dispose();life.dispose();
 assert.deepEqual(calls,['init','loadingStart','loadingStop']);
});
