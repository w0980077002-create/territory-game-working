import {useEffect,useRef} from 'react';
import {battle} from '../game/Battle';
import {isolatedProfile} from '../core/profile';

/** How long a newcomer may look at the still scene before the march starts by itself. */
export const FIRST_FIGHT_AUTOSTART_MS=3500;
/** Test heroes keep a still scene unless a check asks for the players' behaviour with `&autostart`. */
const enabled=()=>!isolatedProfile||new URLSearchParams(location.search).has('autostart');

/**
 * Newcomers who never pressed «Начать первый бой» never saw the game move. The very first fight now starts by itself.
 * Only while `waiting` (nothing fought yet, no window open, the Telegram copy already read) and only until the first
 * march of this launch: a player who pauses stays paused. `Battle.resume` keeps its own guards for saves and windows.
 */
export function useFirstFightStart(waiting:boolean,running:boolean){
 const marched=useRef(false);
 useEffect(()=>{if(running)marched.current=true},[running]);
 useEffect(()=>{
  if(!waiting||marched.current||!enabled())return;
  // An interval, not a timeout: a launch hidden at that moment gets its start after the player is back.
  const timer=setInterval(()=>{if(!document.hidden)battle?.resume()},FIRST_FIGHT_AUTOSTART_MS);
  return()=>clearInterval(timer);
 },[waiting]);
}
