import {test} from 'node:test';
import assert from 'node:assert/strict';
import {claimPass,passClaims} from '../src/core/seasonPass';
import {freshPlayer} from '../src/core/store';

test('season tiers open by participation; the pass track needs the pass; each tier is claimed once', () => {
 const p=freshPlayer(),gems=p.gems;
 assert.equal(passClaims(p,{id:'s1',participation:0,pass:true}).length,0);
 assert.equal(claimPass(p,{id:'s1',participation:3,pass:false}).length,2,'two free tiers');
 assert.equal(claimPass(p,{id:'s1',participation:3,pass:true}).length,2,'pass track of the same tiers after buying');
 assert.equal(p.gems,gems+200);
 assert.equal(claimPass(p,{id:'s1',participation:3,pass:true}).length,0,'no repeats');
 assert.equal(claimPass(p,{id:'s2',participation:1,pass:false}).length,1,'a new season starts over');
 assert.equal(passClaims(p,null).length,0);
});
