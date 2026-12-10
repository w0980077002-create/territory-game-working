// S$s FOUNDERS: red diamonds that record confirmed voluntary support of the studio (1 red = 1 USDT equivalent).
// Not a shop item: the owner credits them by hand. The server keeps the balance and shows it only when the owner has
// switched on both the global and the player's personal switch. The device caches the last answer (loaded by the
// hero card), so the header line costs no request at game start.
import {community} from './client';

export type FoundersState={visible:boolean;red?:string;founder?:boolean};
type Cached={at:number;red:string;founder:boolean};
const KEY='vvr-founders';

export function cachedFounders():Cached|null{
 try{
  const v=JSON.parse(localStorage.getItem(KEY)??'null') as Cached|null;
  return v&&typeof v.red==='string'&&typeof v.founder==='boolean'&&Number.isFinite(v.at)?v:null;
 }catch{return null}
}

function remember(state:FoundersState){
 try{
  if(state.visible)localStorage.setItem(KEY,JSON.stringify({at:Date.now(),red:state.red??'0',founder:!!state.founder}));
  else localStorage.removeItem(KEY);
 }catch{/* the header simply waits */}
 window.dispatchEvent(new CustomEvent('vvr:founders',{detail:state}));
}

export async function readFounders(){
 const state=await community<FoundersState>('founders',{},AbortSignal.timeout?.(7500));
 remember(state);
 return state;
}
