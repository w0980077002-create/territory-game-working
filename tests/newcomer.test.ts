import test from 'node:test';
import assert from 'node:assert/strict';
import {earlyHero,hudFrom,hudNew,hudShown,newcomer,type HudPart} from '../src/core/newcomer';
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
test('the hints for the first steps end with stage 3',()=>{
 const hint=(change:object)=>newcomer({...freshPlayer(),...change});
 assert.deepEqual([{},{stage:3,bosses:2},{stage:4,bosses:3},{stage:2,bosses:1,level:12},{stage:1,bosses:9}].map(hint),[true,true,false,false,false]);
});

test('the large action of a paused campaign is there through stage ten, not for experienced heroes',()=>{
 assert.equal(earlyHero({stage:1,level:1,bosses:0}),true);
 assert.equal(earlyHero({stage:10,level:14,bosses:9}),true);
 assert.equal(earlyHero({stage:11,level:14,bosses:10}),false);
 assert.equal(earlyHero({stage:1,level:60,bosses:0}),false);
});
