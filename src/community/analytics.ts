import {acquisitionSource,setAnalyticsSink,track,type AnalyticsData,type AnalyticsKind} from '../core/analyticsBus';
import {useGame,SAVE_KEY} from '../core/store';
import {startRealmWatch} from '../core/realmWatch';

/** A queued fact: its own id (the server stores an id once), the app session it happened in and when. */
type Pending={id:string;session:string;kind:AnalyticsKind;at:number;data:AnalyticsData};
/** Where the queue outlives the page: a launch that ends before its batch went out sends it on the next launch. */
export type AnalyticsStore={load():unknown;save(queue:Pending[]):void};
const MAX_AGE_MS=7*24*3600_000;  // the server places an event at most a week back
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function restore(saved:unknown,now:number):Pending[]{
 if(!Array.isArray(saved))return [];
 return saved.filter((e):e is Pending=>!!e&&typeof e==='object'&&uuid.test(String(e.id))&&uuid.test(String(e.session))&&
  typeof e.kind==='string'&&Number.isFinite(e.at)&&now-e.at<MAX_AGE_MS&&e.at<=now+60_000&&!!e.data&&typeof e.data==='object');
}
export const ANALYTICS_BATCH=25,ANALYTICS_QUEUE=200,ANALYTICS_FLUSH_MS=60_000,ANALYTICS_URGENT_MS=1000;
/** After the launch's first fight, fights are summed per mode: one «battles» fact at most every 5 minutes, at 50 fights, or on hide (#81, ТЗ14). */
export const BATTLE_SUMMARY_MS=5*60_000,BATTLE_SUMMARY_MAX=50;
type BattleSum={count:number;wins:number;seconds:number;stage:number;since:number};
// Telegram's invoice callback often comes just before the player closes the Mini App: it is sent within a second,
// not on the next regular tick (a cancelled bundle on Android was lost that way).
const urgentKinds=new Set<AnalyticsKind>(['checkout']);
const version='1.0';
const token=(value:string,max:number)=>value.toLowerCase().replace(/[^a-z0-9_.:-]+/g,'_').slice(0,max)||'unknown';

/** Error text without addresses, ids or long numbers; at most 120 characters. */
export function cleanErrorMessage(message:string){
 return message.replace(/https?:\/\/\S+/g,'<url>').replace(/[\w.+-]+@[\w.-]+/g,'<email>').replace(/\d{4,}/g,'#').replace(/\s+/g,' ').trim().slice(0,120);
}

/** Where it broke: script name and position of the two top frames, nothing else from the stack. Positions are split
 * into groups of three because longer numbers are masked on the way to the database. */
export function errorPlace(error:unknown){
 const stack=typeof (error as {stack?:unknown}|undefined)?.stack==='string'?(error as {stack:string}).stack:'';
 const places=[...stack.matchAll(/([\w.-]+\.[jt]sx?)(?:\?[^\s:)]*)?:(\d+):(\d+)/g)].slice(0,2)
  .map(([,file,line,column])=>file.slice(0,24)+':'+[line,column].map(n=>n.replace(/\B(?=(\d{3})+$)/g,'.')).join(':'));
 return places.length?places.join(' < ')+' ':'';
}

