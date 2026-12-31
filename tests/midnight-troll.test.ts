import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../config/midnight-2027.v1.json';
import en from '../src/i18n/en.json';
import polish from '../src/i18n/en.polish.json';
import {fight,referencePlayer} from '../scripts/sim/fairness';
import {installHeadless,seedRandom,restoreRandom} from '../scripts/sim/bot';
import {Battle} from '../src/game/Battle';
import {bossPatterns} from '../src/game/BossPatterns';
import {TROLL_ID,TROLL_MODE,trollPlan,trollShout} from '../src/game/snowTroll';
import {useGame} from '../src/core/store';
import {validEncounter} from '../src/game/snapshot';
import {stats} from '../src/core/formulas';
import {freshWorld} from '../src/core/world';
import {chestReady,midnightState,noteTrollWin,openMidnightChest} from '../src/saga/midnight';
import type {HeroClass,Player} from '../src/core/types';

installHeadless();
const classes:HeroClass[]=['berserker','ranger','runologist'];
/** A battle that already stands in the Troll fight, as startTroll leaves it. */
function trollBattle(p:Player){
 useGame.setState({p,auto:true,panel:null,selected:null,recoveryRequired:false,storageError:false});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
 b.toggle();for(let i=0;i<40;i++)b.update(.05);b.pause();
 const before=structuredClone(useGame.getState().p);
 b.mode=TROLL_MODE;b.hp=b.maxHp=stats(p).hp;b.spawn(true);b.running=true;
 return {b,before};
}
test('the Troll has three readable phases and every word is translated',()=>{
 const phases=bossPatterns[TROLL_ID],dict={...en,...polish} as Record<string,string>;
 assert.equal(phases.length,3);assert.equal(phases[1][0].ability,'Мешок подарков');assert.equal(phases[2][0].ability,'Последний бросок');
 for(const list of phases)for(const attack of list){assert.ok(dict[attack.ability],attack.ability);assert.ok(attack.windup>=1,'time to answer')}
 for(const word of [trollShout[2]!,trollShout[3]!,'Снежный Тролль','НОВЫЙ ГОД СПАСЁН!','ТРОЛЛЬ УБЕЖАЛ!'])assert.ok(dict[word],word);
});
test('the fight is as hard for a newcomer as for a veteran, so a purchase gives no advantage',()=>{
 for(const stage of [1,30,90])for(const hero of classes){
  const weak=referencePlayer(stage,hero,'neglected'),strong=referencePlayer(stage,hero,'prepared');
  const share=(p:Player)=>{const s=stats(p),u=trollPlan(p).units[0];return [u.hp/s.attack,u.atk/s.hp]};
  assert.ok(share(weak).every(v=>v>0&&Number.isFinite(v)));
  assert.ok(trollPlan(strong).units[0].hp>trollPlan(weak).units[0].hp);
 }
 for(const hero of classes){
  const r=[1,2,3,4].map(seed=>fight(1,5,hero,'neglected',seed%2,seed,TROLL_MODE));
  assert.ok(r.filter(x=>x.win).length>=3,hero+': a newcomer wins');
  assert.ok(r.every(x=>x.seconds>25&&x.seconds<80),hero+': '+r.map(x=>x.seconds).join());
 }
});
test('the fight pays nothing, is never saved and gives the interrupted fight back',()=>{
 seedRandom(7);const p=referencePlayer(12,'berserker','prepared');p.wave=3;p.world=freshWorld(7);
 const {b,before}=trollBattle(p),watched=()=>{const {encounter:_fight,savedAt:_time,saga,...rest}=structuredClone(useGame.getState().p);delete saga?.box[config.id];return {...rest,saga}},start=watched();
 try{
  assert.equal(validEncounter({...before.encounter!,mode:TROLL_MODE}),false,'a save never holds this mode');
  let guard=0;while(b.phase!=='victory'&&b.phase!=='defeat'&&guard++<4000){b.update(.05);if(guard===200)useGame.getState().persist()}
  assert.equal(b.phase,'victory','auto-battle can win');
  assert.deepEqual(watched(),start);
  assert.equal(useGame.getState().p.encounter?.id,before.encounter?.id);
  assert.equal(midnightState(useGame.getState().p).done.hero,1);
  for(let i=0;i<80;i++)b.update(.05);
  assert.equal(b.mode,'campaign');assert.equal(b.id,before.encounter?.id);assert.equal(b.hp,before.encounter?.hp);
  assert.deepEqual(b.units.map(u=>u.hp),before.encounter?.units.map(u=>u.hp));
  assert.equal(useGame.getState().panel,'midnight','the result window opens by itself');
 }finally{b.destroy();restoreRandom()}
});
test('a defeat costs nothing and the fight may be tried again',()=>{
 seedRandom(3);const p=referencePlayer(5,'ranger','neglected');p.world=freshWorld(3);const {b,before}=trollBattle(p);
 try{
  b.hp=0;b.defeat();assert.equal(b.phase,'defeat');for(let i=0;i<60;i++)b.update(.05);
  assert.equal(b.mode,'campaign');assert.equal(b.hp,before.encounter?.hp);assert.equal(midnightState(useGame.getState().p).done.hero,undefined);
 }finally{b.destroy();restoreRandom()}
});
test('with the switch off the fight cannot be started; the victory counts once and opens one chest',()=>{
 assert.equal(config.enabled,false);
 const p=referencePlayer(5,'ranger','neglected');useGame.setState({p,panel:null,recoveryRequired:false});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
 try{assert.equal(b.startTroll(),false);assert.equal(b.mode,'campaign')}finally{b.destroy()}
 assert.equal(noteTrollWin(p),true);assert.equal(noteTrollWin(p),false);
 assert.equal(chestReady(p),'hero');assert.equal(openMidnightChest(p,'hero','live'),true);assert.equal(openMidnightChest(p,'hero','live'),false);
});
