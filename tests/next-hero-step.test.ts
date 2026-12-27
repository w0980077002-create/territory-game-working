import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshPlayer,makeItem} from '../src/core/store';
import {ensureQuests,dailyView,weeklyView,dayOf,claimBoard} from '../src/saga/quests';
import {claimDailyGift} from '../src/saga/events';
import {bumpCount} from '../src/saga/save';
import {nextHeroStep} from '../src/saga/nextHeroStep';

const now=Date.UTC(2026,11,27,12);
test('new player is guided to the first boss without mutating or inventing board state',()=>{
 const p=freshPlayer(),before=structuredClone(p);
 assert.equal(nextHeroStep(p,now).kind,'firstBoss');
 assert.equal(nextHeroStep(p,now).daily.total,0);
 assert.deepEqual(p,before);
});
test('pending real trophy then chapter reward take priority over the daily gift',()=>{
 const p=freshPlayer();
 p.bosses=1;p.mission=0;
 const i=makeItem('weapon',1,1);p.inventory.push(i);
 p.rewardOffer={encounterId:'test',itemId:i.id,resolved:false};
 assert.equal(nextHeroStep(p,now).itemId,i.id);
 assert.equal(nextHeroStep(p,now).kind,'trophy');
 p.rewardOffer.resolved=true;
 assert.equal(nextHeroStep(p,now).kind,'chapter');
 p.mission=1;
 assert.equal(nextHeroStep(p,now).kind,'gift');
});
test('existing board counts and UTC rollover come from the save, never from new state',()=>{
 const p=freshPlayer();p.bosses=1;p.mission=1;
 ensureQuests(p,now);
 claimDailyGift(p,now);
 const before=structuredClone(p),s=nextHeroStep(p,now);
 assert.equal(s.daily.total,dailyView(p,now).length);
 assert.equal(s.weekly.total,weeklyView(p,now).length);
 assert.equal(s.daily.claimed,0);
 assert.deepEqual(p,before);
 assert.equal(nextHeroStep(p,now+86400000).kind,'gift');
 assert.equal(nextHeroStep(p,now+86400000).daily.total,0);
 assert.equal(p.daily,dayOf(now));
});
test('a completed real daily task is prioritized and existing claim remains one-time',()=>{
 const p=freshPlayer();p.bosses=1;p.mission=1;p.world=undefined;
 ensureQuests(p,now);claimDailyGift(p,now);
 const q=dailyView(p,now).find(q=>q.def.keys.every(k=>!k.startsWith('stat:')&&!k.startsWith('world:')&&!k.startsWith('state:')));
 assert.ok(q,'fixture includes actionable saga counter quest');
 for(const k of q.def.keys)bumpCount(p,k,q.def.goal);
 assert.equal(nextHeroStep(p,now).kind,'daily');
 const before=nextHeroStep(p,now).daily.claimed;
 assert.ok(claimBoard(p,'day',q.def.id,now));
 assert.equal(nextHeroStep(p,now).daily.claimed,before+1);
 assert.equal(claimBoard(p,'day',q.def.id,now),null);
});
