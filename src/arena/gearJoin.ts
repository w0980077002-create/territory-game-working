import type {Player} from '../core/types';
import {gearCopyRequired,type ArenaBuild} from './hero';

// Only combat inputs. Never export a recovery save, arena state, inventory or wallet.
export function gearSnapshot(p:Player){
 const {version,level,heroClass,equipment,progression,skills,talents,companions,runes,relic,darkFloor,stage,bosses}=p;
 const keys=['relics','squad','runes','pets','spec','honor','wings'];
 const box=Object.fromEntries(keys.map(key=>[key,p.saga?.box[key]]));
 const fields={hunt:'made',dgear:'eq',gems:'sock'} as const;
 for(const [key,field] of Object.entries(fields)){
  const data=p.saga?.box[key];
  if(data&&typeof data==='object')box[key]={[field]:(data as Record<string,unknown>)[field]};
 }
 return structuredClone({version,level,heroClass,equipment,progression,skills,talents,companions,runes,relic,darkFloor,stage,bosses,saga:{box}});
}

// Only retry a pre-queue mismatch. The receipt references one account-bound
// Arena snapshot, never a moving "latest" pointer shared by two devices.
export async function joinWithGearSnapshot<T>(build:ArenaBuild,join:(receipt?:string)=>Promise<T>,stage?:()=>Promise<string>){
 try{return await join()}
 catch(error){
  if(!build.heroGear||!stage||!(error instanceof Error)||error.message!==gearCopyRequired||
   !('status' in error)||error.status!==409)throw error;
  let receipt:string;
  try{receipt=await stage()}
  catch{throw error}
  return join(receipt);
 }
}
