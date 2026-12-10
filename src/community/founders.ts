// S$s FOUNDERS: red diamonds that record confirmed voluntary support of the studio (1 red = 1 USDT equivalent).
// Not a shop item: the owner credits them by hand. The server sends this state with the login reply (no extra request
// at game start); the device keeps the last answer so the header and the hero card can draw it at once.
// A player with red diamonds always sees them; `open` means the owner has opened new support for this player.

export type FoundersState={visible:boolean;red?:string;founder?:boolean;open?:boolean};
export type FoundersView={red:string;founder:boolean;open:boolean};
const KEY='vvr-founders';
const EVENT='vvr:founders';

export function cachedFounders():FoundersView|null{
 try{
  const v=JSON.parse(localStorage.getItem(KEY)??'null') as FoundersView|null;
  return v&&typeof v.red==='string'&&typeof v.founder==='boolean'&&typeof v.open==='boolean'?v:null;
 }catch{return null}
}

/** Called with the `founders` field of the login reply. Anything malformed is ignored (an older server sends none). */
export function rememberFounders(state:unknown){
 if(!state||typeof state!=='object'||typeof (state as FoundersState).visible!=='boolean')return;
 const s=state as FoundersState;
 const view:FoundersView|null=s.visible&&typeof s.red==='string'?{red:s.red,founder:!!s.founder,open:!!s.open}:null;
 try{view?localStorage.setItem(KEY,JSON.stringify(view)):localStorage.removeItem(KEY)}catch{/* shown next time */}
 window.dispatchEvent(new CustomEvent<FoundersView|null>(EVENT,{detail:view}));
}

export function onFounders(listener:(view:FoundersView|null)=>void){
 const handler=(e:Event)=>listener((e as CustomEvent<FoundersView|null>).detail);
 window.addEventListener(EVENT,handler);
 return ()=>window.removeEventListener(EVENT,handler);
}
