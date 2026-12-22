export type Faction='viking'|'rome';
export type FactionWeek={enabled:false}|{enabled:true;weekStart:string;weekEnd:string;faction:Faction|null;eligible:boolean;qualified:boolean;viking:number;rome:number;selection:'ok'|'locked'|'week_changed'|'excluded';last:{viking:number;rome:number}|null};
const side=(v:unknown):v is Faction=>v==='viking'||v==='rome';
const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function parseFactionWeek(value:unknown):FactionWeek{
 if(!value||typeof value!=='object')throw new Error('Invalid faction week');
 const v=value as Record<string,unknown>;
 if(v.enabled===false)return {enabled:false};
 if(v.enabled!==true||!date(v.weekStart)||!date(v.weekEnd)||!(v.faction===null||side(v.faction))||
  typeof v.eligible!=='boolean'||typeof v.qualified!=='boolean'||!count(v.viking)||!count(v.rome)||
  !(v.selection==='ok'||v.selection==='locked'||v.selection==='week_changed'||v.selection==='excluded'))throw new Error('Invalid faction week');
 const last=v.last as Record<string,unknown>|null|undefined;
 if(last!=null&&(typeof last!=='object'||!count(last.viking)||!count(last.rome)))throw new Error('Invalid faction week');
 return {enabled:true,weekStart:v.weekStart,weekEnd:v.weekEnd,faction:v.faction,
  eligible:v.eligible,qualified:v.qualified,viking:v.viking,rome:v.rome,selection:v.selection,
  last:last?{viking:last.viking as number,rome:last.rome as number}:null};
}
