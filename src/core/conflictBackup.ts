import {create} from 'zustand';
import {cloudDigest} from './cloudDigest';
import {SAVE_KEY,telegramProfile} from './profile';

/** The player's private copies on the server (vvr-community /backup). They are only ever added, never replaced. */
export interface CopyServer {
 read:()=>Promise<{revision:number;raw:string}|null>;
 store:(expected:number,requestId:string,raw:string)=>Promise<number>;
}
const doneKey=SAVE_KEY+':server-copies',mark=(raw:string)=>raw.length+':'+cloudDigest(raw);
function done():string[]{try{const list=JSON.parse(localStorage.getItem(doneKey)??'[]');return Array.isArray(list)?list:[]}catch{return []}}
function remember(raw:string){try{localStorage.setItem(doneKey,JSON.stringify([...done().filter(m=>m!==mark(raw)),mark(raw)].slice(-12)))}catch{/* stored once more next time */}}
/** Stores every copy that is not on the server yet, in the given order: the last one becomes the latest. */
export async function storeCopies(raws:string[],server:CopyServer){
 const missing=raws.filter((raw,i)=>raws.indexOf(raw)===i&&!done().includes(mark(raw)));
 if(!missing.length)return 0;
 let revision=(await server.read())?.revision??0;
 for(const raw of missing){
  const id=crypto.randomUUID();
  try{revision=await server.store(revision,id,raw)}
  catch(error){
   // Another device added a copy in between: go on after it.
   if((error as {status?:number}).status!==409)throw error;
   revision=await server.store((await server.read())?.revision??0,id,raw);
  }
  remember(raw);
 }
 return missing.length;
}
export const useBackupWarning=create<{failed:boolean}>(()=>({failed:false}));
let queue:Promise<unknown>=Promise.resolve();
/** Before a choice between copies both go to the server as well. The device copy stays the guarantee: without a network
 * the choice works as before, and a copy that did not get through is sent the next time it is offered. */
export function backupBeforeChoice(raws:string[]){
 if(!telegramProfile)return Promise.resolve();
 const run=queue.then(async()=>{
  const {communityEnabled,readW066Snapshot,storeW066Snapshot}=await import('../community/client');
  if(communityEnabled&&await storeCopies(raws,{read:()=>readW066Snapshot(false),store:storeW066Snapshot})){
   useBackupWarning.setState({failed:false});
  }
 }).catch(async()=>{
  useBackupWarning.setState({failed:true});
  const {useGame}=await import('./store');
  const {backupWarning}=await import('../ui/BackupWarning');
  useGame.getState().notice(backupWarning());
 });
 queue=run;return run;
}
/** When the copy was last played, in the player's own time; the same width for every date. */
export function savedTime(at:unknown,now=Date.now()){
 if(typeof at!=='number'||!Number.isFinite(at)||at<Date.UTC(2026,0,1)||at>now+86_400_000)return undefined;
 const d=new Date(at),two=(n:number)=>String(n).padStart(2,'0');
 return `${two(d.getDate())}.${two(d.getMonth()+1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
