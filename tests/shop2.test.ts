import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import catalog from '../src/data/shop-bundles.json';
import {FUNDS,claimFund,fundClaims} from '../src/core/heroFund';
import {giftReward,hornRoomShort} from '../src/saga/gift';
import {freshPlayer} from '../src/core/store';
import {regionMaterial} from '../src/saga/rewards';
import {VIP_GIFT} from '../src/core/vip';

type Item={sku:string;stars:number;cadence:string;value:number;gift:Record<string,unknown>;fund:number|null};
const items=catalog as unknown as Item[];
const bySku=new Map(items.map(i=>[i.sku,i]));

test('the catalog is the approved version 3: 45 offers at the agreed Stars prices', () => {
 assert.equal(items.length,45);
 const price:Record<string,number>={'bundle-starter':250,'bundle-fund-1':500,'bundle-fund-2':500,'bundle-fund-3':500,
  'bundle-w-forge':250,'bundle-w-summon':500,'bundle-w-relic':500,'bundle-w-treasury':1000,'bundle-m-jarl':2500,
  'bundle-p-ladya':1500,'bundle-p-konung':3000,'bundle-p-odin':5000,
  'bundle-c-cup':100,'bundle-c-skald':250,'bundle-c-feast':600,'bundle-c-treasury':750,'bundle-c-valhalla':3000};
 for(const [sku,stars] of Object.entries(price))assert.equal(bySku.get(sku)?.stars,stars,sku);
 for(let d=1;d<=7;d++){
  assert.deepEqual(['s','m','l','set'].map(k=>bySku.get(`bundle-d${d}-${k}`)?.stars),[50,100,150,300]);
 }
 // Premium tiers bring more value per Star the higher they go; the $50 set has no seals or relic shards.
 const per=(sku:string)=>bySku.get(sku)!.value/bySku.get(sku)!.stars;
 assert.ok(per('bundle-p-ladya')<per('bundle-p-konung')&&per('bundle-p-konung')<per('bundle-p-odin'));
 const jarl=bySku.get('bundle-m-jarl')!.gift as {res?:Record<string,number>};
 assert.equal(jarl.res?.seal,undefined);assert.equal(jarl.res?.shard,undefined);
 // The migration seeds exactly this catalog.
 const sql=readFileSync('supabase/migrations/20261201000000_vvr_shop2.sql','utf8');
 for(const i of items)assert.ok(sql.includes(`('${i.sku}','gems',`)&&sql.includes(`,${i.stars},0,`),i.sku);
});

test('hero fund steps add up to the approved fund contents and stay within reachable stages', () => {
 for(const fund of FUNDS){
  const item=bySku.get(fund.sku)!,gift=item.gift as {gems:number;res:{seal:number;shard:number;ess?:number}};
  const sum=(key:'gems'|'seal'|'shard'|'ess')=>fund.steps.reduce((n,s)=>n+(key==='gems'?s.paid.gems??0:s.paid.res?.[key]??0),0);
  assert.equal(sum('gems'),gift.gems);assert.equal(sum('seal'),gift.res.seal);assert.equal(sum('shard'),gift.res.shard);
  assert.equal(sum('ess'),gift.res.ess??0);
  assert.equal(fund.steps.reduce((n,s)=>n+(s.free.gems??0),0),300);
  assert.equal(fund.steps.reduce((n,s)=>n+(s.free.res?.seal??0),0),3);
  assert.ok(Math.max(...fund.steps.map(s=>s.stage))<=700);
 }
});

test('fund steps are claimed once, only when reached, and the paid track only when bought', () => {
 const p=freshPlayer(),fund=FUNDS[0];
 p.stage=45;
 const free=fundClaims(p,fund,[]);
 assert.deepEqual(free.map(c=>c.step),[0,1]);  // stage 40 has no free rewardassert.ok(free.every(c=>c.track==='free'));
 const gems=p.gems;claimFund(p,fund,[]);
 assert.equal(p.gems,gems+50);
 assert.equal(fundClaims(p,fund,[]).length,0);
 const paid=fundClaims(p,fund,[1]);
 assert.equal(paid.length,3);assert.ok(paid.every(c=>c.track==='paid'));
 claimFund(p,fund,[1]);
 assert.equal(p.gems,gems+50+200+250+300);
 assert.equal(fundClaims(p,fund,[1]).length,0);
});

test('a Shop letter gives region materials of the current region and the save resources', () => {
 const p=freshPlayer();p.stage=120;
 const r=giftReward({gems:5,regionMats:9,solo:{scroll:7,awake:2}},p);
 assert.deepEqual(r.mats,{[regionMaterial(p)]:9});
 assert.deepEqual(r.solo,{scroll:7,awake:2});
});

test('a letter with more Horn charges than the Horn can hold waits instead of losing them', () => {
 const p=freshPlayer();const now=Date.now();
 p.horn=50;p.hornAt=now;
 assert.equal(hornRoomShort(p,{horn:50},now),0);
 p.horn=0;
 assert.equal(hornRoomShort(p,{horn:50},now),undefined);
});

test('the monthly card gift is a seal, 30 gems and 2 Horn charges a day', () => {
 assert.deepEqual(VIP_GIFT,{res:{seal:1},gems:30,horn:2});
});
