import {test} from 'node:test';
import assert from 'node:assert/strict';
import {issueVvrSession,readVvrSession} from '../supabase/functions/_shared/vvr-identity';
import {victoryInvite,firstTrophy} from '../src/community/victoryInvite';
import {freshPlayer,useGame} from '../src/core/store';
import {playCampaign,seedRandom,restoreRandom} from '../scripts/sim/bot';

test('foreign token cannot be used for the victory card',async()=>{
 const player='00000000-0000-4000-8000-000000000001',key='local-qa-victory';
 const session=await issueVvrSession(player,key,Date.now());
 assert.equal(await readVvrSession(session,key,Date.now()),player);
 assert.equal(victoryInvite(session,'ref_00000000-0000-4000-8000-000000000002'),null);
});

test('session link is canonical, rejects expired, unsigned source and arbitrary URL',async()=>{
 const id='00000000-0000-4000-8000-000000000001',now=Date.now();
 const session=await issueVvrSession(id,'fixture',now);
 const url='https://t.me/VikingRomeGame?startapp=ref_'+id;
 assert.equal(victoryInvite(session,'ref_'+id),url);
 for(const source of [null,url,'src_launch','ref_'+id+'&src_test','ref_123']){
  assert.equal(victoryInvite(session,source),null);
 }
 assert.equal(victoryInvite(session,'ref_'+id,now+86400000),null);
 assert.equal(victoryInvite('invalid','ref_'+id),null);
});
test('no first-boss caption at first wave or from rarity alone, actual first boss unlocks it',()=>{
 const p=freshPlayer();assert.equal(firstTrophy(p),false);
 p.kills=1;p.stage=2;p.bosses=1;assert.equal(firstTrophy(p),false);
 seedRandom(81);
 try{
  playCampaign('berserker',2,{maxSeconds:1200});
  const actual=useGame.getState().p,before=structuredClone(actual);
  assert.ok(firstTrophy(actual));assert.deepEqual(actual,before);
 }finally{restoreRandom()}
});
