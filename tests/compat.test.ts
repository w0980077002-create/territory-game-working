import test from 'node:test';
import assert from 'node:assert/strict';
import {at,cloneData,uuid,installCompat} from '../src/core/compat';
import {freshPlayer} from '../src/core/store';

test('the copy matches the native one and shares nothing with the original',()=>{
 const shared={a:1},source={u:undefined,n:NaN,i:Infinity,list:[1,,undefined,{x:'y'}],d:new Date(5),m:new Map([['k',shared]]),s:new Set([shared]),one:shared,two:shared,zero:null};
 const copy=cloneData(source);
 assert.deepStrictEqual(copy,structuredClone(source));
 assert.equal(copy.one,copy.two);assert.notEqual(copy.one,shared);assert.ok('u' in copy);
 const loop:Record<string,unknown>={};loop.self=loop;const again=cloneData(loop);assert.equal(again.self,again);
 assert.throws(()=>cloneData({f(){}}));
 const p=freshPlayer();assert.deepStrictEqual(cloneData(p),structuredClone(p));assert.equal(JSON.stringify(cloneData(p)),JSON.stringify(p));
});
test('the other fillers behave like the standard and never replace a native function',()=>{
 for(const i of [0,2,-1,-3,3,-4,1.7,NaN])assert.equal(at.call([1,2,3],i),[1,2,3].at(i));
 assert.equal(at.call('abc',-1),'c');
 assert.match(uuid(),/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);assert.notEqual(uuid(),uuid());
 const native=[structuredClone,Object.hasOwn,Array.prototype.at,crypto.randomUUID];installCompat();
 assert.deepEqual([structuredClone,Object.hasOwn,Array.prototype.at,crypto.randomUUID],native);
});
