import test from 'node:test';
import assert from 'node:assert/strict';
import {freshPlayer,makeItem,parseSave,useGame} from '../src/core/store';
import {installHeadless} from '../scripts/sim/bot';
import {claimDailyGift,dailyGiftReceived,dailyGift} from '../src/saga/events';
import {firstWeek} from '../src/saga/firstWeek';
import {miniIds} from '../src/data/catalog';
import {noteLairWin} from '../src/saga/lair';

installHeadless();
test('first week is a guide, independent of month, session and daily receipt',()=>{
 const p=freshPlayer(),now=Date.UTC(2026,0,31,23,59),day=dailyGift(now).day;
 const initial=firstWeek(p,day);
 assert.deepEqual([...new Set(initial.map(t=>t.day))],[1,2,3,4,5,6,7]);
 assert.equal(initial[0].done,false);
 assert.equal(initial[2].route,'campaign');
 assert.equal(initial[3].value,dailyGift(now).base.gold);
 assert.ok(claimDailyGift(p,now));
 const before=structuredClone(p);
 assert.equal(firstWeek(p,day)[3].done,true);
 assert.equal(firstWeek(p,'2026-02-01')[3].done,true);
 assert.equal(dailyGiftReceived(p,'2026-02-01'),false);
 assert.equal(firstWeek(parseSave(JSON.stringify(p))!,'2026-02-01')[3].done,true);
 assert.deepEqual(firstWeek(p,day),firstWeek(parseSave(JSON.stringify(p))!,day));
 assert.deepEqual(before,p);
});
test('real equip and lair receipts count, revisiting never creates rewards',()=>{
 const p=freshPlayer(),day='2026-03-18';
 const item=makeItem('weapon',4,2);p.inventory.push(item);
 useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
 assert.equal(firstWeek(p,day)[2].route,'inventory');
 useGame.getState().equip(item.id);
 const veteran=useGame.getState().p;
 noteLairWin(veteran,miniIds[0]);
 const before=structuredClone(veteran);
 assert.ok(firstWeek(veteran,day)[2].done);
 assert.ok(firstWeek(veteran,day)[9].done);
 assert.deepEqual(veteran,before);
});
