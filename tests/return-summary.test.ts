import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installHeadless} from '../scripts/sim/bot';
import {freshPlayer,useGame,refill,parseSave} from '../src/core/store';
import {previewMine,mineBufferHours} from '../src/core/mine';
import {starterShipyard,shipClaimable,claimShips} from '../src/core/shipyard';
import {returnSummary} from '../src/ui/returnEstimate';
import {dayOf} from '../src/saga/quests';

installHeadless();
test('short, capped, backward and UTC reads match collectors on two copies',()=>{
 const start=Date.UTC(2026,5,30,23,59);
 const p=freshPlayer();
 Object.assign(p,{mineAt:start,horn:1,hornAt:start,daily:dayOf(start),shipyard:starterShipyard(start)});
 for(const ms of [0,1000,120000,3600000,30*86400000,-3600000]){
  const now=start+ms,other=parseSave(JSON.stringify(p))!,before=structuredClone(p);
  const s=returnSummary(p,now,true);
  assert.deepEqual(returnSummary(other,now,true),s);
  assert.deepEqual(returnSummary(p,now,true),s);
  assert.deepEqual(s.mine,previewMine(start,now));
  assert.equal(s.mineWait,Math.max(0,mineBufferHours*3600000-ms));
  assert.equal(s.local?.amount,shipClaimable(p.shipyard!,now));
  refill(other,now);assert.equal(s.horn,other.horn);
  assert.equal(s.giftReady,dayOf(now)!==p.daily);
  assert.equal(returnSummary(p,now,false).local,null);
  assert.deepEqual(p,before);
 }
 assert.equal(claimShips(p,start+3600000),1);
 assert.equal(claimShips(p,start+3600000),0);
 assert.equal(returnSummary({...freshPlayer(),shipyard:undefined},start,true).local,null);
});
test('quota failure rolls back and a second mine claim cannot double the preview',()=>{
 const p=freshPlayer();p.mineAt=Date.now()-86400000;
 const before=structuredClone(p),expected=returnSummary(p,Date.now(),true);
 useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
 const original=localStorage.setItem;
 try{
  localStorage.setItem=()=>{throw Error('quota')};
  useGame.getState().claim('mine');
  assert.deepEqual(useGame.getState().p,before);
 }finally{localStorage.setItem=original}
 useGame.getState().claim('mine');useGame.getState().claim('mine');
 const after=useGame.getState().p;
 assert.equal(after.gold,before.gold+expected.mine.gold);
 assert.equal(after.chaosite,before.chaosite+expected.mine.chaosite);
});
