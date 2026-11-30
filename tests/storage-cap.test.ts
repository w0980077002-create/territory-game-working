import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installHeadless} from '../scripts/sim/bot';
installHeadless();
import {addLoot,freshPlayer,makeItem,STORAGE_CAPACITY,useGame} from '../src/core/store';
import balance from '../config/test-balance.v1.json';

test('a full warehouse dismantles plain new gear but keeps valuable items and never touches stored ones', () => {
 const p=freshPlayer();
 p.equipment.weapon=makeItem('weapon',40,5);
 const plain=(n:number)=>({...makeItem('weapon',1,1),id:'plain-'+n});
 p.inventory=Array.from({length:balance.loot_test_settings.starter_inventory_capacity},(_,n)=>plain(1000+n));
 p.pendingLoot=Array.from({length:STORAGE_CAPACITY},(_,n)=>plain(n));
 const stored=JSON.stringify(p.pendingLoot),gold=p.gold;
 addLoot(p,plain(9999),true);
 assert.equal(p.pendingLoot.length,STORAGE_CAPACITY,'plain gear is not stored');
 assert.ok(p.gold>gold,'it is dismantled into gold');
 assert.equal(JSON.stringify(p.pendingLoot),stored,'stored items are untouched');
 addLoot(p,{...makeItem('ring1',1,6),id:'mythic'},true);
 addLoot(p,{...makeItem('ring1',1,2),id:'set-piece',set:'stone'},true);
 addLoot(p,plain(8888));
 assert.equal(p.pendingLoot.length,STORAGE_CAPACITY+3,'mythic and set gear and trophies/rewards are kept');
});

test('a plain boss trophy kept with a full warehouse is dismantled; a valuable one stays', () => {
 const p=freshPlayer();p.equipment.weapon=makeItem('weapon',40,5);
 p.inventory=Array.from({length:balance.loot_test_settings.starter_inventory_capacity},(_,n)=>({...makeItem('weapon',1,1),id:'b'+n}));
 p.pendingLoot=Array.from({length:STORAGE_CAPACITY},(_,n)=>({...makeItem('weapon',1,1),id:'s'+n}));
 const trophy={...makeItem('weapon',1,3),id:'trophy'};p.pendingLoot.push(trophy);
 p.rewardOffer={encounterId:'e',itemId:'trophy',resolved:false};
 useGame.setState({p,panel:null,selected:null,recoveryRequired:false,storageError:false});const gold=p.gold;
 useGame.getState().keepReward();
 const after=useGame.getState().p;
 assert.equal(after.rewardOffer?.resolved,true);
 assert.equal(after.pendingLoot?.some(i=>i.id==='trophy'),false);
 assert.ok(after.gold>gold);
 const set={...makeItem('weapon',1,3),id:'set-trophy',set:'stone'};
 after.pendingLoot!.push(set);after.rewardOffer={encounterId:'f',itemId:'set-trophy',resolved:false};
 useGame.setState({p:after,recoveryRequired:false,storageError:false});useGame.getState().keepReward();
 assert.ok(useGame.getState().p.pendingLoot?.some(i=>i.id==='set-trophy'));
});

test('past the hard cap even set, mythic and perk drops are dismantled; named gear and wings stay', () => {
 const p=freshPlayer();
 p.inventory=Array.from({length:balance.loot_test_settings.starter_inventory_capacity},(_,n)=>({...makeItem('weapon',1,1),id:'b'+n}));
 p.pendingLoot=Array.from({length:450},(_,n)=>({...makeItem('weapon',1,1),id:'s'+n}));
 addLoot(p,{...makeItem('ring1',1,6),id:'mythic'},true);
 addLoot(p,{...makeItem('ring1',1,2),id:'set',set:'stone'},true);
 assert.equal(p.pendingLoot.length,450);
 addLoot(p,{...makeItem('ring1',1,2),id:'perk',perk:'echo'},true);
 assert.equal(p.pendingLoot.length,450);
 addLoot(p,{...makeItem('wings',1,2),id:'wing'},true);
 assert.equal(p.pendingLoot.length,451);
 addLoot(p,{...makeItem('wings',1,2),id:'wing-again'},true);
 assert.equal(p.pendingLoot.length,451,'a repeat copy of the same wings becomes gold');
});

