import test from 'node:test';
import assert from 'node:assert/strict';
import {createStageBreak,requestInterstitial} from '../src/platform/playgamaStageBreak';

test('only a newly finished stage asks for a break, once',()=>{
 let asked=0;const step=createStageBreak(()=>{asked++});
 step(5);step(5);assert.equal(asked,0,'loaded save is not a finish');
 step(6);step(6);assert.equal(asked,1);
 step(4);step(5);step(6);assert.equal(asked,1,'an already finished stage does not repeat');
 step(7);assert.equal(asked,2);
});
test('unsupported or missing ads are not a success',()=>{
 assert.equal(requestInterstitial(undefined),false);
 assert.equal(requestInterstitial({isInterstitialSupported:false,showInterstitial(){throw Error('must not be called')}}),false);
 assert.equal(requestInterstitial({isInterstitialSupported:true}),false);
});
test('synchronous, asynchronous and getter failures never reach the game',async()=>{
 const seen:unknown[]=[];const note=(e:unknown)=>seen.push(e);process.on('unhandledRejection',note);
 assert.equal(requestInterstitial({isInterstitialSupported:true,showInterstitial(){throw Error('sdk')}}),false);
 assert.equal(requestInterstitial({get isInterstitialSupported():boolean{throw Error('sdk')}}),false);
 assert.equal(requestInterstitial({isInterstitialSupported:true,showInterstitial:()=>Promise.reject(Error('no fill'))}),true);
 await new Promise(resolve=>setTimeout(resolve,5));process.off('unhandledRejection',note);assert.deepEqual(seen,[]);
});
test('the SDK method keeps its receiver',()=>{
 const ads={isInterstitialSupported:true,shown:0,showInterstitial(){this.shown++}};
 assert.equal(requestInterstitial(ads),true);assert.equal(ads.shown,1);
});
