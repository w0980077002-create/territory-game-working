import {readFileSync} from 'node:fs';
import {acquisitionSource} from '../src/core/analyticsBus';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAnalytics,cleanErrorMessage,ANALYTICS_BATCH} from '../src/community/analytics';

test('client analytics sends bounded batches with relative times and retries after a failure',async()=>{
 let now=1_000_000;const sent:object[][]=[];let fail=false;
 const a=createAnalytics(async events=>{if(fail)throw new Error('offline');sent.push(events)},()=>now);
 for(let i=0;i<30;i++)a.add('battle',{mode:'Campaign',win:true,seconds:12,stage:i+1});
 now+=5000;
 await a.flush();
 assert.equal(sent.length,1);
 assert.equal(sent[0].length,ANALYTICS_BATCH);
 const {id,...first}=sent[0][0] as {id:string};
 assert.match(id,/^[0-9a-f-]{36}$/);
 assert.deepEqual(first,{kind:'battle',session:a.session,ago:5,mode:'campaign',win:true,seconds:12,stage:1});
 fail=true;await a.flush();
 assert.equal(a.queue.length,5,'failed batch stays queued');
 fail=false;await a.flush();
 assert.equal(sent.length,1,'retry waits a minute');
 now+=60_000;await a.flush();
 assert.equal(sent.length,2);assert.equal(a.queue.length,0);
});

test('client errors carry no addresses or ids and are capped per code',()=>{
 assert.equal(cleanErrorMessage('Failed https://x.example/api?id=1 for user@mail.com id 123456789'),'Failed <url> for <email> id #');
 const a=createAnalytics(async()=>{});
 for(let i=0;i<8;i++)a.add('error',{code:'TypeError',message:'x '+i});
 assert.equal(a.queue.length,5);
 assert.deepEqual(a.queue[0].data,{code:'typeerror',message:'x 0'});
});

test('acquisition source keeps channel tags and hides inviters', () => {
 assert.equal(acquisitionSource('src_tgads_nov'),'tgads_nov');
 assert.equal(acquisitionSource('ref_0f8e5a2c-1111-4222-8333-444455556666'),'referral');
 assert.equal(acquisitionSource('src_Bad-Tag'),'direct');
 assert.equal(acquisitionSource('src_'+'x'.repeat(21)),'direct');
 assert.equal(acquisitionSource(null),'direct');
});

// #81 C2: the first entry and every other fact survive a lost send and an app restart, and a resend is recognisable.
const memoryStore=()=>{let raw='[]';return {load:()=>JSON.parse(raw),save:(q:object[])=>{raw=JSON.stringify(q)},get raw(){return raw}}};

test('lost first send: the entry queued on the first launch goes out on the next launch with its own session and id',async()=>{
 let now=5_000_000;const store=memoryStore();const sent:Record<string,unknown>[][]=[];
 // First launch: the entry is queued, then the page is gone before any send (no hide event, no timer).
 const first=createAnalytics(async()=>{throw new Error('never sent')},()=>now,store);
 first.add('enter',{version:'1.0',stage:1,source:'direct'});
 assert.equal(JSON.parse(store.raw).length,1,'the queue is kept outside the page');
 // Second launch 90 s later: its own entry and the first battle.
 now+=90_000;
 const second=createAnalytics(async events=>{sent.push(events as Record<string,unknown>[])},()=>now,store);
 second.add('enter',{version:'1.0',stage:1,source:'direct'});
 second.add('battle',{mode:'campaign',win:true,seconds:14,stage:1});
 await second.flush();
 const [lost,again,battle]=sent[0];
 assert.deepEqual([lost.kind,again.kind,battle.kind],['enter','enter','battle']);
 assert.equal(lost.session,first.session,'the first launch keeps its session');
 assert.equal(again.session,second.session);assert.notEqual(first.session,second.session);
 assert.equal(lost.ago,90,'placed when it happened');
 assert.ok(!('first' in lost)&&!('first' in again),'the client no longer claims a first entry; the server decides');
 assert.equal(new Set(sent[0].map(e=>e.id)).size,3);
 assert.equal(JSON.parse(store.raw).length,0);
});

test('a resend after a lost answer and after a restart carries the same ids, so the server stores each event once',async()=>{
 let now=7_000_000;const store=memoryStore();const seen:string[][]=[];
 // The server stored the batch but the answer was lost.
 const a=createAnalytics(async events=>{seen.push((events as {id:string}[]).map(e=>e.id));throw new Error('timeout')},()=>now,store);
 a.add('enter',{version:'1.0',stage:1,source:'direct'});a.add('battle',{mode:'campaign',win:true,seconds:9,stage:1});
 await a.flush();
 now+=61_000;await a.flush();
 assert.deepEqual(seen[1],seen[0],'retry in the same launch: same ids');
 // The app restarts before the retry succeeds.
 const b=createAnalytics(async events=>{seen.push((events as {id:string}[]).map(e=>e.id))},()=>now,store);
 await b.flush();
 assert.deepEqual(seen[2],seen[0],'retry after a restart: same ids');
 assert.equal(b.queue.length,0);
});

