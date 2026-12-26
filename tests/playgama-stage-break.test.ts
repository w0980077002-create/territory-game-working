import test from 'node:test';
import assert from 'node:assert/strict';
import {createStageBreak,STAGE_BREAK} from '../src/platform/playgamaStageBreak';

test('no ad on load, on repeated state or right after start',()=>{
 let at=0,shown=0;const step=createStageBreak(()=>{shown++;return true},()=>at);
 step(5);step(5);at=STAGE_BREAK.firstAfterMs-1;step(6);assert.equal(shown,0);
});
test('one ad per finished stage, not more often than the interval',()=>{
 let at=0,shown=0;const step=createStageBreak(()=>{shown++;return true},()=>at);
 step(1);at=STAGE_BREAK.firstAfterMs;step(2);assert.equal(shown,1);step(2);
 at+=STAGE_BREAK.everyMs-1;step(3);assert.equal(shown,1);at+=1;step(4);assert.equal(shown,2);
});
test('a refused ad does not start the interval; going back a stage is not a finish',()=>{
 let at=0,allow=false,shown=0;const step=createStageBreak(()=>{if(allow)shown++;return allow},()=>at);
 step(3);at=STAGE_BREAK.firstAfterMs;step(4);allow=true;step(2);assert.equal(shown,0);step(3);assert.equal(shown,1);
});
