import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {freshPlayer} from '../src/core/store';
import {mineBufferHours,mineWaitMs,previewMine} from '../src/core/mine';
import {collectedHaul,drillerJoined,drillerStage,mineLife,shipLife} from '../src/ui/harborLife';
import {bossTitle} from '../src/community/bossChallenge';
import ru from '../src/i18n/harbor-life.json';

const HOUR=3_600_000,at=1_800_000_000_000;
test('the mine shows the real clock: work, ready, full',()=>{
 assert.equal(mineLife(at,at).phase,'work');
 assert.equal(mineLife(at,at+mineWaitMs-1).phase,'work');
 assert.equal(mineLife(at,at+mineWaitMs).phase,'ready');
 assert.equal(mineLife(at,at+mineBufferHours*HOUR-1).phase,'ready');
 assert.equal(mineLife(at,at+mineBufferHours*HOUR).phase,'full');
 assert.deepEqual([1,5,9,12,90].map(h=>mineLife(at,at+h*HOUR).barrels),[0,1,2,2,2]);
 for(const ms of [0,mineWaitMs,7*HOUR,40*HOUR]){const {gold,chaosite,waitMs}=previewMine(at,at+ms),life=mineLife(at,at+ms);assert.deepEqual([life.gold,life.chaosite,life.waitMs],[gold,chaosite,waitMs])}
 assert.equal(mineLife(at,at-5*HOUR).phase,'work','a clock set back never shows a haul');
});
test('coins rise only for an accepted collection, never for an imported or edited save',()=>{
 const before={mineAt:at,gold:100,chaosite:3},now=at+6*HOUR,{gold,chaosite}=previewMine(at,now);
 assert.deepEqual(collectedHaul(before,{mineAt:now,gold:100+gold,chaosite:3+chaosite}),{gold,chaosite});
 assert.equal(collectedHaul(before,before),undefined);
 assert.equal(collectedHaul(before,{mineAt:now,gold:100,chaosite:3}),undefined);
 assert.equal(collectedHaul(before,{mineAt:now,gold:9999,chaosite:3}),undefined);
 assert.equal(collectedHaul(before,{mineAt:at+1000,gold:100,chaosite:3}),undefined);
});
test('the Senior Driller works in the mine only after the real victory over him',()=>{
 assert.equal(bossTitle(drillerStage),'Старший бурильщик');
 const p=freshPlayer();
 p.stage=drillerStage;assert.equal(drillerJoined(p),false);
 p.stage=drillerStage+1;assert.equal(drillerJoined(p),true);
});
test('ships in the bay follow their real voyage',()=>{
 const ship={id:'drakkar-1',level:1},voyage={hours:1 as const,gold:1,materials:1,seals:0,repair:1,endsAt:at};
 assert.equal(shipLife(ship,at),'moored');
 assert.equal(shipLife({...ship,voyage},at-1),'sea');
 assert.equal(shipLife({...ship,voyage},at),'back');
 assert.equal(shipLife({...ship,repair:5},at),'repair');
});
test('harbor life is a picture: no writes to the save, both languages, still without motion',()=>{
 const scene=readFileSync(new URL('../src/ui/HarborMine.tsx',import.meta.url),'utf8')+readFileSync(new URL('../src/ui/harborLife.ts',import.meta.url),'utf8');
 assert.doesNotMatch(scene,/mutate|claim\(|persist|setInterval|fetch\(/);
 assert.deepEqual(Object.keys(ru.ru),Object.keys(ru.en));
 const css=readFileSync(new URL('../src/ui/harborMine.css',import.meta.url),'utf8');
 assert.match(css,/\[data-motion=reduced\]/);assert.match(css,/prefers-reduced-motion: reduce\), \(update: slow\)/);
});
