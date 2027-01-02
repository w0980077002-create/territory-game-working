import test from 'node:test';
import assert from 'node:assert/strict';
import {createGamePixInterstitial} from '../src/platform/gamepixInterstitial';
import {createStageBreak} from '../src/platform/playgamaStageBreak';
test('GamePix candidate asks once at a newly finished stage, not on load or repeats',async()=>{
 let calls=0;const request=createGamePixInterstitial({interstitial:async()=>{calls++;return {success:true}}});
 const breakAt=createStageBreak(()=>void request());
 breakAt(3);breakAt(3);breakAt(2);assert.equal(calls,0);
 breakAt(4);breakAt(4);await Promise.resolve();assert.equal(calls,1);
 breakAt(5);await Promise.resolve();assert.equal(calls,2);
});
test('GamePix nofill, errors and unavailable SDK are harmless; no concurrent requests',async()=>{
 let resolve!:(result:unknown)=>void;let calls=0;
 const request=createGamePixInterstitial({interstitial:()=>{calls++;return new Promise(r=>resolve=r)}});
 const pending=request();assert.equal(await request(),false);assert.equal(calls,1);
 resolve({success:false,code:204});assert.equal(await pending,false);
 assert.equal(await createGamePixInterstitial(undefined)(),false);
 assert.equal(await createGamePixInterstitial({interstitial:()=>{throw Error('unexpected')}})(),false);
 assert.equal(await createGamePixInterstitial({interstitial:async()=>{throw Error('rejected')}})(),false);
});
test('Host preview: stages finished within a minute after an ad do not ask again',async()=>{
 let calls=0,time=5000;const request=createGamePixInterstitial({interstitial:async()=>{calls++;time+=8000;return {success:false}}},60000,()=>time);
 await request();time+=59999;await request();assert.equal(calls,1);
 time+=1;await request();assert.equal(calls,2);
});
