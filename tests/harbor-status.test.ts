import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshPlayer,parseSave} from '../src/core/store';
import {harborStatus} from '../src/ui/harborStatus';
import {grantSolo} from '../src/saga/soloEconomy';
import {REALM_COST} from '../src/dark/realm';
import {runeRules} from '../src/saga/runes';
import {boxOf} from '../src/saga/save';

test('harbor actions use current balances, never stage or claim on open',()=>{
 const p=freshPlayer();p.gold=99;p.chaosite=REALM_COST-1;
 assert.equal(harborStatus(p).forge,'open');
 assert.equal(harborStatus(p).realm,'need');
 assert.equal(harborStatus(p).shipyard,'check');
 assert.equal(harborStatus(p,3).shipyard,'ready');
 p.level=3;p.gold=100;p.chaosite=REALM_COST;
 grantSolo(p,'scroll',runeRules.summon);
 const old=parseSave(JSON.stringify(p))!,copy=structuredClone(old);
 const ready=harborStatus(old);
 for(const key of ['skills','talents','realm','forge'] as const)assert.equal(ready[key],'ready');
 assert.deepEqual(harborStatus(old),ready);
 assert.deepEqual(old,copy);
 old.chaosite=0;
 boxOf(old,'realm',()=>({run:{f:1,r:1}}));
 assert.equal(harborStatus(old).realm,'resume');
});
