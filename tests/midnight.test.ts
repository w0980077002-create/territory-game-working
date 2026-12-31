import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../config/midnight-2027.v1.json';
import copy from '../src/i18n/midnight-2027.json';
import {freshPlayer,parseSave,useGame} from '../src/core/store';
import {bumpCount,sagaOf} from '../src/saga/save';
import {freshWorld} from '../src/core/world';
import {clockOffset,midnightEnabled} from '../src/saga/midnightClock';
import {chestReady,chooseMidnight,midnightGoal,midnightPaths,midnightPhase,midnightState,midnightTitle,midnightVisible,midnightWindow,openMidnightChest,updateMidnight,wearMidnight} from '../src/saga/midnight';
import {Fireworks} from '../src/ui/midnight/fireworks';
import {installHeadless} from '../scripts/sim/bot';
import type {Player} from '../src/core/types';

installHeadless();
/** One save of the game: the change is applied to a copy and the event looks at both. */
const save=(p:Player,change:(draft:Player)=>unknown,phase:'live'|'soon'|'over'|'off'='live')=>{
 const draft=structuredClone(p);change(draft);
 const saga=updateMidnight(p,draft,phase);
 return saga?{...draft,saga}:draft;
};
const win=(mode='campaign')=>(p:Player)=>bumpCount(p,'win:'+mode);

