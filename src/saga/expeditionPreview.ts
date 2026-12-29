/** Device-local daily expedition. Uses already-recorded campaign victories; it never grants resources,
 * changes a Player, starts a combat or acts as authority for a server reward. */
export type Route='forest'|'bridge';
export type Choice='escort'|'scout';
export interface Counters {campaign:number;bosses:number;dungeon?:number}
export interface Expedition {
 v:1;day:string;route:Route;first:Counters;choice?:Choice;second?:Counters;restart?:Counters;finished?:string;
}
export const expeditionDay=(now=Date.now())=>new Date(now).toISOString().slice(0,10);
const isDay=(s:unknown):s is string=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const isCount=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const isCounters=(v:unknown):v is Counters=>!!v&&typeof v==='object'&&isCount((v as Counters).campaign)&&isCount((v as Counters).bosses)&&((v as Counters).dungeon===undefined||isCount((v as Counters).dungeon));
const isRoute=(v:unknown):v is Route=>v==='forest'||v==='bridge';
const isChoice=(v:unknown):v is Choice=>v==='escort'||v==='scout';
export function parseExpedition(raw:string|null):Expedition|null{
 if(!raw)return null;
 try{
  const s=JSON.parse(raw) as Expedition;
  if(!s||s.v!==1||!isDay(s.day)||!isRoute(s.route)||!isCounters(s.first))return null;
  if(s.choice!==undefined&&(!isChoice(s.choice)||!isCounters(s.second)))return null;
  if(s.choice===undefined&&(s.second!==undefined||s.finished!==undefined))return null;
  if(s.second){
   if((s.first.dungeon===undefined)!==(s.second.dungeon===undefined))return null;
   if(!expeditionProgress({...s,choice:undefined,second:undefined,restart:undefined},s.second).ready)return null;
  }
  if(s.restart!==undefined&&(!s.second||!isCounters(s.restart)||
    (s.restart.dungeon===undefined)!==(s.second.dungeon===undefined)))return null;
  if(s.finished!==undefined&&(!isDay(s.finished)||s.finished<s.day))return null;
  return {v:1,day:s.day,route:s.route,first:{...s.first},...(s.choice&&s.second?{choice:s.choice,second:{...s.second}}:{}),...(s.restart?{restart:{...s.restart}}:{}),...(s.finished?{finished:s.finished}:{})};
 }catch{return null}
}
export const canStartExpedition=(prior:Expedition|null,day:string)=>isDay(day)&&(!prior||!!prior.finished&&day>prior.finished);
export function startExpedition(prior:Expedition|null,route:Route,c:Counters,day:string):Expedition|null{
 if(!canStartExpedition(prior,day)||!isRoute(route)||!isCounters(c))return null;
 return {v:1,day,route,first:{...c}};
}
export function expeditionGoal(s:Expedition):{key:"campaign"|"bosses";target:number;base:number}{
 if(s.choice&&s.second)return s.choice==='escort'?{key:'campaign',target:2,base:(s.restart??s.second).campaign}:{key:'bosses',target:1,base:(s.restart??s.second).bosses};
 return s.route==='forest'?{key:'campaign',target:3,base:s.first.campaign}:{key:'bosses',target:1,base:s.first.bosses};
}
export function expeditionProgress(s:Expedition,c:Counters){
 // Older fixtures keep their original boss objective through completion.
 const start=s.restart??s.second??s.first;
 if(start.dungeon!==undefined){
  const target=s.choice?2:3;
  const risky=s.choice?s.choice==='scout':s.route==='bridge';
  const fights=target-Number(risky);
  const valid=isCounters(c)&&c.dungeon!==undefined&&c.campaign>=start.campaign&&c.dungeon>=start.dungeon;
  const campaign=valid?Math.min(fights,c.campaign-start.campaign):0;
  const lair=valid&&risky&&c.dungeon!>start.dungeon?1:0;
  const value=campaign+lair;
  return {key:'campaign' as const,target,base:start.campaign,value,ready:value===target,
   campaignLeft:fights-campaign,lairLeft:Number(risky)-lair};
 }
 const g=expeditionGoal(s);
 const value=isCounters(c)?Math.max(0,Math.min(g.target,c[g.key]-g.base)):0;
 return {...g,value,ready:value===g.target};
}
export function chooseExpeditionEnding(s:Expedition,choice:Choice,c:Counters):Expedition|null{
 if(needsRestart(s,c)||s.choice||s.finished||!isChoice(choice)||!isCounters(c)||!expeditionProgress(s,c).ready)return null;
 const second:Counters={...c};
 if(s.first.dungeon===undefined)delete second.dungeon;
 return {...s,choice,second};
}
export function finishExpedition(s:Expedition,c:Counters,day:string):Expedition|null{
 if(needsRestart(s,c)||s.finished||!s.choice||!s.second||!expeditionProgress(s,c).ready||!isDay(day)||day<s.day)return null;
 return {...s,finished:day};
}

// The receipt for a completed outbound leg stays intact. Reset only the active
// objective, never transfer a counter delta or grant a resource on recovery.
export function needsRestart(s:Expedition,c:Counters){
 const base=s.restart??s.second??s.first;
 return !s.finished&&isCounters(c)&&(c.campaign<base.campaign||c.bosses<base.bosses||
  (base.dungeon!==undefined&&c.dungeon!==undefined&&c.dungeon<base.dungeon));
}
export function restartLeg(s:Expedition,c:Counters,day:string):Expedition|null{
 if(!needsRestart(s,c)||!isDay(day)||day<s.day)return null;
 const base={...c};
 if(s.first.dungeon===undefined)delete base.dungeon;
 else if(c.dungeon===undefined)return null;
 return s.second?{...s,restart:base}:{...s,first:base};
}
