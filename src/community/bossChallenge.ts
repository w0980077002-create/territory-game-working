/** «Победи моего босса»: a voluntary chat message with the player's existing Brotherhood link. It grants nothing, records
 * nothing and sends nothing by itself: Telegram asks for the chat. A new friend always meets the first boss first. */
import {create} from 'zustand';
import {personalInviteUrl,type ShareLang} from './growthShare';
import copy from '../i18n/boss-challenge.json';
import {regionOf,stageInRegion,STAGES_PER_REGION} from '../saga/regions';

/** One pass, so a name that looks like a placeholder stays a name. */
const fill=(text:string,values:Record<string,string|number>)=>text.replace(/\{(\w+)\}/g,(all,key:string)=>String(values[key]??all));
export const bossTitle=(stage:number)=>regionOf(stage).bosses[stageInRegion(stage)-1][1];
/** The trophy window offers a challenge only after the first boss and the last one of a land, not after every fight. */
export const challengeMoment=(stage:number)=>stage===1||stageInRegion(stage)===STAGES_PER_REGION;

export type Challenge={title:string;first:string;stage:number;seconds?:number;reply?:boolean};
export function challengeText({title,first,stage,seconds,reply}:Challenge,lang:ShareLang){
 const w=copy[lang],time=seconds&&seconds>0?fill(w.time,{n:Math.round(seconds)}):'';
 const end=reply?w.turn:stage===1?w.beat:fill(w.catchUp,{first});
 return [reply&&w.accepted,fill(w.down,{title,time}),end].filter(Boolean).join(' ');
}
export function challengeUrl(startParam:unknown,text:string){
 const url=personalInviteUrl(startParam);
 return url?'https://t.me/share/url?'+new URLSearchParams({url,text}):null;
}

/** Who invited this hero, as the server confirmed it at login. Kept for the visit only. */
export const useRival=create<{name?:string}>(()=>({}));
export const shortName=(name:string)=>{const letters=[...name.trim()];return letters.length>14?letters.slice(0,13).join('').trimEnd()+'…':letters.join('')};
export const rivalText=(kind:'goal'|'welcome',name:string,lang:ShareLang)=>fill(copy[lang][kind],{name:shortName(name)});
