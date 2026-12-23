import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPortalSuspension} from '../src/platform/portalSuspension';
test('visibility and SDK pause are independent in either order',()=>{
 for(const [first,second] of [['sdk','visibility'],['visibility','sdk']] as const){
  const s=createPortalSuspension();
  assert.deepEqual(s.set(first,true,true),{changed:true,held:true,resume:false});
  assert.deepEqual(s.set(second,true,false),{changed:false,held:true,resume:false});
  assert.deepEqual(s.set(first,false,false),{changed:false,held:true,resume:false});
  assert.deepEqual(s.set(second,false,false),{changed:true,held:false,resume:true});
 }
});
test('manual pause and duplicate messages never spontaneously start a battle',()=>{
 const s=createPortalSuspension();
 assert.equal(s.set('visibility',true,false).held,true);
 assert.equal(s.set('visibility',true,true).changed,false);
 assert.deepEqual(s.set('sdk',false,false),{changed:false,held:true,resume:false});
 assert.deepEqual(s.set('visibility',false,false),{changed:true,held:false,resume:false});
 assert.deepEqual(s.set('visibility',false,false),{changed:false,held:false,resume:false});
});
test('a fresh hold captures fresh intent, not the previous battle',()=>{
 const s=createPortalSuspension();
 s.set('sdk',true,true);assert.equal(s.set('sdk',false,false).resume,true);
 s.set('visibility',true,false);assert.equal(s.set('visibility',false,false).resume,false);
});
