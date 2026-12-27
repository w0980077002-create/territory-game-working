import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VIP_GIFT} from '../src/core/vip';
import {giftReward,type AdminGift} from '../src/saga/gift';
import {heroTracks} from '../src/saga/soloProgress';
import {dailyGift} from '../src/saga/events';

const read=(path:string)=>readFileSync(path,'utf8');
const catalog:{sku:string;stars:number;max_stage:number|null;title:string;value:number;gift:AdminGift}[]=JSON.parse(read('src/data/shop-bundles.json'));
const html=read('docs/qa/phase2/offers/preview.html');
const plans:Record<string,number[][]>=JSON.parse(html.match(/const plans=(.*);/)![1]);
const weights:number[]=JSON.parse(html.match(/const weights=(.*);/)![1]);

test('offline study reflects all 45 offers and has no payment or storage path',()=>{
 const report=read('docs/qa/phase2/offers/README.md');
 assert.equal(new Set(catalog.map(b=>b.sku)).size,45);
 for(const b of catalog){
  assert.ok(report.includes('|'+b.sku+'|'+b.title+'|'+b.stars+'|'));
  assert.ok(report.includes(JSON.stringify(b.gift)));
 }
 assert.doesNotMatch(html,/fetch\(|Storage|document.cookie|src=|href=|XMLHttpRequest|<form|invoice|WebSocket/i);
 assert.match(html,/connect-src 'none'/);
});
test('three day splits use catalog weights and actual gift conversion at two stages',()=>{
 assert.deepEqual(weights,[100,2,267,2000,750]);
 const b=catalog.find(i=>i.sku==='bundle-starter')!;
 assert.equal(b.max_stage,100);
 assert.equal(b.stars,250);
 for(const [price,expected,value] of [[50,[120,3000,45,3,0],36015],[150,[360,9000,135,7,10],111545],[250,[1000,20000,100,10,20],b.value*100]] as const){
  const days=plans[price];assert.equal(days.length,3);
  const total=weights.map((_,i)=>days.reduce((s,d)=>s+d[i],0));
  assert.deepEqual(total,expected);
  assert.equal(total.reduce((s,v,i)=>s+weights[i]*v,0),value);
  for(const stage of [1,21]){
   const [gems,gold,regionMats,seal,shard]:number[]=total;
   const r=giftReward({gems,gold,regionMats,res:{seal,shard}},{stage});
   assert.equal(Object.values(r.mats!)[0],regionMats);
   if(price===250)assert.deepEqual(r,giftReward(b.gift,{stage}));
  }
 }
 assert.notDeepEqual(giftReward(b.gift,{stage:1}).mats,giftReward(b.gift,{stage:21}).mats);
});
test('free alternatives and existing card use actual reward functions',()=>{
 const adventure=heroTracks.find(t=>t.id==='adventure')!;
 assert.deepEqual(adventure.targets.slice(0,3),[1,5,15]);
 assert.deepEqual([0,1,2].map(i=>adventure.reward(i).res?.seal),[1,2,3]);
 const gift=dailyGift().base;assert.ok(gift.gold>0&&gift.gems>0);
 assert.deepEqual(VIP_GIFT,{gems:30,res:{seal:1},horn:2});
});
