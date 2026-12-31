import config from '../../config/midnight-2027.v1.json';
import type {Player} from '../core/types';
import {count,freshSaga,peekBox,sagaOf} from './save';
import {midnightEnabled,midnightNow} from './midnightClock';

/**
 * «Полночь 2027». The event only watches victories and finds that the game has already saved, and keeps its own
 * small record in the save. It grants keepsake titles and nothing that has a price: no gold, gems, items or stats.
 */
export type MidnightPath='defender'|'seeker'|'hero';
export const midnightPaths:readonly MidnightPath[]=['defender','seeker','hero'];
export const midnightWindow={start:Date.parse(config.startAt),end:Date.parse(config.endAt)} as const;
export const midnightGoal=(path:MidnightPath)=>(config.goals as Partial<Record<MidnightPath,number>>)[path]??1;
export const midnightOpen=(path:MidnightPath)=>config.open.includes(path);

/** Seven stages, one more every day. A missed day is never lost: every stage already open can be done until the end. */
export const midnightSteps=[1,2,3,4,5,6,7] as const;
export type MidnightStep=typeof midnightSteps[number];
export const stepGoal=(step:MidnightStep)=>config.steps[step-1];
export const LEGEND='legend',FINALE=7;
export type MidnightTitleId=MidnightPath|typeof LEGEND;
/** `bare`: the player took the New Year hat off the goose. */
export interface MidnightSave {v:1;path?:MidnightPath;done:Partial<Record<MidnightPath,number>>;chests:MidnightPath[];steps:Partial<Record<MidnightStep,number>>;wear?:MidnightTitleId;bare?:true}
const isPath=(value:unknown):value is MidnightPath=>midnightPaths.includes(value as MidnightPath);

/** Reads whatever is in the save and never fails: a damaged field counts as absent. */
export function midnightState(p:Pick<Player,'saga'>):MidnightSave{
 const raw=peekBox<Partial<MidnightSave>>(p,config.id),done:MidnightSave['done']={};
 for(const path of midnightPaths){
  const value=raw?.done?.[path];
  if(typeof value==='number'&&Number.isInteger(value)&&value>0)done[path]=Math.min(value,midnightGoal(path));
 }
 const chests=Array.isArray(raw?.chests)?midnightPaths.filter(path=>raw.chests!.includes(path)):[];
 const steps:MidnightSave['steps']={};
 for(const step of midnightSteps){
  const value=step===3?chests.length:raw?.steps?.[step];
  if(typeof value==='number'&&Number.isInteger(value)&&value>0)steps[step]=Math.min(value,stepGoal(step));
 }
 const wear=raw?.wear===LEGEND?steps[FINALE]?LEGEND:undefined:isPath(raw?.wear)&&chests.includes(raw.wear)?raw.wear:undefined;
 return {v:1,done,chests,steps,...(isPath(raw?.path)?{path:raw.path}:{}),...(wear?{wear}:{}),...(raw?.bare===true?{bare:true as const}:{})};
}
export type MidnightPhase='off'|'soon'|'live'|'over';
export function midnightPhase(now=midnightNow(),enabled=midnightEnabled):MidnightPhase{
 if(!enabled)return 'off';
 return now<midnightWindow.start?'soon':now<midnightWindow.end?'live':'over';
}
/** The day of the season, 1…7; 0 before it. After the season it stays 7. */
export const midnightDay=(now=midnightNow())=>Math.max(0,Math.min(7,Math.floor((now-midnightWindow.start)/86_400_000)+1));
export const stepDone=(p:Pick<Player,'saga'>,step:MidnightStep)=>(midnightState(p).steps[step]??0)>=stepGoal(step);
export const stepsDone=(p:Pick<Player,'saga'>)=>midnightSteps.filter(step=>stepDone(p,step)).length;
/** The New Year hat of the goose is a picture only and stays for good. */
export const gooseHatEarned=(p:Pick<Player,'saga'>)=>stepsDone(p)>=config.gooseHatAt;
export const gooseHat=(p:Pick<Player,'saga'>)=>!!p.saga?.box?.[config.id]&&gooseHatEarned(p)&&!midnightState(p).bare;
export function toggleGooseHat(p:Player){
 if(!gooseHatEarned(p))return false;
 const {bare,...state}=midnightState(p);
 put(p,bare?state:{...state,bare:true});
 return true;
}
export const midnightDone=(p:Pick<Player,'saga'>,path:MidnightPath)=>(midnightState(p).done[path]??0)>=midnightGoal(path);
export const chestReady=(p:Pick<Player,'saga'>)=>midnightPaths.find(path=>midnightDone(p,path)&&!midnightState(p).chests.includes(path));
/** The card is on the screen for the season, and later only while an earned chest waits. */
export const midnightVisible=(p:Pick<Player,'saga'>,phase=midnightPhase())=>phase==='live'||phase==='over'&&!!chestReady(p);
/** An earned title stays with the hero whatever happens to the event switch. */
export const midnightTitle=(p:Pick<Player,'saga'>)=>midnightState(p).wear;

