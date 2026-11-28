import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adReward,applyAdReceipts} from '../src/core/adReward';
import {freshPlayer} from '../src/core/store';

test('each provider-confirmed view gives its daily bonus once', () => {
 const p=freshPlayer(),gold=p.gold;
 assert.deepEqual(adReward(p,1),{gold:300});
 const receipts=[{attempt:'a1',day:'2026-11-29',n:1},{attempt:'a2',day:'2026-11-29',n:2},{attempt:'a3',day:'2026-11-29',n:3}];
 assert.equal(applyAdReceipts(p,receipts).length,3);
 assert.equal(p.gold,gold+300);
 assert.deepEqual(applyAdReceipts(p,receipts),[],'repeats give nothing');
 assert.deepEqual(applyAdReceipts(p,[{attempt:'a4',day:'2026-11-29',n:4}]),[],'more than 3 a day is ignored');
});
