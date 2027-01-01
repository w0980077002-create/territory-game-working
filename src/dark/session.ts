import {saveLockProfile} from '../core/profile';

/** One local writer per save profile. Browser-owned locks survive background pauses and expire on crash. */
let writable=typeof window==='undefined'||typeof navigator==='undefined'||!navigator.locks;
let granted:()=>void=()=>{};
const ready=new Promise<void>(resolve=>{if(writable)resolve();else granted=resolve});
if(typeof window!=='undefined'&&typeof navigator!=='undefined'&&navigator.locks){
 let left=false;
 const acquire=()=>{
  left=false;
  void navigator.locks.request(`lootborn-profile:${saveLockProfile}`,async()=>{
   writable=true;granted();
   await new Promise<void>(resolve=>window.addEventListener('pagehide',()=>{writable=false;left=true;resolve()},{once:true}));
  }).catch(()=>{writable=false});
 };
 acquire();
 // Some phones announce a departure and then never the matching return, and the game refused to save until a restart.
 // Any sign of the player asks for the lock again; a tab that really owns the save still keeps it.
 const back=()=>{if(left)acquire()};
 window.addEventListener('pageshow',back);
 window.addEventListener('focus',back);
 window.addEventListener('pointerdown',back,true);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)back()});
}
export const realmSessionWritable=()=>writable;
/** Resolves once this tab owns the save (never while another tab keeps it). Boot-time writes wait for it. */
export const whenSessionWritable=()=>ready;
