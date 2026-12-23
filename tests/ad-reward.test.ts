import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AD_LIMITS,AD_PLACES,adReward,applyAdReceipts} from '../src/core/adReward';
import {freshPlayer} from '../src/core/store';
import {readFileSync} from 'node:fs';

test('each provider-confirmed view gives its bonus once, within the limit of its place', () => {
 const p=freshPlayer(),gold=p.gold;
 assert.deepEqual(adReward(p,'privileges',1),{gold:300});
 const receipts=Array.from({length:10},(_,i)=>({attempt:'a'+i,day:'2026-11-30',n:i+1}));
 assert.equal(applyAdReceipts(p,receipts).length,10,'Privileges: ten views a day');
 assert.equal(p.gold,gold+900);
 assert.deepEqual(applyAdReceipts(p,receipts),[],'repeats give nothing');
 assert.deepEqual(applyAdReceipts(p,[{attempt:'a11',day:'2026-11-30',n:11}]),[],'more than 10 a day is ignored');
 assert.equal(applyAdReceipts(p,[{attempt:'f1',day:'2026-11-30',n:1,place:'forge'}]).length,1);
 assert.deepEqual(applyAdReceipts(p,[{attempt:'f2',day:'2026-11-30',n:4,place:'forge'}]),[],'forge: three a day');
 assert.deepEqual(applyAdReceipts(p,[{attempt:'z',day:'2026-11-30',n:1,place:'casino'}]),[],'unknown place');
});

test('ad bonuses use existing resources only and stay small against the cheapest paid gift', () => {
 const p=freshPlayer();
 // Gem values of the Shop 2.0 catalogue; a day of every view stays near one 50 ⭐ gift (≈ 250; owner, 22.12.2026).
 const value=(r:ReturnType<typeof adReward>)=>(r.gold??0)/50+(r.horn??0)+(r.chaosite??0)*1.4+
  Object.values(r.mats??{}).reduce((n,k)=>n+k*2.67,0)+(r.res?.ess??0)*2.5+(r.solo?.soul??0)*2+(r.solo?.awakeShard??0)*1.2+(r.solo?.wing??0)*1.2;
 let day=0;
 for(const place of AD_PLACES)for(let n=1;n<=AD_LIMITS[place];n++){
  const r=adReward(p,place,n);
  assert.equal(r.gems,undefined);assert.equal(r.res?.seal,undefined);assert.equal(r.res?.shard,undefined);
  assert.ok(value(r)>=2&&value(r)<=10,place+' '+n);
  day+=value(r);
 }
 assert.ok(day<=275,String(day));
 // Two listed days of receipts fit into the 80 kept in the save, so a trimmed one can never be given twice.
 assert.ok(2*AD_PLACES.reduce((n,place)=>n+AD_LIMITS[place],0)<=80);
 // The server holds the same limits.
 const sql=readFileSync('supabase/migrations/20261222010000_vvr_ad_limits.sql','utf8');
 for(const place of AD_PLACES)assert.match(sql,new RegExp(`'${place}' then ${AD_LIMITS[place]}\\b`));
});

test('old ad receipts are trimmed so the save does not grow forever', () => {
 const p=freshPlayer();
 for(let i=0;i<100;i++)applyAdReceipts(p,[{attempt:'x'+i,day:'d',n:1}]);
 assert.equal(p.claimed.filter(id=>id.startsWith('ad:')).length,80);
 assert.ok(p.claimed.includes('ad:x99')&&!p.claimed.includes('ad:x0'));
});
