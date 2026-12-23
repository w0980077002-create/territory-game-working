import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../src/game/Battle';
import {freshPlayer,useGame} from '../src/core/store';
import {planLeg,settle} from '../src/game/WorldEvents';
Object.defineProperty(globalThis,'Image',{value:class {src='';complete=false;naturalWidth=0}});
Object.defineProperty(globalThis,'requestAnimationFrame',{value:()=>1});
Object.defineProperty(globalThis,'cancelAnimationFrame',{value:()=>{}});
const saves=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{value:{getItem:(k:string)=>saves.get(k)??null,setItem:(k:string,v:string)=>{saves.set(k,v)}}});
beforeEach(()=>{saves.clear();useGame.setState({p:freshPlayer(),auto:true,speed:1,stopOnDeath:true,continueOnVictory:true,panel:null,selected:null,recoveryRequired:false,storageError:false})});
const scene=()=>new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
const step=1/60;
/** Seconds of play until the wave's fight begins; `answer` is given `wait` seconds after the card appears. */
function walk(b:Battle,answer?:string,wait=0){
 let t=0,asked=-1;
 for(;b.phase==='walk'&&t<60;t+=step){
  b.update(step,step);
  if(b.director.state==='decide'&&asked<0)asked=t;
  if(answer&&b.director.state==='decide'&&t-asked>=wait)b.director.choose(answer);
 }
 assert.equal(b.phase,'fight');return {t,asked};
}

test('a new hero meets the first enemy within nine seconds without touching the find',()=>{
 const b=scene();b.toggle();const {t,asked}=walk(b);
 assert.ok(asked<.1,'the find is offered from the first step: '+asked);
 assert.ok(t<9,'first fight after '+t.toFixed(1)+' s');b.destroy();
});
test('the first find pays exactly what it always paid, once, and is dug up at its place',()=>{
 const expected=freshPlayer();settle(expected,planLeg(expected.world,1,1)!,'act');
 const b=scene();b.toggle();const before=useGame.getState().p;b.update(step,step);b.director.choose('act');b.director.choose('act');
 assert.equal(useGame.getState().p.gold-before.gold,expected.gold-freshPlayer().gold);
 assert.equal(useGame.getState().p.horn,expected.horn);
 b.update(.3,.3);assert.equal(b.director.t,0,'no digging on the way');
 const gold=useGame.getState().p.gold;walk(b);assert.equal(useGame.getState().p.gold,gold);b.destroy();
});
test('a reload while the first find is offered keeps the offer and its remaining time',()=>{
 const b=scene();b.toggle();for(let i=0;i<60;i++)b.update(step,step);b.checkpoint();b.destroy();
 const c=scene();assert.equal(c.director.state,'decide');assert.ok(c.director.t>.9&&c.director.t<1.1);c.toggle();
 assert.ok(walk(c).t<8);c.destroy();
});
test('later road events still stop the party first and wait their full time',()=>{
 useGame.getState().mutate(p=>{p.wave=2});const b=scene();b.toggle();const {t,asked}=walk(b);
 assert.ok(asked>1,'asked after the stop: '+asked);assert.ok(t>=asked+6);b.destroy();
});
