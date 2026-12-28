import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installHeadless} from '../scripts/sim/bot';
import {exportSave,freshPlayer,grantMaterial,parseSave,SAVE_KEY,useGame} from '../src/core/store';
import {forgePart,selectSet} from '../src/saga/hunt';
import {sagaOf} from '../src/saga/save';
import type {Player} from '../src/core/types';

installHeadless();
const game=useGame.getState;
function setup(){
 const p=freshPlayer();p.bosses=4;p.stage=5;p.gold=10000;grantMaterial(p,'ice',3);
 useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
 assert.ok(selectSet('sun'));assert.ok(forgePart('sun',0));
 game().equip('sun-boots');game().upgrade('boots');
 const q=structuredClone(game().p);assert.equal(q.equipment.boots?.upgrade,1);return q;
}
function pad(p:Player,size:number){
 const b=sagaOf(p).box;
 b.padding=Array.from({length:224},()=> 'x'.repeat(398));
 b.extra='';
 const length=JSON.stringify(b).length;
 b.extra='x'.repeat(size-length);
 assert.equal(JSON.stringify(b).length,size);
}
test('legacy salvage, stale import, bad receipt, duplicates and raw box loss fail closed',()=>{
 const p=setup(),raw=exportSave(),before=localStorage.getItem(SAVE_KEY);
 const item=p.equipment.boots!;
 for(const made of [[],['sun-boots','sun-boots'],['sun-boots','fake'],['jade-boots'],null]){
  const q=structuredClone(p);q.saga!.box.hunt={target:'sun',made};
  assert.equal(parseSave(JSON.stringify(q),true)===null,true);
 }
 for(const place of ['inventory','pendingLoot'] as const){
  const q=structuredClone(p);q[place]=[item];
  assert.ok(!parseSave(JSON.stringify(q),true));
  delete q.equipment.boots;
  assert.deepEqual(parseSave(JSON.stringify(q),true)?.[place]?.[0],item);
 }
 delete p.equipment.boots;
 assert.ok(!parseSave(JSON.stringify(p),true));
 assert.equal(game().importSave(freshPlayer()),false);
 const stale=JSON.parse(raw);stale.equipment.boots.upgrade=0;
 assert.equal(game().importSave(stale),false);
 assert.equal(forgePart('sun',0),false);
 assert.equal(localStorage.getItem(SAVE_KEY),before);
 assert.equal(exportSave(),raw);
});
test('legacy box budget includes hunt and protects previous bytes when a commit crosses it',()=>{
 const p=setup();
 // Use only fields with no extension allowance in the boundary fixture.
 p.saga!.box={hunt:p.saga!.box.hunt};pad(p,90000);
 assert.deepEqual(parseSave(JSON.stringify(p),true)?.saga?.box.hunt,p.saga!.box.hunt);
 p.saga!.box.extra+='x';
 assert.ok(!parseSave(JSON.stringify(p),true));
 const before=localStorage.getItem(SAVE_KEY);
 assert.equal(game().mutate(q=>{q.saga!.box=p.saga!.box}),false);
 assert.equal(localStorage.getItem(SAVE_KEY),before);
});
test('legacy reader drops only the oversized box without hunt',()=>{
 const old=freshPlayer();sagaOf(old).box={};pad(old,90001);
 const read=parseSave(JSON.stringify(old),true);
 assert.ok(read);assert.deepEqual(read.saga?.box,{});
});
test('legacy profile without hunt keeps saving above the read budget',()=>{
 const old=freshPlayer();sagaOf(old).box={};pad(old,90001);
 useGame.setState({p:old,panel:null,recoveryRequired:false,storageError:false});
 const gold=old.gold;
 assert.ok(game().mutate(q=>{q.gold++}));
 assert.equal(game().storageError,false);
 assert.equal(JSON.parse(localStorage.getItem(SAVE_KEY)!).gold,gold+1);
});
for(const hunt of [false,true])test('plain trims oversized strings before budget checks, hunt='+hunt,()=>{
 const p=hunt?setup():freshPlayer();
 sagaOf(p).box.note='x'.repeat(95000);
 const read=parseSave(JSON.stringify(p),true);
 assert.ok(read);assert.equal(read.saga?.box.note,'x'.repeat(400));
 assert.deepEqual(read.saga?.box.hunt,p.saga?.box.hunt);
 useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
 assert.ok(game().mutate(q=>{q.gold++}));
 assert.equal(parseSave(localStorage.getItem(SAVE_KEY),true)?.saga?.box.note,'x'.repeat(400));
});
