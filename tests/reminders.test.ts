import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hornFullAt,shipsReturnAt} from '../src/core/reminders';
import balance from '../config/test-balance.v1.json';

test('reminder times: the first returning ship and the moment the Horn fills', () => {
 const now=1_800_000_000_000;
 assert.equal(shipsReturnAt({shipyard:{ships:[{id:'a',level:1,voyage:{endsAt:now+7200e3} as never},{id:'b',level:1,voyage:{endsAt:now+3600e3} as never},{id:'c',level:1}],lastAt:0,stored:0}},now),now+3600e3);
 assert.equal(shipsReturnAt({shipyard:{ships:[{id:'a',level:1}],lastAt:0,stored:0}},now),undefined);
 const h=balance.horn_test_settings,step=h.recharge_one_charge_every_seconds*1000;
 assert.equal(hornFullAt({horn:h.maximum_charges-2,hornAt:now},now),now+2*step);
 assert.equal(hornFullAt({horn:h.maximum_charges,hornAt:now},now),undefined);
});