test('a second launch adds a new entry in a new session; old, foreign or broken queue entries are dropped',async()=>{
 const now=9_000_000_000;const sent:Record<string,unknown>[][]=[];
 const store={load:()=>[
   {id:'0f8e5a2c-1111-4222-8333-444455556666',session:'0f8e5a2c-1111-4222-8333-444455556667',kind:'enter',at:now-8*24*3600_000,data:{stage:1}},
   {id:'x',session:'y',kind:'enter',at:now,data:{}},null,'junk'],save(){throw new Error('quota')}};
 const a=createAnalytics(async events=>{sent.push(events as Record<string,unknown>[])},()=>now,store);
 assert.equal(a.queue.length,0,'a week-old entry would be misplaced by the server, so it is not sent');
 a.add('enter',{version:'1.0',stage:3,source:'direct'});
 await a.flush();
 assert.equal(sent[0].length,1,'storage errors do not stop sending');
});

test('the start-up entry no longer depends on a local first-entry flag', () => {
 const src=readFileSync('src/community/analytics.ts','utf8');
 assert.doesNotMatch(src,/analytics-entered/);
 assert.match(src,/track\('enter',\{version,stage:p\.stage,source:acquisitionSource\(startParam\)\}\)/);
});

test('fights are summed per mode: one «battles» fact per 5 minutes, at 50 fights, or when the page hides (ТЗ14)',async()=>{
 let now=2_000_000;const sent:Record<string,unknown>[][]=[];
 const a=createAnalytics(async events=>{sent.push(events as Record<string,unknown>[])},()=>now,undefined,{summarizeBattles:true});
 // The launch's first fight goes out on its own, as before: the first-entry funnel reads it.
 a.add('battle',{mode:'Campaign',win:true,seconds:12,stage:1});
 await a.flush();
 assert.deepEqual(sent.shift()!.map(e=>[e.kind,e.mode,e.session]),[['battle','campaign',a.session]]);
 for(let i=0;i<10;i++)a.add('battle',{mode:'Campaign',win:i!==3,seconds:30,stage:i+1});
 a.add('battle',{mode:'farm',win:true,seconds:5,stage:2});
 a.add('stage',{stage:11,level:4});
 await a.flush();
 assert.deepEqual(sent[0].map(e=>e.kind),['stage'],'nothing per fight; summaries wait');
 assert.equal(a.pendingBattles(),11);
 now+=5*60_000;await a.flush();
 const sums=sent[1].filter(e=>e.kind==='battles').map(({id:_id,session:_s,ago:_a,...rest})=>rest);
 assert.deepEqual(sums,[{kind:'battles',mode:'campaign',count:10,wins:9,seconds:300,stage:10},{kind:'battles',mode:'farm',count:1,wins:1,seconds:5,stage:2}]);
 for(let i=0;i<50;i++)a.add('battle',{mode:'campaign',win:true,seconds:1,stage:1});
 assert.equal(a.pendingBattles(),0,'the 50th fight closes the summary at once');
 a.add('battle',{mode:'arena',win:false,seconds:60,stage:1});
 await a.flush(true);
 assert.equal(a.pendingBattles(),0,'hiding the page sends every open summary');
 const all=sent.flat().filter(e=>e.kind==='battles');
 assert.equal(all.reduce((n,e)=>n+Number(e.count),0),62,'every fight is counted exactly once');
});

test('a newcomer’s first fight is sent within a second, later fights and other stages wait for the regular tick',async()=>{
 const sent:Record<string,unknown>[]=[];
 const fresh=createAnalytics(async e=>{sent.push(...e as Record<string,unknown>[])},undefined,undefined,{summarizeBattles:true});
 fresh.add('battle',{mode:'campaign',win:true,seconds:5,stage:1});
 fresh.add('battle',{mode:'campaign',win:true,seconds:5,stage:1});
 await new Promise(r=>setTimeout(r,1100));
 assert.deepEqual(sent.map(e=>e.kind),['battle']);assert.equal(fresh.pendingBattles(),1);
 const veteran=createAnalytics(async e=>{sent.push(...e as Record<string,unknown>[])},undefined,undefined,{summarizeBattles:true});
 veteran.add('battle',{mode:'campaign',win:true,seconds:5,stage:40});
 await new Promise(r=>setTimeout(r,1100));
 assert.equal(sent.length,1);assert.equal(veteran.queue.length,1);
});

test('TG.app listing only maps exact new launches, with legacy acquisition links intact',()=>{
 for(const param of ['listed_on_tg_app','src_tgapp'])assert.equal(acquisitionSource(param),'tgapp');
 for(const param of [undefined,null,'','listed_on_tg_app2','unknown'])assert.equal(acquisitionSource(param),'direct');
 assert.equal(acquisitionSource('ref_123'),'referral');
});

test('campaign tags preserve the src_ contract and never guess a channel from a bare label',()=>{
 for(const name of ['tcatalog','tgminigames','hammerloot30_meta','dog30_meta','hammerloot30_1234567','dog30_12345678901234']){
  assert.equal(acquisitionSource('src_'+name),name);
  assert.equal(acquisitionSource(name),'direct');
 }
 for(const invalid of ['src_hammerloot30_12345678','src_dog30_123456789012345','src_hammerloot30_*','src_dog30_*']){
  assert.equal(acquisitionSource(invalid),'direct');
 }
});