test('the season opens and closes at midnight in Kyiv, and the switch is off until the release',()=>{
 assert.equal(config.enabled,false);assert.equal(midnightEnabled,false);
 assert.equal(new Date(midnightWindow.start).toISOString(),'2026-12-31T22:00:00.000Z');
 assert.equal(midnightWindow.end-midnightWindow.start,7*86_400_000);
 const local=(ms:number)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',dateStyle:'short',timeStyle:'short'}).format(ms);
 assert.equal(local(midnightWindow.start),'01/01/2027, 00:00');assert.equal(local(midnightWindow.end),'08/01/2027, 00:00');
 assert.equal(midnightPhase(midnightWindow.start-1,true),'soon');assert.equal(midnightPhase(midnightWindow.start,true),'live');
 assert.equal(midnightPhase(midnightWindow.end-1,true),'live');assert.equal(midnightPhase(midnightWindow.end,true),'over');
 assert.equal(midnightPhase(midnightWindow.start,false),'off');
});
test('with the switch off nothing is written into the save',()=>{
 const p=freshPlayer();
 useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
 assert.ok(useGame.getState().mutate(win()));
 assert.equal(useGame.getState().p.saga?.box[config.id],undefined);
 assert.equal(chooseMidnight(p,'defender','off'),false);assert.equal(midnightVisible(p,'off'),false);
});
test('seven victories in any PvE mode light the garland once each',()=>{
 let p=freshPlayer();
 p=save(p,win());assert.deepEqual(midnightState(p).done,{},'nothing counts before a path is chosen');
 p=save(p,d=>chooseMidnight(d,'defender','live'));
 for(const mode of ['campaign','farm','dungeon','darkness'])p=save(p,win(mode));
 assert.equal(midnightState(p).done.defender,4);
 p=save(p,win('arena'));p=save(p,d=>{d.gold+=5});
 assert.equal(midnightState(p).done.defender,4,'the Arena and ordinary saves do not count');
 p=save(p,win(),'over');p=save(p,win(),'soon');
 assert.equal(midnightState(p).done.defender,4,'only during the season');
 assert.equal(openMidnightChest(p,'defender','live'),false);
 for(let i=0;i<9;i++)p=save(p,win());
 assert.equal(midnightState(p).done.defender,midnightGoal('defender'));
 assert.equal(chestReady(p),'defender');
});
test('a restored save with other counters is not a victory',()=>{
 let p=freshPlayer();p=save(p,d=>chooseMidnight(d,'defender','live'));
 p=save(p,d=>{sagaOf(d).n['win:campaign']=40});
 p=save(p,d=>{sagaOf(d).n['win:campaign']=3});
 assert.deepEqual(midnightState(p).done,{});
});
test('road finds belong to the pathfinder; another path keeps what is done',()=>{
 let p=freshPlayer();p.world=freshWorld(5);
 p=save(p,d=>chooseMidnight(d,'defender','live'));p=save(p,win());
 p=save(p,d=>chooseMidnight(d,'seeker','live'));
 for(const kind of ['cache','caravan','altar'] as const)p=save(p,d=>{d.world!.counts[kind]=(d.world!.counts[kind]??0)+1});
 p=save(p,win());
 assert.deepEqual(midnightState(p).done,{defender:1,seeker:3});
 p=save(p,d=>chooseMidnight(d,'defender','live'));p=save(p,win());
 assert.deepEqual(midnightState(p).done,{defender:2,seeker:3});
});
test('the chest opens once, gives only a title and survives the season, a reload and an old version',()=>{
 let p=freshPlayer();p=save(p,d=>chooseMidnight(d,'defender','live'));
 for(let i=0;i<7;i++)p=save(p,win());
 assert.equal(midnightVisible(p,'over'),true,'an earned chest waits after the end');
 const before=structuredClone(p);
 assert.equal(openMidnightChest(p,'defender','over'),true);
 assert.equal(openMidnightChest(p,'defender','over'),false,'no second time');
 assert.equal(midnightTitle(p),'defender');assert.equal(midnightVisible(p,'over'),false);
 const {saga:a,...restA}=before,{saga:b,...restB}=p;
 assert.deepEqual(restA,restB,'no currency, item or stat changed');
 assert.deepEqual({...a,box:{...a!.box,[config.id]:0}},{...b,box:{...b!.box,[config.id]:0}});
 const restored=parseSave(JSON.stringify(p))!;
 assert.deepEqual(midnightState(restored),midnightState(p));
 assert.equal(wearMidnight(restored),true);assert.equal(midnightTitle(restored),undefined);
 assert.equal(wearMidnight(restored,'seeker'),false,'only an earned title');
 assert.equal(wearMidnight(restored,'defender'),true);
});
test('a damaged record never breaks the save',()=>{
 for(const raw of [null,5,'x',[],{done:5,chests:'a',path:'zeus',wear:'hero'},{done:{defender:-3,seeker:1e9},chests:['zeus','seeker'],wear:'seeker'}]){
  const p=freshPlayer();sagaOf(p).box[config.id]=raw;
  const state=midnightState(parseSave(JSON.stringify(p))!);
  assert.ok((state.done.defender??0)===0&&(state.done.seeker??0)<=3);assert.equal(state.path,undefined);
 }
});
test('the clock follows the server only when the device is clearly wrong',()=>{
 const now=Date.UTC(2027,0,1,10);
 assert.equal(clockOffset(new Date(now).toUTCString(),now-100,now+100),0);
 assert.equal(clockOffset(new Date(now).toUTCString(),now-86_400_000,now-86_400_000),86_400_500);
 for(const bad of [null,'','soon'])assert.equal(clockOffset(bad,now,now+50),0);
 assert.equal(clockOffset(new Date(now).toUTCString(),now+50,now),0);
});
test('both languages have every text, and the paths still closed are not offered',()=>{
 assert.deepEqual(Object.keys(copy.ru),Object.keys(copy.en));
 assert.ok(Object.values(copy.en).every(text=>text&&!/[А-Яа-яЁё]/.test(text)));
 for(const path of midnightPaths)assert.equal(chooseMidnight(freshPlayer(),path,'live'),config.open.includes(path));
});
test('fireworks end by themselves',()=>{
 const show=new Fireworks(400,300,()=>.5);show.launch(8);assert.ok(show.busy);
 let steps=0;while(show.busy&&steps++<600)show.step(1/60);
 assert.ok(!show.busy&&steps<330,'the canvas stops working within 5.5 s');
});
