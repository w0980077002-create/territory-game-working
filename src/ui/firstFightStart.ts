import {useEffect,useRef} from 'react';
import {battle} from '../game/Battle';
import {isolatedProfile} from '../core/profile';

/** How long a player may look at the still scene before the march starts by itself. */
export const FIRST_FIGHT_AUTOSTART_MS=3500;
/** A brand-new hero has nothing to look up yet: the very first march starts almost at once. */
export const NEW_HERO_AUTOSTART_MS=900;
/** A finger already on its way to the start button must not pause the march that has just begun by itself. */
export const AUTOSTART_TAP_GUARD_MS=1500;
/** Test heroes keep a still scene unless a check asks for the players' behaviour with `&autostart`. */
const enabled=()=>!isolatedProfile||new URLSearchParams(location.search).has('autostart');
let startedAt=-Infinity;
/** True for a tap on the axes or the battle line that was meant to start the fight, not to stop it. */
export const lateStartTap=(target:EventTarget|null,now=performance.now())=>
 now-startedAt<AUTOSTART_TAP_GUARD_MS&&target instanceof Element&&!!target.closest('.bottom .central,.battle-row .battle-status');

/**
 * Players who pressed nothing never saw the game move, on the first launch and on every return to it. The campaign
 * starts by itself once per launch. Only while `waiting` (a resting hero, no window open, the Telegram copy
 * already read) and only until the first march of this launch: a player who pauses stays paused. `Battle.resume` keeps
 * its own guards for saves and windows.
 */
export function useFirstFightStart(waiting:boolean,running:boolean,newHero=false){
 const marched=useRef(false);
 useEffect(()=>{if(running)marched.current=true},[running]);
 useEffect(()=>{
  if(!waiting||marched.current||!enabled())return;
  // An interval, not a timeout: a launch hidden at that moment gets its start after the player is back.
  const timer=setInterval(()=>{
   if(document.hidden)return;
   clearInterval(timer);
   battle?.resume();
   if(battle?.running)startedAt=performance.now();
  },newHero?NEW_HERO_AUTOSTART_MS:FIRST_FIGHT_AUTOSTART_MS);
  return()=>clearInterval(timer);
 },[waiting,newHero]);
}
