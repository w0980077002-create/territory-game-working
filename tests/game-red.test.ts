import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyGameRedSeals,applyRedResets,gameRedReady,legacyLevels,type GameRedOperation,type GameRedState} from '../src/core/gameRed';
import {starterShipyard} from '../src/core/shipyard';
import {freshPlayer,parseSave} from '../src/core/store';
import {resCount} from '../src/dark/rules';

const run1='11111111-2222-4333-8444-555555555555',run2='99999999-2222-4333-8444-555555555555';
const seal=(id:string,seals:number):GameRedOperation=>({id,kind:'seal',delta:-20*seals,detail:{seals},repeated:false});

test('old drakkar levels are reported within the 3×5 table',()=>{
 const s=starterShipyard(0);
 assert.deepEqual(legacyLevels(s),[1]);
 s.ships.push({id:'drakkar-2',level:4},{id:'drakkar-3',level:5},{id:'drakkar-4',level:5});
 assert.deepEqual(legacyLevels(s),[1,4,5]);
 // New hulls produce no reds and are not reported; a legacy level wins over the hull level.
 assert.deepEqual(legacyLevels({...s,ships:[{id:'drakkar-1',level:2,legacyLevel:3},{id:'x',level:5,hull:'scout'}]}),[3]);
 assert.deepEqual(legacyLevels(undefined),[1]);
});

test('seals of a confirmed trade are applied once, also for a repeated answer',()=>{
 const p=freshPlayer();
 const before=resCount(p,'seal');
 assert.equal(applyGameRedSeals(p,seal('aaaaaaaa-0000-4000-8000-000000000001',3)),true);
 assert.equal(resCount(p,'seal'),before+3);
 assert.equal(applyGameRedSeals(p,{...seal('aaaaaaaa-0000-4000-8000-000000000001',3),repeated:true}),false);
 assert.equal(resCount(p,'seal'),before+3);
 // A claim, a mismatched price or an out-of-range count never adds seals.
 assert.equal(applyGameRedSeals(p,{id:'b',kind:'claim',delta:10,detail:{produced:10},repeated:false}),false);
 assert.equal(applyGameRedSeals(p,{...seal('c',2),delta:-20}),false);
 assert.equal(applyGameRedSeals(p,seal('d',51)),false);
 assert.equal(applyGameRedSeals(p,undefined),false);
 assert.equal(resCount(p,'seal'),before+3);
 assert.equal(p.redDiamonds,0,'the local red balance is not touched by server trades');
});

test('receipts stay bounded',()=>{
 const p=freshPlayer();
 for(let i=0;i<40;i++)applyGameRedSeals(p,seal('op-'+i,1));
 assert.equal(p.claimed.filter(id=>id.startsWith('gred:')).length,30);
});

test('owner reset is mirrored once, restore gives the backup back and survives reload',()=>{
 const p=freshPlayer();
 p.redDiamonds=340;p.shipyard={...starterShipyard(0),stored:7.5};
 const gold=p.gold,gems=p.gems;
 assert.equal(applyRedResets(p,{applied:[run1],restored:[]}),true);
 assert.equal(p.redDiamonds,0);assert.equal(p.shipyard!.stored,0);
 assert.deepEqual(p.redResets!.backup[run1],{red:340,stored:7.5});
 assert.equal(applyRedResets(p,{applied:[run1],restored:[]}),false,'a run is applied once');
 // Reds earned after the reset are kept by the restore.
 p.redDiamonds=12;
 const saved=parseSave(JSON.stringify(p));
 assert.ok(saved,'the save stays valid');
 assert.equal(applyRedResets(saved!,{applied:[run1],restored:[run1]}),true);
 assert.equal(saved!.redDiamonds,352);
 assert.equal(saved!.shipyard!.stored,7.5);
 assert.equal(applyRedResets(saved!,{applied:[run1],restored:[run1]}),false,'a restore is applied once');
 assert.equal(saved!.redDiamonds,352);
 assert.equal(saved!.gold,gold);assert.equal(saved!.gems,gems);
 // Unknown runs and malformed answers change nothing.
 assert.equal(applyRedResets(saved!,{applied:['bad id'],restored:[run2]}),false);
 assert.equal(applyRedResets(saved!,undefined),false);
});

test('server production preview follows the clock and the 12-hour cap',()=>{
 const s:Extract<GameRedState,{status:'ok'}>={status:'ok',balance:0,levels:[5,5,5],stored:2.5,rate:15,serverNow:'',
  rules:{perLevelHour:1,maxStoredHours:12,sealPrice:20,maxSeals:50,maxShips:3,maxLevel:5},reset:{applied:[],restored:[]}};
 assert.deepEqual(gameRedReady(s,0,0),{stored:2.5,cap:180,ready:2});
 assert.equal(gameRedReady(s,0,3_600_000).ready,17);
 assert.equal(gameRedReady(s,0,100*3_600_000).ready,180);
 assert.equal(gameRedReady(s,1000,0).ready,2,'a clock behind the answer adds nothing');
});
