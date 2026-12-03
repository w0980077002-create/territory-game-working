import {beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {freshPlayer,SAVE_KEY,useGame} from '../src/core/store';
import {resetTrackOnce,setAnalyticsSink,trackOnce,type AnalyticsData,type AnalyticsKind} from '../src/core/analyticsBus';
import {chaositeBand,firstWinBonus,realmEvents,realmMoment,realmOpenData} from '../src/core/measures';
import {REALM_COST,roomReward,ROOMS,newRealmRun,realmDefeat} from '../src/dark/realm';
import {realmBox as boxOfRealm} from '../src/dark/realm';
import {checkoutOutcome,invoiceGate} from '../src/ui/shopMeasure';
import {createAnalytics} from '../src/community/analytics';
import {readFileSync} from 'node:fs';

// Measurements of #81: events observe the saved game; they never grant, spend or carry personal data.
const saved=new Map<string,string>();
let failKey='';
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>saved.get(k)??null,
 setItem:(k:string,v:string)=>{if(k===failKey)throw Error('full');saved.set(k,v)},removeItem:(k:string)=>saved.delete(k)}});
let events:[AnalyticsKind,AnalyticsData][]=[];
beforeEach(()=>{
 saved.clear();failKey='';events=[];resetTrackOnce();
 setAnalyticsSink((kind,data)=>events.push([kind,data]));
 useGame.setState({p:freshPlayer(),panel:null,toast:'',storageError:false,recoveryRequired:false});
});
const G=()=>useGame.getState();

test('chapter reward: reported after the save with mission, stage, first or repeat and gems; nothing on a failed save', () => {
 G().mutate(p=>{p.bosses=2;p.stage=3});
 const gems=G().p.gems;
 failKey=SAVE_KEY;G().claim('mission');
 assert.deepEqual(events,[],'no event when the save failed');
 failKey='';G().claim('mission');
 assert.deepEqual(events,[['chapter_reward',{mission:1,stage:3,first:true,gems:G().p.gems-gems}]]);
 G().claim('mission');
 assert.equal(events.length,2);
 const repeat=(events as [AnalyticsKind,AnalyticsData][])[1][1];
 assert.deepEqual(repeat,{mission:2,stage:3,first:false,gems:repeat.gems});
 assert.ok((repeat.gems as number)>0,'the repeat reward gives gems too');
 G().claim('mission');assert.equal(events.length,2,'a double tap reports nothing new');
});

test('Царство тьмы: Chaosite bands, 4 versus 5 Chaosite, first clear versus repeat', () => {
 assert.deepEqual([0,4,5,24,25,99,100,999,1000].map(chaositeBand),['0-4','0-4','5-24','5-24','25-99','25-99','100-999','100-999','1000+']);
 assert.equal(REALM_COST,5);
 const p=freshPlayer();p.darkFloor=3;p.chaosite=4;
 assert.deepEqual(realmOpenData(p),{band:'0-4',floor:3,first:true,short:1});
 p.chaosite=5;assert.deepEqual(realmOpenData(p),{band:'5-24',floor:3,first:true,short:0});
 boxOfRealm(p).sel=2;assert.deepEqual(realmOpenData(p),{band:'5-24',floor:2,first:false,short:0});
 // The realm screen reports once per app session.
 assert.equal(trackOnce('realm_open','realm_open',realmOpenData(p)),true);
 assert.equal(trackOnce('realm_open','realm_open',realmOpenData(p)),false);
 assert.equal(events.length,1);
});

test('the first-win line comes from the same formula that grants the reward', () => {
 for(const floor of [1,5,10,25]){
  const b=firstWinBonus(floor),lord=roomReward(floor,ROOMS,true);
  assert.equal(b.items,lord.items);assert.equal(b.gemGuaranteed,lord.gemChance>=1);
 }
 assert.deepEqual(firstWinBonus(1),{items:2,gemGuaranteed:true,repeatItems:1,repeatGemChance:.6});
 const src=readFileSync('src/ui/DarkPanels.tsx','utf8');
 assert.match(src,/firstWinText\(floor\)/);assert.doesNotMatch(src,/Первая победа: 2/,'no hand-written numbers');
});

test('a run counts as started once it is in the saved state, and as finished once a result is recorded', () => {
 const p=freshPlayer();p.darkFloor=2;
 const idle=realmMoment(p);
 const box=boxOfRealm(p);box.run=newRealmRun(2,'fury','run-1');
 const running=realmMoment(p);
 assert.deepEqual(realmEvents(idle,running),[['realm_run',{phase:'start',floor:2,first:true}]]);
 assert.deepEqual(realmEvents(running,running),[],'a reload of the same state reports nothing');
 realmDefeat(p);
 const ended=realmMoment(p);
 assert.deepEqual(realmEvents(running,ended),[['realm_run',{phase:'finish',floor:2,first:true,win:false,rooms:0}]]);
 assert.deepEqual(realmEvents(ended,ended),[]);
 // A result already on screen when the app starts is not a new finish.
 assert.deepEqual(realmEvents(ended,{...ended}),[]);
});

