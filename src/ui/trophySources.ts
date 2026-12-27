import type {Item,Player,UniqueId} from '../core/types';
import {gearRules,uniqueOf,uniques,type HuntMode} from '../core/gear';
import {gearFound} from '../saga/collections';
import {lairTrophies} from '../saga/lair';
import {perks} from '../saga/gear';

export const huntRoutes={campaign:'adventure',dungeon:'lair',darkness:'realm'} as const;
export function trophySources(p:Player){
 const found=new Set(gearFound(p));
 const groups=(Object.keys(huntRoutes) as HuntMode[]).map(mode=>{
  const items=gearRules.drops[mode].map(({id})=>({
   key:'u:'+id,name:uniques[id as UniqueId].name,
  }));
  if(mode==='dungeon')for(const id of Object.values(lairTrophies)){
   items.push({key:'p:'+id,name:perks[id].name});
  }
  return {mode,items:items.map(i=>({...i,found:found.has(i.key)}))};
 });
 return groups;
}
export function trophyKey(item:Item){
 const def=uniqueOf(item);
 if(def)return 'u:'+Object.keys(uniques).find(id=>uniques[id as UniqueId]===def);
 return item.perk?'p:'+item.perk:undefined;
}
