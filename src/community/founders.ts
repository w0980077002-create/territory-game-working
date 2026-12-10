// S$s FOUNDERS: red diamonds that record confirmed support of the studio (1 red = 1 USDT). The server keeps the
// balance; the device only caches what the server last said when the shop card loaded it, so the header line
// costs no request at launch.
import {community} from './client';

export type FoundersTier={usdt:number;stars:number};
export type FoundersState={red:string;founder:boolean;offer:boolean;tiers:FoundersTier[]};
type Cached={at:number;red:string;founder:boolean};
const KEY='vvr-founders';

export function cachedFounders():Cached|null{
 try{
  const v=JSON.parse(localStorage.getItem(KEY)??'null') as Cached|null;
  return v&&typeof v.red==='string'&&typeof v.founder==='boolean'&&Number.isFinite(v.at)?v:null;
 }catch{return null}
}

function remember(state:FoundersState){
 try{localStorage.setItem(KEY,JSON.stringify({at:Date.now(),red:state.red,founder:state.founder}))}catch{/* the header simply waits */}
 window.dispatchEvent(new CustomEvent('vvr:founders',{detail:state}));
}

export async function readFounders(){
 const state=await community<FoundersState>('founders',{},AbortSignal.timeout?.(7500));
 remember(state);
 return state;
}

export const foundersInvoice=(usdt:number)=>
 community<{status:string;link?:string;order?:string}>('founders_invoice',{usdt},AbortSignal.timeout?.(7500));
