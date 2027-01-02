import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../src/game/Battle';
import {freshPlayer,useGame} from '../src/core/store';
import {freshWorld} from '../src/core/world';
import {planLeg,settle} from '../src/game/WorldEvents';
import {FIRST_MARCH,newJourney,validJourney} from '../src/game/Journey';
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

/** The first march as it was before it became short; heroes saved on it may still come back. */
function oldRoad(){const b=scene();Object.assign(b.journey,{worldX:375,cameraX:0});b.director.begin();return b}
const win=(b:Battle)=>{b.units.forEach(u=>u.hp=0);b.victory()};
const expectedFind=()=>{const p=freshPlayer(),before=p.gold;settle(p,planLeg(p.world,1,1)!,'act');return p.gold-before};

test('a new hero meets the first enemy within three seconds and sees no card on the way',()=>{
 const b=scene();b.toggle();const {t,asked}=walk(b);
 assert.equal(asked,-1);assert.ok(t<3,'first fight after '+t.toFixed(1)+' s');
 assert.ok(b.units.every(u=>u.worldX!>b.journey.worldX));b.destroy();
});
test('the first find is dug up after the first victory: the old reward, once',()=>{
 const find=expectedFind();assert.ok(find>0);
 const without=scene();useGame.getState().mutate(p=>{settle(p,planLeg(p.world,1,1)!,'pass')});without.toggle();walk(without);let gold=useGame.getState().p.gold;win(without);const plain=useGame.getState().p.gold-gold;without.destroy();
 useGame.setState({p:freshPlayer()});const b=scene();b.toggle();walk(b);gold=useGame.getState().p.gold;win(b);
 const p=useGame.getState().p;assert.equal(p.gold-gold,plain+find);assert.equal(p.world!.counts.cache,1);assert.equal(planLeg(p.world,1,1),null);
 gold=p.gold;win(b);b.director.onVictory();assert.equal(useGame.getState().p.gold,gold);
 b.checkpoint();b.destroy();const again=scene();again.director.onVictory();assert.equal(useGame.getState().p.gold,gold);assert.equal(useGame.getState().p.world!.counts.cache,1);again.destroy();
});
test('a hero saved on the old first road keeps the card, and its answer is never paid twice',()=>{
 for(const answer of ['act','pass']){
  useGame.setState({p:freshPlayer()});const start=useGame.getState().p.gold;
  const a=oldRoad();a.toggle();for(let i=0;i<60;i++)a.update(step,step);a.checkpoint();a.destroy();
  const b=scene();assert.equal(b.director.state,'decide');assert.ok(b.director.t>.9&&b.director.t<1.1);b.toggle();
  b.director.choose(answer);b.director.choose('act');assert.equal(useGame.getState().p.gold-start,answer==='act'?expectedFind():0);
  const counts=useGame.getState().p.world!.counts.cache??0;assert.ok(walk(b).t<9);win(b);assert.equal(useGame.getState().p.world!.counts.cache??0,counts);b.destroy();
 }
});
test('the short road belongs to the very first march only',()=>{
 for(const [stage,wave] of [[1,2],[1,5],[2,1],[30,3]]){const j=newJourney(stage,wave);assert.equal(j.targetX-j.worldX,675)}
 const first=newJourney();assert.equal(first.targetX-first.worldX,FIRST_MARCH);assert.ok(validJourney(first));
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
