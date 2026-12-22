import test from 'node:test';
import assert from 'node:assert/strict';
import {hudFrom,hudNew,hudShown,type HudPart} from '../src/core/newcomer';
import {freshPlayer} from '../src/core/store';
const parts=Object.keys(hudFrom) as HudPart[],shown=(change:object)=>parts.filter(part=>hudShown({...freshPlayer(),...change},part));
test('a newcomer meets the sections step by step, from stage 4 the whole screen is there',()=>{
 assert.deepEqual(shown({}),[]);
 assert.deepEqual(shown({stage:2,bosses:1}),['companions','treasure']);
 assert.deepEqual(shown({stage:3,bosses:2}),['companions','treasure','events','collection','challenge']);
 for(const stage of [4,5,60,4000])assert.deepEqual(shown({stage}),parts);
 let last=0;for(let stage=1;stage<6;stage++){const n=shown({stage}).length;assert.ok(n>=last);last=n}
});
test('experienced heroes never lose a button',()=>{
 assert.deepEqual(shown({stage:1,level:12}),parts);assert.deepEqual(shown({stage:1,bosses:9}),parts);
 assert.equal(hudNew({...freshPlayer(),stage:2},'companions'),true);assert.equal(hudNew({...freshPlayer(),stage:3},'companions'),false);
 assert.equal(hudNew({...freshPlayer(),stage:1,level:12},'arena'),false);
});
