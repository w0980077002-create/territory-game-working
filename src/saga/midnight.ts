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

export interface MidnightSave {v:1;path?:MidnightPath;done:Partial<Record<MidnightPath,number>>;chests:MidnightPath[];wear?:MidnightPath}
const isPath=(value:unknown):value is MidnightPath=>midnightPaths.includes(value as MidnightPath);

/** Reads whatever is in the save and never fails: a damaged field counts as absent. */
export function midnightState(p:Pick<Player,'saga'>):MidnightSave{
 const raw=peekBox<Partial<MidnightSave>>(p,config.id),done:MidnightSave['done']={};
 for(const path of midnightPaths){
  const value=raw?.done?.[path];
  if(typeof value==='number'&&Number.isInteger(value)&&value>0)done[path]=Math.min(value,midnightGoal(path));
 }
 const chests=Array.isArray(raw?.chests)?midnightPaths.filter(path=>raw.chests!.includes(path)):[];
 return {v:1,done,chests,...(isPath(raw?.path)?{path:raw.path}:{}),...(isPath(raw?.wear)&&chests.includes(raw.wear)?{wear:raw.wear}:{})};
}
export type MidnightPhase='off'|'soon'|'live'|'over';
export function midnightPhase(now=midnightNow(),enabled=midnightEnabled):MidnightPhase{
 if(!enabled)return 'off';
 return now<midnightWindow.start?'soon':now<midnightWindow.end?'live':'over';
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
const measure:Partial<Record<MidnightPath,(p:Player)=>number>>={defender:pveWins,seeker:roadFinds};

const put=(p:Player,state:MidnightSave)=>{sagaOf(p).box[config.id]=state};
/**
 * Called with every save. A victory is counted from the same write that paid it, so a repeated, refused or
 * reloaded fight cannot count twice. Returns a new saga when something changed; the arguments stay untouched.
 */
export function updateMidnight(before:Player,after:Player,phase=midnightPhase()):Player['saga']|undefined{
 if(phase!=='live')return;
 const state=midnightState(after),path=state.path,read=path&&measure[path];
 if(!path||!read)return;
 const done=state.done[path]??0,goal=midnightGoal(path);
 // One write pays exactly one victory or find. Any other difference is another save being restored, not a fight.
 if(read(after)-read(before)!==1||done>=goal)return;
 const saga=after.saga??freshSaga();
 return {...saga,box:{...saga.box,[config.id]:{...state,done:{...state.done,[path]:done+1}}}};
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
/** The Troll fell. A fight can start only in the season, but it may end after it. Counted once; repeats are for pleasure. */
export function noteTrollWin(p:Player){
 const state=midnightState(p);
 if(state.done.hero)return false;
 put(p,{...state,done:{...state.done,hero:1}});
 return true;
}
export function wearMidnight(p:Player,path?:MidnightPath){
 const {wear,...state}=midnightState(p);
 if(wear===path||path&&!state.chests.includes(path))return false;
 put(p,path?{...state,wear:path}:state);
 return true;
}
