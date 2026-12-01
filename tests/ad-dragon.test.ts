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

test('twenty minutes of play give exactly two dragons; a restart continues the schedule without a backlog', async () => {
 const {loadDragonActive,saveDragonActive}=await import('../src/core/dragonClock');
 const store=new Map<string,string>();
 (globalThis as {localStorage?:unknown}).localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v)}};
 const key='vvr-dragon-active:test';
 // The same loop as AdDragon: one tick a second; a flight resets the count; taps and ads do not touch it.
 let active=loadDragonActive(key),flights=0;
 const tick=(running:boolean,visible=true,panel=false)=>{
  active=dragonClock(active,running,visible,panel);
  if(active>=DRAGON_EVERY_S){active=0;flights++;saveDragonActive(key,0)}else if(active%5===0)saveDragonActive(key,active);
 };
 for(let s=0;s<1200;s++)tick(true);
 assert.equal(flights,2,'one dragon every ten minutes');
 for(let s=0;s<3600;s++)tick(true,false);   // an hour in the background: no queue of missed flights
 assert.equal(flights,2);
 for(let s=0;s<250;s++)tick(true);
 // Restart: the count is restored (rounded down to the last 5-second save), never past one due dragon.
 const restored=loadDragonActive(key);
 assert.equal(restored,250);
 active=restored;
 for(let s=0;s<350;s++)tick(true);
 assert.equal(flights,3,'the third dragon comes after ten minutes in total, across the restart');
 store.set(key,'99999');
 assert.equal(loadDragonActive(key),0,'a corrupted value never triggers a burst');
 delete (globalThis as {localStorage?:unknown}).localStorage;
});
