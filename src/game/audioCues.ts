import {useGame} from '../core/store';
import {sound,unlockAudio} from './Sound';

/** Sounds outside combat: a new hero level, a granted reward and button taps. Battle and forge cues live with their code. */
export function startAudioCues(){
 const unsubscribe=useGame.subscribe((next,prev)=>{
  if(!next.p.sound)return;
  if(next.p.level>prev.p.level&&next.p.level-prev.p.level<10)sound('levelup',true);
  // A reward notice (daily gift, mail, chest, quest) rings once: gems and items as loot, otherwise coins.
  if(next.toastId!==prev.toastId&&next.toastReward){const r=next.toastReward;sound(r.gems||r.res||r.solo||r.mats?'loot':'coin',true)}
 });
 const tap=(event:Event)=>{
  // Any tap is a user gesture: the audio context may start here (idempotent, only when sound is on).
  if(useGame.getState().p.sound)unlockAudio(true);
  const target=event.target instanceof Element?event.target.closest('button'):null;
  // The axes and Odin's Call have their own combat sounds; disabled buttons stay silent.
  if(!target||target.disabled||target.closest('.central,.battle-cry,.orb'))return;
  if(useGame.getState().p.sound)sound('ui',true);
 };
 document.addEventListener('click',tap,{capture:true,passive:true});
 return ()=>{unsubscribe();document.removeEventListener('click',tap,{capture:true})};
}
