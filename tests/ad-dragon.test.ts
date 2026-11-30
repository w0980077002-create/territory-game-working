import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dragonClock,DRAGON_EVERY_S} from '../src/core/dragonClock';

test('the dragon clock counts only active play and never builds up a backlog', () => {
 let t=0;
 for(let i=0;i<300;i++)t=dragonClock(t,true,true,false);
 for(let i=0;i<5000;i++)t=dragonClock(t,false,true,false);   // paused
 for(let i=0;i<5000;i++)t=dragonClock(t,true,false,false);   // in the background / Telegram closed
 for(let i=0;i<5000;i++)t=dragonClock(t,true,true,true);     // a window is open
 assert.equal(t,300);
 for(let i=0;i<300;i++)t=dragonClock(t,true,true,false);
 assert.equal(t,DRAGON_EVERY_S,'exactly ten minutes of active play');
});

test('dragon frames exist on disk and the old vector dragon is gone', async () => {
 const {readFileSync,existsSync}=await import('node:fs');
 const frames=JSON.parse(readFileSync('src/data/dragon-frames.json','utf8')).fly as string[];
 assert.ok(frames.length>=4);
 for(const id of new Set(frames))assert.ok(existsSync('public/art/dragon/'+id+'.webp'),id);
 assert.ok(!/<svg|<path/.test(readFileSync('src/ui/AdDragon.tsx','utf8')));
});
