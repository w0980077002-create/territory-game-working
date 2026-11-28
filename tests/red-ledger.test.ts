import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyRedReceipt,RED_CATALOG,RED_RATES,redFleet,redNominal,redText} from '../src/core/redLedger';
import {freshPlayer} from '../src/core/store';
import {readFileSync} from 'node:fs';

test('client red tables match the server migration', () => {
 const sql=readFileSync('supabase/migrations/20261129000000_vvr_red_economy_v1.sql','utf8');
 for(const [hull,rates] of Object.entries(RED_RATES))rates.forEach((units,i)=>assert.match(sql,new RegExp(`\\('${hull}',${i+1},${units}\\)`)));
 for(const item of RED_CATALOG)assert.match(sql,new RegExp(`\\('${item.sku}',${item.units}\\)`));
});

test('fleet share counts up to three free hulls and shows four decimals', () => {
 const fleet=redFleet([{id:'drakkar-1',level:5},{id:'a',level:5,hull:'scout'},{id:'b',level:2,hull:'odin'},{id:'c',level:1,hull:'merchant'},{id:'d',level:5,hull:'scout'}]);
 assert.deepEqual(fleet,[{hull:'scout',level:5},{hull:'odin',level:2},{hull:'merchant',level:1}]);
 assert.equal(redNominal(fleet),138+61+45);
 assert.equal(redText(1000),'0,1000');
});

test('an item bought with red is applied once per operation', () => {
 const p=freshPlayer();
 const seals=()=>JSON.stringify(p).length;
 const before=seals();
 assert.equal(applyRedReceipt(p,'op-1','summon-seal'),true);
 assert.equal(applyRedReceipt(p,'op-1','summon-seal'),false);
 assert.ok(seals()>before);
 assert.equal(applyRedReceipt(p,'op-2','not-an-offer'),false);
});
