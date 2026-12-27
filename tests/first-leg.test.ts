import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../src/game/Battle';
import {freshPlayer,useGame} from '../src/core/store';
import {freshWorld} from '../src/core/world';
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
test('on stage 1 an unanswered question never makes the party stand still',()=>{
 const stage=1;for(const wave of [2,3,4]){
  useGame.setState({p:{...freshPlayer(),stage,wave,world:freshWorld(7)}});
  assert.ok(planLeg(useGame.getState().p.world,stage,wave));
  // As after a victory: the party starts from the previous site, a full leg away.
  const b=scene();b.journey.worldX=b.journey.targetX-1400;b.journey.cameraX=b.journey.worldX-375;b.director.begin();b.toggle();
  const gold=useGame.getState().p.gold;let slowest=Infinity,t=0;
  for(;b.phase==='walk'&&t<60;t+=step){b.update(step,step);if(t>1&&b.journey.targetX-b.journey.worldX>100)slowest=Math.min(slowest,b.journey.velocity)}
  assert.equal(b.phase,'fight');assert.ok(slowest>150,`${stage}/${wave} slowed to ${slowest}`);assert.ok(t<9,`${stage}/${wave} took ${t}`);
  assert.equal(b.director.choice,'pass');assert.equal(useGame.getState().p.gold,gold);b.destroy();
 }
});
test('an answer on the move pays exactly what it always paid, once, and is played at its place',()=>{
 for(const wave of [2,3,4]){
  const hero=()=>({...freshPlayer(),wave,world:freshWorld(7)}),expected=hero(),plan=planLeg(expected.world,1,wave)!,answer=plan.options[0];settle(expected,plan,answer);
  useGame.setState({p:hero()});let b=scene();b.journey.worldX=b.journey.targetX-1400;b.journey.cameraX=b.journey.worldX-375;b.director.begin();b.toggle();
  for(let i=0;i<60;i++)b.update(step,step);
  b.director.choose(answer);b.director.choose(answer);b.update(.05,.05);assert.equal(b.director.t,0,'nothing is played on the way');
  b.checkpoint();b.destroy();b=scene();b.toggle();walk(b,answer);
  const p=useGame.getState().p;assert.equal(p.gold,expected.gold);assert.equal(p.horn,expected.horn);assert.deepEqual(p.world!.boon,expected.world!.boon);assert.deepEqual(p.world!.gift,expected.world!.gift);b.destroy();
 }
});
test('from stage 2 the walk is what the server replays: the party stops first and waits the full time',()=>{
 const world=freshWorld(7),wave=[1,2,3,4].find(n=>planLeg(world,2,n))!;
 useGame.setState({p:{...freshPlayer(),stage:2,wave,world}});const b=scene();b.toggle();const {t,asked}=walk(b);
 assert.ok(asked>1,'asked after the stop: '+asked);assert.ok(t>=asked+6);b.destroy();
});
