/**
 * Game red diamonds on the W066 server (Shipyard, no withdrawal). The server owns the balance,
 * the drakkar levels and the production clock; the device only shows the state and applies
 * the summon seals of a confirmed trade once per operation. Separate from gems, gold, Stars and
 * the backed USDT ledger (redLedger.ts).
 */
import type {Player} from './types';
import {shipCapacity,type ShipyardState} from './shipyard';
import {addRes} from '../dark/rules';

export interface GameRedRules {perLevelHour:number;maxStoredHours:number;sealPrice:number;maxSeals:number;maxShips:number;maxLevel:number}
export interface GameRedReset {applied:string[];restored:string[]}
export interface GameRedOperation {id:string;kind:'claim'|'seal';delta:number;detail:{seals?:number;produced?:number};repeated:boolean}
export type GameRedState=
 |{status:'ok';balance:number;levels:number[];stored:number;rate:number;serverNow:string;rules:GameRedRules;reset:GameRedReset;
   result?:'ok'|'nothing'|'limit'|'insufficient';operation?:GameRedOperation}
 |{status:'disabled';reset:GameRedReset};

export interface RedResetMemory {applied:string[];restored:string[];backup:Record<string,{red:number;stored:number}>}

/** Levels of the old drakkars (no hull): reported once when the server account opens. */
export function legacyLevels(s:ShipyardState|undefined):number[]{
 const levels=(s?.ships??[]).filter(ship=>!ship.hull).map(ship=>ship.legacyLevel??ship.level)
  .filter(level=>Number.isInteger(level)&&level>=1&&level<=5).slice(0,3);
 return levels.length?levels:[1];
}

const sealReceipt=(operation:string)=>'gred:'+operation;
/** Seals of a confirmed trade reach the save exactly once, also when the answer is repeated. */
export function applyGameRedSeals(p:Player,operation:GameRedOperation|undefined):boolean{
 if(!operation||operation.kind!=='seal')return false;
 const seals=operation.detail.seals??0;
 if(!Number.isInteger(seals)||seals<1||seals>50||-operation.delta!==seals*20)return false;
 const id=sealReceipt(operation.id);
 if(p.claimed.includes(id))return false;
 addRes(p,'seal',seals);
 p.claimed.push(id);
 const own=p.claimed.filter(x=>x.startsWith('gred:'));
 if(own.length>30){const drop=new Set(own.slice(0,own.length-30));p.claimed=p.claimed.filter(x=>!drop.has(x));}
 return true;
}

const isId=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f-]{36}$/.test(v);
function memory(p:Player):RedResetMemory{
 const m=p.redResets;
 if(m&&Array.isArray(m.applied)&&Array.isArray(m.restored)&&m.backup&&typeof m.backup==='object')return m;
 return p.redResets={applied:[],restored:[],backup:{}};
}
/**
 * Mirrors the owner's reset runs on the device save (the local mode keeps reds in the save):
 * an applied run moves the local balance and the drakkar stock to a backup, a restored run gives it back.
 * Each run is handled once. Returns whether the save changed.
 */
export function applyRedResets(p:Player,reset:GameRedReset|undefined):boolean{
 if(!reset||!Array.isArray(reset.applied)||!Array.isArray(reset.restored))return false;
 let changed=false;
 for(const run of reset.applied.filter(isId)){
  const m=memory(p);if(m.applied.includes(run))continue;
  m.backup[run]={red:p.redDiamonds??0,stored:p.shipyard?.stored??0};
  p.redDiamonds=0;
  if(p.shipyard)p.shipyard={...p.shipyard,stored:0};
  m.applied.push(run);changed=true;
 }
 for(const run of reset.restored.filter(isId)){
  const m=memory(p);if(!m.applied.includes(run)||m.restored.includes(run))continue;
  const b=m.backup[run];
  if(b){
   p.redDiamonds=Math.min(1_000_000_000,(p.redDiamonds??0)+Math.max(0,Math.floor(b.red)));
   // The stock comes back up to what the ships can hold.
   if(p.shipyard)p.shipyard={...p.shipyard,stored:Math.min(shipCapacity(p.shipyard),p.shipyard.stored+Math.max(0,b.stored))};
   delete m.backup[run];
  }
  m.restored.push(run);changed=true;
 }
 return changed;
}

/** Whole reds ready on the ships now, from the last server answer and the elapsed time. */
export function gameRedReady(s:Extract<GameRedState,{status:'ok'}>,fetchedAt:number,now=Date.now()){
 const hours=Math.max(0,now-fetchedAt)/3_600_000,cap=s.rate*s.rules.maxStoredHours;
 const stored=Math.min(cap,s.stored+hours*s.rate);
 return {stored,cap,ready:Math.floor(stored+1e-9)};
}
