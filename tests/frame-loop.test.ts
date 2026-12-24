import {test} from 'node:test';
import assert from 'node:assert/strict';
const booked:FrameRequestCallback[]=[],reported:unknown[]=[];
Object.defineProperty(globalThis,'Image',{value:class {src='';complete=false;naturalWidth=0}});
Object.defineProperty(globalThis,'requestAnimationFrame',{value:(f:FrameRequestCallback)=>booked.push(f)});
Object.defineProperty(globalThis,'cancelAnimationFrame',{value:()=>{}});
Object.defineProperty(globalThis,'reportError',{value:(e:unknown)=>{reported.push(e)}});
Object.defineProperty(globalThis,'document',{value:{hidden:false,addEventListener:()=>{}}});
Object.defineProperty(globalThis,'window',{value:{addEventListener:()=>{},devicePixelRatio:1}});
const saves=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{value:{getItem:(k:string)=>saves.get(k)??null,setItem:(k:string,v:string)=>{saves.set(k,v)},removeItem:(k:string)=>{saves.delete(k)}}});
const {Battle}=await import('../src/game/Battle'),{CombatVfx}=await import('../src/game/CombatVfx'),{frameStep}=await import('../src/game/frameLoop');
const {errorPlace,cleanErrorMessage}=await import('../src/community/analytics');

/** A canvas that is as strict about radii as the browser. */
function strictCanvas(){
 const gradient={addColorStop(){}};let depth=0;
 const c={get depth(){return depth},save(){depth++},restore(){depth=Math.max(0,depth-1)},
  createRadialGradient:(...a:number[])=>{if(a[2]<0||a[5]<0)throw new RangeError('The r1 provided is less than 0');return gradient},createLinearGradient:()=>gradient,
  arc:(_x:number,_y:number,r:number)=>{if(r<0)throw new RangeError('negative arc')}};
 return new Proxy(c,{get:(t,k)=>k in t?t[k as keyof typeof t]:()=>{},set:()=>true}) as unknown as CanvasRenderingContext2D&{depth:number};
}
function scene(){
 reported.length=0;booked.length=0;
 const ctx=strictCanvas(),b=new Battle({getContext:()=>ctx} as unknown as HTMLCanvasElement);
 b.toggle();b.audioFrame=()=>{};b.checkpoint=()=>true;
 return {b,ctx,run:(time:number)=>{const next=booked.at(-1)!;const before=booked.length;next(time);return booked.length-before}};
}

test('a frame that fails to paint is reported once and the battle goes on',()=>{
 const {b,ctx,run}=scene();let frames=0;
 b.draw=()=>{ctx.save();ctx.save();if(++frames===2)throw new RangeError('The r1 provided is less than 0')};
 b.vfx.hit(1,1,true,'#ffffff',true);
 for(let i=1;i<=6;i++)assert.equal(run(i*16),1,'the next frame is always booked, exactly once');
 assert.equal(frames,6);assert.equal(reported.length,1);assert.equal(b.running,true);
 assert.equal(b.vfx.list.length,0,'the effect that could not be drawn is dropped');
});
test('a fault that repeats stops the fight, is reported once, and the axes can start it again',()=>{
 const {b,run}=scene();let broken=true,steps=0;
 b.draw=()=>{};b.update=()=>{steps++;if(broken)throw new Error('step')};
 for(let i=1;i<=20;i++)run(i*16);
 assert.equal(b.running,false);assert.equal(steps,5,'half a step is not replayed for ever');assert.equal(reported.length,1);
 broken=false;b.toggle();run(400);assert.equal(b.running,true);assert.equal(steps,6);
});
test('time never runs backwards and a critical flare never asks for a negative radius',()=>{
 assert.equal(frameStep(-.3),0);assert.equal(frameStep(.016),.016);assert.equal(frameStep(9),.05);
 const c=strictCanvas();
 for(const age of [-.3,-.08,0,.1,.379]){const v=new CombatVfx();v.hit(1,1,true,'#ffffff',true);v.hurt(1,1);v.skill(0,1,1);v.skill(1,1,1);v.phase(1,1,3);v.parry(1,1,true);v.evade(1,1);v.watchBoss('a',true,true,true,1,1);
  for(const f of v.list)f.t=age;v.draw(c,1,false)}
});
test('an error report names the script and the position, and never an address',()=>{
 const e={stack:'IndexSizeError: x\n    at draw (https://site.example/game/assets/index-Ab_c.js?v=1:12:148213)\n    at https://site.example/assets/vendor.js:1:77\n    at c (https://site.example/z.js:1:2)'};
 assert.equal(errorPlace(e),'index-Ab_c.js:12:148.213 < vendor.js:1:77 ');
 assert.equal(cleanErrorMessage(errorPlace(e)+'Uncaught x'),'index-Ab_c.js:12:148.213 < vendor.js:1:77 Uncaught x');
 assert.equal(errorPlace(undefined),'');assert.equal(errorPlace('text'),'');
});
