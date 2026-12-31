import type {Player} from '../core/types';
import {addLoot,makeItem,useGame} from '../core/store';
import {sagaOf,count} from './save';
import {materials,materialIds,matCount,matKey} from './gear';
import {artKey,gearPreview,heroIds,heroSets,parts,specialty,type HeroSet} from './heroSets';
import {miniIds} from '../data/catalog';

// Allocate completed victories, never decrement achievement counters. Reserve
// stages 10+ for late recipes before spending surplus wins on basic pieces.
export const costs=[2,3,4,4,5,6] as const;
type Hunt={target:HeroSet;made:string[]};
const keys=heroIds.flatMap(id=>parts.map((_,i)=>artKey(id,i)));
export function hunt(p:Player):Hunt{
 const raw=p.saga?.box.hunt as Partial<Hunt>|undefined;
 return {target:raw?.target&&heroIds.includes(raw.target)?raw.target:specialty(p.heroClass),
  made:keys.filter(key=>Array.isArray(raw?.made)&&raw.made.includes(key))};
}
export function planPart(p:Player,id:HeroSet,index:number){
 const {made}=hunt(p),key=artKey(id,index);
 const spent=parts.map((_,i)=>costs[i]*heroIds.filter(s=>made.includes(artKey(s,i))).length);
 const late=spent[4]+spent[5],early=spent[0]+spent[1]+spent[2];
 const total=p.bosses-early-late;
 const wins=index===3?miniIds.reduce((n,k)=>n+count(p,'lair:clear:'+k),0)-spent[3]:
  index>=4?Math.min(total,p.bosses-9-late):total;
 const material=materialIds.find(m=>matCount(p,m)>=1);
 const owned=[...p.inventory,...(p.pendingLoot??[]),...Object.values(p.equipment)].find(i=>i?.id===key);
 const done=!!owned||made.includes(key);
 const open=p.bosses>=1&&(index<4||p.stage>=10);
 return {key,owned,done,open,wins:Math.max(0,Math.min(costs[index],wins)),material,
  ready:open&&!done&&wins>=costs[index]&&!!material};
}
export function selectSet(id:HeroSet){
 return gearPreview&&heroIds.includes(id)&&useGame.getState().mutate(p=>{
  sagaOf(p).box.hunt={...hunt(p),target:id};
 },true);
}
export function forgePart(id:HeroSet,index:number){
 if(!gearPreview||!heroIds.includes(id)||!Number.isInteger(index)||!parts[index])return false;
 return useGame.getState().mutate(p=>applyRecipe(p,id,index),true);
}
export function applyRecipe(p:Player,id:HeroSet,index:number){
  const state=hunt(p),plan=planPart(p,id,index);
  if(state.target!==id||!plan.ready||!plan.material)return false;
  const item=makeItem(parts[index],p.level,index>=4?5:4);
  Object.assign(item,{id:plan.key,set:id,perk:'hero',name:heroSets[id].names[index],
   locked:true,salvageGoldCap:0,origin:heroSets[id].name});
  addLoot(p,item);
  sagaOf(p).n[matKey(plan.material)]--;
  sagaOf(p).box.hunt={target:id,made:[...state.made,plan.key]};
  return true;
}
export const materialName=(id:string)=>materials[id].name;
