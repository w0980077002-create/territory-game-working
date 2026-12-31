import type {Item,Player} from '../core/types';
import {artKey,heroIds,heroSets,issuedHeroSet,parts} from './heroSets';

const ids=new Set(heroIds.flatMap(id=>parts.map((_,i)=>artKey(id,i))));
function pieces(p:Player){
 return [...p.inventory,...(p.pendingLoot??[]),...Object.values(p.equipment)]
  .filter((i):i is Item=>!!i&&(ids.has(i.id)||i.perk==='hero'||!!i.set&&Object.hasOwn(heroSets,i.set)));
}
// Consistency only. Neither a local receipt nor an item proves ownership.
// Never mint a replacement or derive lost upgrades from the current player level.
export function gearConsistent(p:Player){
 const receipt=p.saga?.box?.hunt as {made?:unknown;target?:unknown}|undefined;
 const items=pieces(p);
 if(receipt===undefined)return items.length===0;
 if(!receipt||!heroIds.some(id=>id===receipt.target)||!Array.isArray(receipt.made))return false;
 const keys=new Set(receipt.made);
 return keys.size===receipt.made.length&&keys.size===items.length&&
  items.every(item=>issuedHeroSet(item)&&keys.delete(item.id))&&
  Object.entries(p.equipment).every(([slot,item])=>!item||!ids.has(item.id)||item.slot===slot);
}
export function keepsGear(before:Player,after:Player){
 const old=pieces(before);
 if(!old.length)return true;
 const incoming=pieces(after);
 return old.every(i=>incoming.some(j=>i.id===j.id&&j.level>=i.level&&j.upgrade>=i.upgrade));
}
