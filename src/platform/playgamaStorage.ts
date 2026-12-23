/**
 * Playgama Bridge v2 storage contract. Not connected to any game save or production account.
 * https://wiki.playgama.com/playgama/bridge-sdk/api/storage
 * A read failure/corrupt snapshot is not an empty slot. A caller must restore or reconcile
 * the loaded snapshot before writes. The API has no CAS; cross-device conflict resolution
 * remains a server/account responsibility.
 */
export const PLAYGAMA_SAVE_KEY='vvr_save_v1';
export interface PlaygamaStorageSdk{
 get(keys:string[]):Promise<unknown>;
 set(keys:string[],values:string[]):Promise<unknown>;
}
export type PlaygamaRead={status:'empty'|'unavailable'|'damaged'}|{status:'found';raw:string};
export type PlaygamaWrite='saved'|'unchanged'|'invalid'|'locked'|'busy'|'failed';
export function createPlaygamaStorage(sdk:PlaygamaStorageSdk|null|undefined,validate:(raw:string)=>boolean,maxBytes:number){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<=0)throw Error('Explicit verified save size limit required');
 let loaded:string|null|undefined,accepted=false,busy=false,disposed=false;
 function valid(raw:unknown):raw is string{
  try{return typeof raw==='string'&&raw.length>0&&raw.length<=maxBytes&&new TextEncoder().encode(raw).length<=maxBytes&&validate(raw)}
  catch{return false}
 }
 async function load():Promise<PlaygamaRead>{
  if(!sdk||busy||disposed)return {status:'unavailable'};
  busy=true;accepted=false;loaded=undefined;
  try{
   const data=await sdk.get([PLAYGAMA_SAVE_KEY]);
   if(disposed)return {status:'unavailable'};
   if(!Array.isArray(data)||data.length!==1)return {status:'damaged'};
   if(data[0]===null){loaded=null;return {status:'empty'}}
   if(!valid(data[0]))return {status:'damaged'};
   loaded=data[0];return {status:'found',raw:loaded};
  }catch{return {status:'unavailable'}}
  finally{busy=false}
 }
 // Caller confirms exactly the snapshot restored, or an explicitly confirmed absent slot.
 function acknowledge(raw:string|null):boolean{
  if(disposed||busy||loaded===undefined||loaded!==raw)return false;
  accepted=true;return true;
 }
 async function save(raw:string):Promise<PlaygamaWrite>{
  if(disposed||!sdk)return 'locked';
  if(busy)return 'busy';
  if(!accepted||loaded===undefined)return 'locked';
  if(!valid(raw))return 'invalid';
  if(raw===loaded)return 'unchanged';
  busy=true;
  try{
   const result=await sdk.set([PLAYGAMA_SAVE_KEY],[raw]);
   if(result===false)throw Error('Provider rejected write');
   if(disposed)return 'locked';
   loaded=raw;return 'saved';
  }catch{
   // A timeout might have committed. Require a fresh read and reconciliation before retry.
   loaded=undefined;accepted=false;return 'failed';
  }finally{busy=false}
 }
 return {load,acknowledge,save,dispose(){disposed=true;accepted=false;loaded=undefined}};
}