test('Shop: the client callback is reported with its order, never as a purchase; one invoice per double tap', () => {
 const order='0f8e5a2c-1111-4222-8333-444455556666';
 assert.equal(checkoutOutcome('bundle-d1-s',order,'cancelled'),true);
 assert.equal(checkoutOutcome('bundle-d1-s',undefined,'paid'),false,'without a server order nothing is reported');
 assert.equal(checkoutOutcome('bundle-d1-s','123','paid'),false);
 checkoutOutcome('bundle-d1-s',order,'weird');
 assert.deepEqual(events,[['checkout',{sku:'bundle-d1-s',order,result:'cancelled'}],['checkout',{sku:'bundle-d1-s',order,result:'failed'}]]);
 assert.ok(events.every(([kind])=>kind!=='purchase'));
 const gate=invoiceGate();
 assert.equal(gate.enter(),true);assert.equal(gate.enter(),false,'second tap ignored');gate.leave();assert.equal(gate.enter(),true);
 // Offers: each SKU once per session.
 assert.equal(trackOnce('offer:bundle-d1-s','offer_view',{sku:'bundle-d1-s',from:'shop'}),true);
 assert.equal(trackOnce('offer:bundle-d1-s','offer_view',{sku:'bundle-d1-s',from:'chest'}),false);
 // Stars buy flows no longer send the client-side «purchase».
 for(const file of ['src/ui/ShopBundles.tsx','src/ui/StarsStore.tsx','src/ui/AssortmentPanel.tsx'])
  assert.doesNotMatch(readFileSync(file,'utf8'),/track\('purchase'/,file);
});

test('analytics tokens keep order ids whole and bands as sent', () => {
 const a=createAnalytics(async()=>{});
 a.add('checkout',{sku:'bundle-d1-s',order:'0f8e5a2c-1111-4222-8333-444455556666',result:'paid'});
 a.add('realm_open',{band:'1000+',floor:3,first:true,short:0});
 assert.equal(a.queue[0].data.order,'0f8e5a2c-1111-4222-8333-444455556666');
 assert.equal(a.queue[1].data.band,'1000+','the server accepts only its five band names');
});

test('a cancelled invoice reaches the server even when the Mini App is closed right after it', async () => {
 const {mock}=await import('node:test');
 mock.timers.enable({apis:['setTimeout']});
 try{
  const sent:{events:Record<string,unknown>[];closing:boolean}[]=[];
  const a=createAnalytics(async(events,closing)=>{sent.push({events:events as Record<string,unknown>[],closing})});
  a.add('shop_open',{from:'shop'});
  mock.timers.tick(5000);
  assert.equal(sent.length,0,'ordinary events wait for the regular tick');
  const order='cc557d8f-edd2-4b8f-b53c-1c3b08df778c';
  a.add('checkout',{sku:'bundle-d4-m',order,result:'cancelled'});
  a.add('checkout',{sku:'bundle-d4-m',order,result:'cancelled'});
  mock.timers.tick(999);assert.equal(sent.length,0);
  mock.timers.tick(1);await new Promise(r=>setImmediate(r));
  assert.equal(sent.length,1,'one request within a second of Telegram\'s callback');
  assert.deepEqual(sent[0].events.map(e=>e.kind),['shop_open','checkout','checkout']);
  assert.equal(sent[0].closing,false);
  assert.equal(a.queue.length,0);
  // Closing the app: what is left goes out as a keepalive request.
  a.add('session',{seconds:12});
  await a.flush(true);
  assert.deepEqual(sent.map(s=>s.closing),[false,true]);
 }finally{mock.timers.reset()}
});

test('an urgent flush asked for during another send runs right after it', async () => {
 let release=()=>{};
 const sent:object[][]=[];
 const a=createAnalytics(events=>{sent.push(events);return sent.length===1?new Promise<void>(r=>{release=r}):Promise.resolve()});
 a.add('enter',{first:false});
 const first=a.flush();
 a.add('checkout',{sku:'bundle-d4-m',order:'cc557d8f-edd2-4b8f-b53c-1c3b08df778c',result:'cancelled'});
 await a.flush();  // in flight: remembered, not dropped
 release();await first;
 assert.equal(sent.length,2);assert.equal((sent[1][0] as {kind:string}).kind,'checkout');
});
