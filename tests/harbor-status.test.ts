import {rollGem,rollDark,darkState,gemState} from '../src/dark/rules';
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
test('pending realm result precedes entry cost, stock alone is not an upgrade',()=>{
 const p=freshPlayer();
 const state=boxOf(p,'realm',()=>({last:{f:1,ack:false,win:true}}));
 for(const amount of [0,REALM_COST]){
  p.chaosite=amount;
  assert.equal(harborStatus(p).realm,'resume');
 }
 state.last.ack=true;
 assert.equal(harborStatus(p).realm,'ready');
 boxOf(p,'gems',()=>({bag:{[rollGem()]:1}}));
 boxOf(p,'dgear',()=>({inv:[rollDark(1)]}));
 assert.equal(Object.keys(gemState(p).bag).length,1);
 assert.equal(darkState(p).inv.length,1);
 assert.equal(harborStatus(p).gems,'open');
 assert.equal(harborStatus(p).darkgear,'open');
});
