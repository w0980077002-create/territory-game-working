import {saveLockProfile} from '../core/profile';

/** One local writer per save profile. Browser-owned locks survive background pauses and expire on crash. */
let writable=typeof window==='undefined'||typeof navigator==='undefined'||!navigator.locks;
let granted:()=>void=()=>{};
const ready=new Promise<void>(resolve=>{if(writable)resolve();else granted=resolve});
if(typeof window!=='undefined'&&typeof navigator!=='undefined'&&navigator.locks){
 const acquire=()=>{
  void navigator.locks.request(`lootborn-profile:${saveLockProfile}`,async()=>{
   writable=true;granted();
   await new Promise<void>(resolve=>window.addEventListener('pagehide',()=>{writable=false;resolve()},{once:true}));
  }).catch(()=>{writable=false});
 };
 acquire();
 window.addEventListener('pageshow',event=>{if(event.persisted)acquire()});
}
export const realmSessionWritable=()=>writable;
/** Resolves once this tab owns the save (never while another tab keeps it). Boot-time writes wait for it. */
export const whenSessionWritable=()=>ready;
