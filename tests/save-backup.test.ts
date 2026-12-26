import {test} from 'node:test';
import assert from 'node:assert/strict';

const stored=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>stored.get(k)??null,setItem:(k:string,v:string)=>{stored.set(k,v)},removeItem:(k:string)=>{stored.delete(k)}}});
const {useGame}=await import('../src/core/store');
const {savedTime,storeCopies}=await import('../src/core/conflictBackup');

/** Behaves like vvr.snapshot_store: copies are only added, and only after the revision the caller has seen. */
function server(){
 const rows:string[]=[];
 return {rows,read:async()=>rows.length?{revision:rows.length,raw:rows[rows.length-1]}:null,
  store:async(expected:number,_id:string,raw:string)=>{
   if(expected!==rows.length)throw Object.assign(Error('conflict'),{status:409});
   if(rows[rows.length-1]!==raw)rows.push(raw);
   return rows.length;
  }};
}

test('both copies of a conflict reach the server before the choice, the further one last',async()=>{
 stored.clear();const s=server();s.rows.push('an earlier copy');
 assert.equal(await storeCopies(['stage 56','stage 750'],s),2);
 assert.deepEqual(s.rows,['an earlier copy','stage 56','stage 750'],'nothing on the server is replaced');
});

test('the same question on the next launch stores nothing twice',async()=>{
 stored.clear();const s=server();
 await storeCopies(['stage 56','stage 750'],s);
 assert.equal(await storeCopies(['stage 750','stage 56','stage 56'],s),0);
 assert.equal(s.rows.length,2);
});

test('a copy added by another device in between is kept and the backup goes on after it',async()=>{
 stored.clear();const s=server();let first=true;
 const racing={read:s.read,store:async(expected:number,id:string,raw:string)=>{if(first){first=false;s.rows.push('other device')}return s.store(expected,id,raw)}};
 await storeCopies(['stage 56','stage 750'],racing);
 assert.deepEqual(s.rows,['other device','stage 56','stage 750']);
});

test('a copy that did not get through is sent the next time',async()=>{
 stored.clear();const s=server();let online=false;
 const flaky={read:s.read,store:async(expected:number,id:string,raw:string)=>{if(!online&&raw==='stage 750')throw Error('offline');return s.store(expected,id,raw)}};
 await assert.rejects(storeCopies(['stage 56','stage 750'],flaky));
 online=true;assert.equal(await storeCopies(['stage 56','stage 750'],flaky),1);
 assert.deepEqual(s.rows,['stage 56','stage 750']);
});

test('the window shows a date only when the copy really has one',()=>{
 const at=new Date(2026,11,24,10,5).getTime();
 assert.equal(savedTime(at,at),'24.12.2026 10:05');
 for(const bad of [undefined,0,NaN,'x',at+3*86_400_000])assert.equal(savedTime(bad,at),undefined);
});

test('opening the game or changing a setting does not make an old copy look freshly played',()=>{
 const played=Date.UTC(2026,11,1);
 useGame.setState(s=>({p:{...s.p,savedAt:played,playedAt:undefined}}));
 assert.ok(useGame.getState().mutate(p=>{p.gold+=1}));
 assert.equal(useGame.getState().p.playedAt,played);assert.ok(useGame.getState().p.savedAt>played);
 assert.ok(useGame.getState().mutate(p=>{p.kills+=1}));
 assert.ok(useGame.getState().p.playedAt!>played);
});