export function createAnalytics(send:(events:object[],closing:boolean)=>Promise<unknown>,now=()=>Date.now(),store?:AnalyticsStore,
 options:{summarizeBattles?:boolean}={}){
 const session=crypto.randomUUID();
 let saved:unknown;
 try{saved=store?.load()}catch{saved=undefined}
 const queue:Pending[]=restore(saved,now()).slice(-ANALYTICS_QUEUE);
 const persist=()=>{try{store?.save(queue)}catch{/* storage full or private mode: the queue still lives in memory */}};
 const errors=new Map<string,number>();
 let flushing=false,again=false,retryAt=0,soon:ReturnType<typeof setTimeout>|undefined;
 const sums=new Map<string,BattleSum>();
 // The launch's first fight stays a single «battle» fact: the first-entry funnel needs when and in which session it happened.
 let firstFight=true;
 /** Moves finished summaries (or all of them, when the page hides) into the queue as «battles» facts. */
 const settle=(all:boolean)=>{
  for(const [mode,sum] of sums){
   if(!all&&sum.count<BATTLE_SUMMARY_MAX&&now()-sum.since<BATTLE_SUMMARY_MS)continue;
   sums.delete(mode);
   push('battles',{mode,count:sum.count,wins:sum.wins,seconds:sum.seconds,stage:sum.stage});
  }
 };
 const push=(kind:AnalyticsKind,data:AnalyticsData)=>{
  queue.push({id:crypto.randomUUID(),session,kind,at:now(),data});
  if(queue.length>ANALYTICS_QUEUE)queue.splice(0,queue.length-ANALYTICS_QUEUE);
  persist();
 };
 const add=(kind:AnalyticsKind,data:AnalyticsData)=>{
  // A newcomer who leaves within the first minute was indistinguishable from one who never fought: this one fact goes out at once.
  const newcomerFight=options.summarizeBattles&&kind==='battle'&&firstFight&&data.stage===1;
  if(options.summarizeBattles&&kind==='battle'&&firstFight)firstFight=false;
  else if(options.summarizeBattles&&kind==='battle'){
   const mode=token(String(data.mode??'unknown'),16);
   const sum=sums.get(mode)??{count:0,wins:0,seconds:0,stage:1,since:now()};
   sum.count++;if(data.win===true)sum.wins++;
   sum.seconds+=Math.max(0,Math.min(3600,Math.round(Number(data.seconds)||0)));
   sum.stage=Math.max(sum.stage,Math.max(1,Math.round(Number(data.stage)||1)));
   sums.set(mode,sum);
   settle(false);
   return;
  }
  if(kind==='error'){
   const code=token(String(data.code??'error'),40),seen=errors.get(code)??0;
   if(seen>=5)return;
   errors.set(code,seen+1);
   data={code,...(typeof data.message==='string'&&data.message?{message:cleanErrorMessage(data.message)}:{})};
  }
  for(const key of ['mode','sku','currency','version','source','from','result','phase','order'])
   if(typeof data[key]==='string')data={...data,[key]:token(data[key] as string,key==='sku'?48:key==='order'?36:24)};
  push(kind,data);
  if((urgentKinds.has(kind)||newcomerFight)&&!soon)soon=setTimeout(()=>{soon=undefined;void flush()},ANALYTICS_URGENT_MS);
 };
 /** `closing`: the page is being hidden, so the request is sent with keepalive and survives the WebView closing. */
 const flush=async(closing=false):Promise<void>=>{
  settle(closing);
  if(flushing){again=true;return}
  if(!queue.length||now()<retryAt)return;
  flushing=true;again=false;
  const batch=queue.slice(0,ANALYTICS_BATCH),sentAt=now();
  try{
   await send(batch.map(e=>({kind:e.kind,id:e.id,session:e.session,ago:Math.max(0,Math.min(604800,Math.round((sentAt-e.at)/1000))),...e.data})),closing);
   // Only what was sent leaves the queue (events added meanwhile stay); a resend of the same ids is stored once.
   const sent=new Set(batch.map(e=>e.id));
   for(let i=queue.length-1;i>=0;i--)if(sent.has(queue[i].id))queue.splice(i,1);
   persist();
   retryAt=0;
  }catch{retryAt=now()+60_000;}
  finally{flushing=false;}
  // A flush asked for while one was in flight (an urgent event) runs right after it.
  if(again&&!retryAt)return flush(closing);
 };
 return {session,queue,add,flush,pendingBattles:()=>[...sums.values()].reduce((n,s)=>n+s.count,0)};
}

export function queueStore(key:string):AnalyticsStore{
 return {load:()=>JSON.parse(localStorage.getItem(key)??'[]'),save:queue=>localStorage.setItem(key,JSON.stringify(queue))};
}

let started=false;
/**
 * Signed Telegram players only. Reports entry (with its acquisition source), progress, battles, purchases, client errors and
 * active time. Whether an entry is the player's first is decided by the server from its own records (#81 C2): a local
 * flag could mark it as used before the server ever received it.
 */
export function startAnalytics(startParam?:string|null){
 if(started)return;
 started=true;
 const client=import('./client');  // loaded up front: on hide there is no time left to fetch a module
 // Reports go straight to the database (vvr_direct); the Edge Function remains the fallback (Мастер-ТЗ №14).
 const sender=createAnalytics((events,closing)=>client.then(({community,communityKeepalive,directOrEdge})=>
  directOrEdge('track',{events},()=>closing?communityKeepalive('track',{events}):community('track',{events}),undefined,closing)),
  undefined,queueStore(SAVE_KEY+':analytics-queue'),{summarizeBattles:true});
 setAnalyticsSink(sender.add);
 const p=useGame.getState().p;
 track('enter',{version,stage:p.stage,source:acquisitionSource(startParam)});
 let stage=p.stage;
 useGame.subscribe(state=>{
  if(state.p.stage>stage){stage=state.p.stage;track('stage',{stage,level:state.p.level});}
 });
 startRealmWatch();
 let visibleSince=document.hidden?0:performance.now(),active=0;
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
   if(visibleSince)active+=performance.now()-visibleSince;
   visibleSince=0;
   track('session',{seconds:Math.min(86400,Math.round(active/1000))});
   void sender.flush(true);
  }else visibleSince=performance.now();
 });
 window.addEventListener('error',event=>track('error',{code:event.error?.name??'error',message:errorPlace(event.error)+String(event.message??'')}));
 window.addEventListener('unhandledrejection',event=>{
  const reason=event.reason as {name?:string;message?:string}|undefined;
  track('error',{code:'rejection_'+(reason?.name??'unknown'),message:errorPlace(reason)+String(reason?.message??'')});
 });
 setInterval(()=>void sender.flush(),ANALYTICS_FLUSH_MS);
 setTimeout(()=>void sender.flush(),3000);
}
