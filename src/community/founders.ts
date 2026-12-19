// S$s FOUNDERS: red diamonds that record confirmed voluntary support of the studio (1 red = 1 USDT equivalent).
// Not a shop item: the owner credits them by hand. The server sends this state with the login reply (no extra request
// at game start); the device keeps the last answer so the header and the hero card can draw it at once.
// A player with red diamonds always sees them; `open` means the owner has opened new support for this player.

// FOUNDERS 1000 (`first1000`, only while the owner has opened that campaign): the permanent cosmetic title «Основатель»
// for the first 1000 confirmed players, and the public counter of verified Founders (no names or ids).

export type First1000={founder:boolean;count:number;limit:number};
export type FoundersState={visible:boolean;red?:string;founder?:boolean;open?:boolean;first1000?:First1000};
export type FoundersView={red:string;founder:boolean;open:boolean};
const KEY='vvr-founders';
const EVENT='vvr:founders';
const FIRST_KEY='vvr-founders-1000';
const FIRST_EVENT='vvr:founders-1000';
const count=(n:unknown)=>typeof n==='number'&&Number.isInteger(n)&&n>=0;
function first1000(value:unknown):First1000|null{
 const v=value as First1000|null|undefined;
 return v&&typeof v==='object'&&typeof v.founder==='boolean'&&count(v.count)&&count(v.limit)&&v.limit>0&&v.count<=v.limit
  ?{founder:v.founder,count:v.count,limit:v.limit}:null;
}

export function cachedFounders():FoundersView|null{
 try{
  const v=JSON.parse(localStorage.getItem(KEY)??'null') as FoundersView|null;
  return v&&typeof v.red==='string'&&typeof v.founder==='boolean'&&typeof v.open==='boolean'?v:null;
 }catch{return null}
}

/** Apply only a server-supplied title/counter; undefined (old server or failed refresh) leaves the cache intact. */
export function rememberFirst1000(state:unknown):First1000|null|undefined{
 const first=first1000(state);
 if(state!==null&&!first)return undefined;
 try{first?localStorage.setItem(FIRST_KEY,JSON.stringify(first)):localStorage.removeItem(FIRST_KEY)}catch{/* shown next time */}
 window.dispatchEvent(new CustomEvent<First1000|null>(FIRST_EVENT,{detail:first}));
 return first;
}

/** Called with the `founders` field of the login reply. Anything malformed is ignored (an older server sends none). */
export function rememberFounders(state:unknown){
 if(!state||typeof state!=='object'||typeof (state as FoundersState).visible!=='boolean')return;
 const s=state as FoundersState;
 const view:FoundersView|null=s.visible&&typeof s.red==='string'?{red:s.red,founder:!!s.founder,open:!!s.open}:null;
 try{view?localStorage.setItem(KEY,JSON.stringify(view)):localStorage.removeItem(KEY)}catch{/* shown next time */}
 window.dispatchEvent(new CustomEvent<FoundersView|null>(EVENT,{detail:view}));
 rememberFirst1000(first1000(s.first1000));
}

/** The last FOUNDERS 1000 answer; null while the campaign is closed (or before the first login). */
export function cachedFirst1000():First1000|null{
 try{return first1000(JSON.parse(localStorage.getItem(FIRST_KEY)??'null'))}catch{return null}
}

export function onFirst1000(listener:(view:First1000|null)=>void){
 const handler=(e:Event)=>listener((e as CustomEvent<First1000|null>).detail);
 window.addEventListener(FIRST_EVENT,handler);
 return ()=>window.removeEventListener(FIRST_EVENT,handler);
}

export function onFounders(listener:(view:FoundersView|null)=>void){
 const handler=(e:Event)=>listener((e as CustomEvent<FoundersView|null>).detail);
 window.addEventListener(EVENT,handler);
 return ()=>window.removeEventListener(EVENT,handler);
}
