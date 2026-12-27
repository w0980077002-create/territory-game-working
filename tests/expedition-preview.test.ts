import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canStartExpedition,chooseExpeditionEnding,expeditionDay,expeditionProgress,finishExpedition,parseExpedition,startExpedition} from '../src/saga/expeditionPreview';
const d='2026-12-27',tomorrow='2026-12-28',c=(campaign:number,bosses:number)=>({campaign,bosses});
test('forest escort needs new real victories on both separate legs; no double completion',()=>{
 const start=startExpedition(null,'forest',c(10,2),d)!;
 assert.equal(expeditionProgress(start,c(12,2)).ready,false);
 assert.equal(chooseExpeditionEnding(start,'escort',c(12,2)),null);
 assert.equal(expeditionProgress(start,c(13,2)).ready,true);
 const next=chooseExpeditionEnding(start,'escort',c(13,2))!;
 assert.equal(expeditionProgress(next,c(13,2)).value,0);
 assert.equal(chooseExpeditionEnding(next,'scout',c(18,3)),null);
 assert.equal(finishExpedition(next,c(14,2),d),null);
 const done=finishExpedition(next,c(15,2),d)!;
 assert.equal(done.finished,d);assert.equal(finishExpedition(done,c(20,4),d),null);
 assert.equal(canStartExpedition(done,d),false);assert.equal(canStartExpedition(done,tomorrow),true);
 assert.deepEqual(parseExpedition(JSON.stringify(done)),done);
});
test('bridge scout counts bosses, never ordinary encounters; active route survives midnight',()=>{
 const s=startExpedition(null,'bridge',c(10,4),d)!;assert.equal(expeditionProgress(s,c(40,4)).ready,false);
 assert.equal(canStartExpedition(s,tomorrow),false);
 const second=chooseExpeditionEnding(s,'scout',c(41,5))!;
 assert.equal(expeditionProgress(second,c(50,5)).ready,false);
 assert.equal(finishExpedition(second,c(60,6),'2026-12-26'),null);
 const done=finishExpedition(second,c(60,6),tomorrow)!;
 assert.equal(canStartExpedition(done,tomorrow),false);
 assert.equal(canStartExpedition(done,'2026-12-29'),true);
 assert.deepEqual(parseExpedition(JSON.stringify(second)),second);
});
test('invalid local preview state, counters and clock rollbacks never silently count as victory',()=>{
 const s=startExpedition(null,'forest',c(10,5),d)!;
 assert.equal(expeditionProgress(s,c(8,4)).value,0);
 assert.equal(parseExpedition('{"v":1}'),null);
 assert.equal(parseExpedition(JSON.stringify({...s,choice:'escort'})),null);
 assert.equal(parseExpedition(JSON.stringify({...s,day:'2026-02-31'})),null);
 assert.equal(startExpedition(null,'forest',c(NaN,0),d),null);
 assert.equal(expeditionDay(Date.UTC(2026,11,27,23,59)),d);
});