const PVE=['win:campaign','win:farm','win:dungeon','win:darkness'] as const;
const FINDS=['cache','caravan','altar'] as const;
const pveWins=(p:Player)=>PVE.reduce((sum,key)=>sum+count(p,key),0);
const roadFinds=(p:Player)=>FINDS.reduce((sum,key)=>sum+(p.world?.counts[key]??0),0);
const teamDeeds=(p:Player)=>['dive','guard','rescue','interrupt'].reduce((sum,key)=>sum+(p.world?.counts[key]??0),0);
const measure:Partial<Record<MidnightPath,(p:Player)=>number>>={defender:pveWins,seeker:roadFinds};
/** Stage 3 is an opened chest of any trial and stage 7 is the last fight, so neither is measured here. */
const stepMeasure:Partial<Record<MidnightStep,(p:Player)=>number>>={1:pveWins,2:roadFinds,4:teamDeeds,5:p=>p.bosses,6:pveWins};

const put=(p:Player,state:MidnightSave)=>{sagaOf(p).box[config.id]=state};
/**
 * Called with every save. A victory is counted from the same write that paid it, so a repeated, refused or
 * reloaded fight cannot count twice. Returns a new saga when something changed; the arguments stay untouched.
 */
export function updateMidnight(before:Player,after:Player,phase=midnightPhase(),day=midnightDay()):Player['saga']|undefined{
 if(phase!=='live')return;
 // One write pays exactly one victory or find. Any other difference is another save being restored, not a fight.
 const happened=(read?:(p:Player)=>number)=>!!read&&read(after)-read(before)===1;
 const state=midnightState(after),path=state.path,next={...state,done:{...state.done},steps:{...state.steps}};
 let changed=false;
 if(path&&happened(measure[path])&&(state.done[path]??0)<midnightGoal(path)){next.done[path]=(state.done[path]??0)+1;changed=true}
 for(const step of midnightSteps)if(step<=day&&happened(stepMeasure[step])&&(state.steps[step]??0)<stepGoal(step)){next.steps[step]=(state.steps[step]??0)+1;changed=true}
 if(!changed)return;
 const saga=after.saga??freshSaga();
 return {...saga,box:{...saga.box,[config.id]:next}};
}
/** Paths can be changed at any time; what is already done on another path is kept. */
export function chooseMidnight(p:Player,path:MidnightPath,phase=midnightPhase()){
 const state=midnightState(p);
 if(phase!=='live'||!midnightOpen(path)||state.path===path)return false;
 put(p,{...state,path});
 return true;
}
/** Opens the chest of a finished path once and puts its title on. */
export function openMidnightChest(p:Player,path:MidnightPath,phase=midnightPhase()){
 const state=midnightState(p);
 if(phase!=='live'&&phase!=='over'||!midnightDone(p,path)||state.chests.includes(path))return false;
 put(p,{...state,chests:[...state.chests,path],wear:path});
 return true;
}
/** What the next victory over the Troll would still bring. */
export const trollCounts=(p:Pick<Player,'saga'>,finale:boolean)=>{const state=midnightState(p);return finale?!state.steps[FINALE]:!state.done.hero};
/** The Troll fell. A fight can start only in the season, but it may end after it. Counted once; repeats are for pleasure. */
export function noteTrollWin(p:Player,finale=false){
 const state=midnightState(p);
 if(!trollCounts(p,finale))return false;
 put(p,finale?{...state,steps:{...state.steps,[FINALE]:1},wear:LEGEND}:{...state,done:{...state.done,hero:1}});
 return true;
}
export const midnightTitles=(p:Pick<Player,'saga'>):MidnightTitleId[]=>{const state=midnightState(p);return [...state.chests,...(state.steps[FINALE]?[LEGEND] as const:[])]};
export function wearMidnight(p:Player,path?:MidnightTitleId){
 const {wear,...state}=midnightState(p);
 if(wear===path||path&&!midnightTitles(p).includes(path))return false;
 put(p,path?{...state,wear:path}:state);
 return true;
}
