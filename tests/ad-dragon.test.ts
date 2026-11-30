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

test('one flight, two passes: the dragon mirrors only while fully off screen and never squeezes or turns on screen', async () => {
 const {readFileSync}=await import('node:fs');
 const css=readFileSync('src/ui/adDragon.css','utf8');
 const LANE=864,GLOW=14;
 const width=Number(/\.game \.ad-dragon \{[^}]*width: (\d+)px/.exec(css)![1]);
 const block=(name:string)=>css.slice(css.indexOf('@keyframes '+name)).split('\n}')[0];
 const fly=[...block('ad-dragon-fly').matchAll(/([\d.]+)% \{ transform: translate\((-?\d+)px/g)].map(m=>({at:Number(m[1]),x:Number(m[2])}));
 const off=(x:number)=>x+width+GLOW<=0||x-GLOW>=LANE;
 assert.ok(off(fly[0].x)&&off(fly.at(-1)!.x),'starts and ends fully off screen');
 const face=/@keyframes ad-dragon-face \{ 0% \{ transform: scaleX\(1\); \} ([\d.]+)%, 100% \{ transform: scaleX\(-1\); \} \}/.exec(css);
 assert.ok(face,'the mirror is a single step');
 assert.match(css,/animation: ad-dragon-face 14s step-end both/);
 const flip=Number(face![1]);
 const before=fly.filter(k=>k.at<=flip).at(-1)!,after=fly.find(k=>k.at>=flip)!;
 assert.ok(before.x-GLOW>=LANE&&after.x-GLOW>=LANE,'fully past the right edge around the mirror');
 assert.ok(!/scaleX\(\.|rotate\(/.test(block('ad-dragon-face')+block('ad-dragon-bob')+block('ad-dragon-fly')),'no squeeze or rotation');
});

test('the dragon answers a tap in both passes whether or not rewarded ads are ready', async () => {
 const {readFileSync}=await import('node:fs');
 const css=readFileSync('src/ui/adDragon.css','utf8'),tsx=readFileSync('src/ui/AdDragon.tsx','utf8');
 assert.match(css,/\.game \.ad-dragon \{[^}]*pointer-events: auto/);
 assert.ok(!/\.ad-dragon[^{]*\{[^}]*pointer-events: none/.test(css.replace(/\.game \.ad-dragon-lane \{[^}]*\}/,'')),'only the empty lane lets taps through');
 assert.ok(!/disabled=\{!?(tappable|ready)/.test(tsx),'the flying dragon is never a disabled button');
 assert.match(tsx,/Дракон пока бережёт подарок для героев/);
});
