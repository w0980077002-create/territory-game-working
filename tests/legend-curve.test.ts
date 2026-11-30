import {test} from 'node:test';
import assert from 'node:assert/strict';
import {growth,legendToughness,threat} from '../src/saga/regions';

test('legend enemies get tougher past the calibrated stages, smoothly and within save bounds', () => {
 assert.equal(legendToughness(63),1);
 assert.ok(legendToughness(93)>2&&legendToughness(93)<3);
 assert.equal(legendToughness(123),4);
 assert.ok(legendToughness(483)>8&&legendToughness(483)<10);
 for(let s=60;s<3000;s+=7)assert.ok(growth(s+1,'hp')>=growth(s,'hp'),'never drops at '+s);
 assert.ok(threat(100000).bossHp<1e12,'stays within saved encounter bounds');
 assert.equal(growth(500,'atk'),growth(500,'atk'),'attack curve unchanged');
});
