import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,statSync} from 'node:fs';
import frames from '../src/data/region-landmarks.json';
import {paintLandmark,roadLandmark,siteLandmark} from '../src/game/RegionLandmarks';
import {worldObjectsAround} from '../src/game/WorldRenderer';
import {siteX} from '../src/game/Journey';
import {regions} from '../src/saga/regions';
import type {LifeEnv} from '../src/game/WorldLife';

const later=regions.slice(1).map(r=>r.id);
const env=(over:Partial<LifeEnv>={}):LifeEnv=>({cameraX:0,heroX:400,time:12,quality:1,reduced:false,danger:0,relief:0,gloom:0,weather:'clear',fighting:false,bossFree:0,...over});
const canvas=()=>{
 const calls:unknown[][]=[];let depth=0;
 const ctx=new Proxy({globalAlpha:1} as Record<string,unknown>,{get:(o,k)=>k==='globalAlpha'?o.globalAlpha:k==='save'?()=>{depth++}:k==='restore'?()=>{depth--}:(...a:unknown[])=>{calls.push([k,...a.map(v=>typeof v==='number'?Math.round(v*100)/100:'·')])},set:(o,k,v)=>{o[k as string]=v;return true}});
 return {ctx:ctx as unknown as CanvasRenderingContext2D,calls,depth:()=>depth};
};
// The soft light is a cached canvas in the browser.
Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>({addColorStop(){}}),set:()=>true})})}});

test('every later region has its own sights, the approved first region keeps its scenery',()=>{
 for(let i=0;i<10;i++){assert.equal(siteLandmark('ice',i),null);assert.equal(roadLandmark('ice',i),null)}
 assert.deepEqual(Object.keys(frames),later);
 for(const id of later){
  const own=[0,1,2,3,4].filter(i=>siteLandmark(id,i));assert.ok(own.length>=3,id+' is recognised at most of its sites');
  const file=new URL('../public/art/regions/'+id+'.webp',import.meta.url);assert.ok(existsSync(file));assert.ok(statSync(file).size<160_000,id+' stays a small download');
  for(let i=0;i<10;i++)for(const part of [...siteLandmark(id,i)??[],...roadLandmark(id,i)??[]])assert.ok(part.sprite in frames[id as keyof typeof frames],id+': '+part.sprite);
 }
});
test('the objects of the road stay bounded and keep a picture for the time before the sheet is ready',()=>{
 for(const id of later)for(let i=0;i<60;i++){const list=worldObjectsAround(siteX(i)-375,id);assert.ok(list.length<=19);for(const o of list)assert.ok(o.kind>=0&&o.kind<=5)}
 assert.ok(worldObjectsAround(siteX(3)-375).every(o=>!o.parts));
});
test('a paused clock and reduced motion give a still picture; every state is restored',()=>{
 for(const id of later)for(let i=0;i<5;i++){
  const parts=siteLandmark(id,i);if(!parts)continue;
  const paint=(e:LifeEnv)=>{const c=canvas();paintLandmark(c.ctx,id,parts,430,715,.4,e,{} as HTMLImageElement);assert.equal(c.depth(),0);return c.calls};
  assert.deepEqual(paint(env()),paint(env()),id+' follows the simulation clock only');
  assert.deepEqual(paint(env({reduced:true,time:3})),paint(env({reduced:true,time:99})),id+' rests with reduced motion');
  assert.ok(paint(env()).length<120,id+' has a bounded cost');
 }
});
test('the legion camp takes the Viking banner only after the boss has fallen',()=>{
 const draws=(bossFree:number)=>{const c=canvas();paintLandmark(c.ctx,'limes',siteLandmark('limes',4)!,430,715,.4,env({bossFree}),{} as HTMLImageElement);return c.calls.filter(k=>k[0]==='drawImage'&&k[2]===frames.limes.ours[0]).length};
 assert.equal(draws(0),0);assert.equal(draws(1),1);
});
