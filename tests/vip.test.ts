import {test} from 'node:test';
import assert from 'node:assert/strict';
import {claimVipGift,vipGiftReady} from '../src/core/vip';
import {freshPlayer} from '../src/core/store';

test('VIP gives one gift per UTC day only while active', () => {
 const p=freshPlayer(),now=Date.parse('2026-11-29T10:00:00Z'),until='2026-12-29T10:00:00Z',gold=p.gold;
 assert.equal(claimVipGift(p,until,now),true);
 assert.equal(p.gold,gold+300);
 assert.equal(claimVipGift(p,until,now+3_600_000),false,'same day');
 assert.equal(claimVipGift(p,until,now+86_400_000),true,'next day');
 assert.equal(vipGiftReady(p,'2026-11-29T09:00:00Z',now+2*86_400_000),false,'expired');
 assert.equal(vipGiftReady(p,null,now),false);
});
