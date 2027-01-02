// A long-played hero built by the game's own rules: full backpack and warehouse, strong enough to finish stages quickly.
import {writeFileSync,mkdirSync} from 'node:fs';
import {referencePlayer} from '../sim/fairness';
import {freshWorld} from '../../src/core/world';
import {rollItem,parseSave,STORAGE_CAPACITY} from '../../src/core/store';
import balance from '../../config/test-balance.v1.json';
const p=referencePlayer(34,'berserker');
p.stage=7;p.wave=5;p.level=60;p.sound=true;p.world=freshWorld(123);delete p.encounter;
p.inventory=Array.from({length:balance.loot_test_settings.starter_inventory_capacity-10},()=>rollItem(p));
p.pendingLoot=Array.from({length:STORAGE_CAPACITY-20},()=>rollItem(p));
const raw=JSON.stringify(p);
if(!parseSave(raw,true))throw Error('Fixture is not a valid save');
mkdirSync('.tmp/qa',{recursive:true});writeFileSync('.tmp/qa/gamepix-progress.json',raw);
console.log('progressed save',Buffer.byteLength(raw),'bytes, items',p.inventory.length+p.pendingLoot.length);
