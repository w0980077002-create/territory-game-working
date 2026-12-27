import {storeCopies,type CopyServer} from '../core/conflictBackup';
import {gearCopyRequired,type ArenaBuild} from './hero';

// Retry only the pre-queue gear conflict. A matching build, legacy request,
// disabled rollout or ambiguous network failure must not write a backup.
export async function joinWithGearCopy<T>(build:ArenaBuild,join:()=>Promise<T>,copy?:{raw:string;server:CopyServer}){
 try{return await join()}
 catch(error){
  if(!build.heroGear||!copy||!(error instanceof Error)||error.message!==gearCopyRequired||
   !('status' in error)||error.status!==409)throw error;
  try{await storeCopies([copy.raw],copy.server,'latest')}
  catch{throw error} // Preserve the route to the manual backup UI.
  return join();
 }
}
