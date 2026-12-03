import {acquisitionSource,setAnalyticsSink,track,type AnalyticsData,type AnalyticsKind} from '../core/analyticsBus';
import {useGame,SAVE_KEY} from '../core/store';
import {startRealmWatch} from '../core/realmWatch';

type Pending={kind:AnalyticsKind;at:number;data:AnalyticsData};
export const ANALYTICS_BATCH=25,ANALYTICS_QUEUE=200,ANALYTICS_FLUSH_MS=20_000,ANALYTICS_URGENT_MS=1000;
// Telegram's invoice callback often comes just before the player closes the Mini App: it is sent within a second,
// not on the next 20-second tick (a cancelled bundle on Android was lost that way).
const urgentKinds=new Set<AnalyticsKind>(['checkout']);
const version='1.0';
const token=(value:string,max:number)=>value.toLowerCase().replace(/[^a-z0-9_.:-]+/g,'_').slice(0,max)||'unknown';

/** Error text without addresses, ids or long numbers; at most 120 characters. */
export function cleanErrorMessage(message:string){
 return message.replace(/https?:\/\/\S+/g,'<url>').replace(/[\w.+-]+@[\w.-]+/g,'<email>').replace(/\d{4,}/g,'#').replace(/\s+/g,' ').trim().slice(0,120);
}

export function createAnalytics(send:(events:object[],closing:boolean)=>Promise<unknown>,now=()=>Date.now()){
 const session=crypto.randomUUID();
 const queue:Pending[]=[];
 const errors=new Map<string,number>();
 let flushing=false,again=false,retryAt=0,soon:ReturnType<typeof setTimeout>|undefined;
 const add=(kind:AnalyticsKind,data:AnalyticsData)=>{
  if(kind==='error'){
   const code=token(String(data.code??'error'),40),seen=errors.get(code)??0;
   if(seen>=5)return;
   errors.set(code,seen+1);
   data={code,...(typeof data.message==='string'&&data.message?{message:cleanErrorMessage(data.message)}:{})};
  }
  for(const key of ['mode','sku','currency','version','source','from','result','phase','order'])
   if(typeof data[key]==='string')data={...data,[key]:token(data[key] as string,key==='sku'?48:key==='order'?36:24)};
  queue.push({kind,at:now(),data});
  if(queue.length>ANALYTICS_QUEUE)queue.splice(0,queue.length-ANALYTICS_QUEUE);
  if(urgentKinds.has(kind)&&!soon)soon=setTimeout(()=>{soon=undefined;void flush()},ANALYTICS_URGENT_MS);
 };
 /** `closing`: the page is being hidden, so the request is sent with keepalive and survives the WebView closing. */
 const flush=async(closing=false):Promise<void>=>{
  if(flushing){again=true;return}
  if(!queue.length||now()<retryAt)return;
  flushing=true;again=false;
  const batch=queue.slice(0,ANALYTICS_BATCH),sentAt=now();
  try{
   await send(batch.map(e=>({kind:e.kind,session,ago:Math.max(0,Math.min(604800,Math.round((sentAt-e.at)/1000))),...e.data})),closing);
   queue.splice(0,batch.length);
   retryAt=0;
  }catch{retryAt=now()+60_000;}
  finally{flushing=false;}
  // A flush asked for while one was in flight (an urgent event) runs right after it.
  if(again&&!retryAt)return flush(closing);
 };
 return {session,queue,add,flush};
}

let started=false;
/** Signed Telegram players only. Reports entry (with its acquisition source), progress, battles, purchases, client errors and active time. */
export function startAnalytics(startParam?:string|null){
 if(started)return;
 started=true;
 const client=import('./client');  // loaded up front: on hide there is no time left to fetch a module
 const sender=createAnalytics((events,closing)=>client.then(({community,communityKeepalive})=>
  closing?communityKeepalive('track',{events}):community('track',{events})));
 setAnalyticsSink(sender.add);
 const firstKey=SAVE_KEY+':analytics-entered';
 let first=false;
 try{first=!localStorage.getItem(firstKey);localStorage.setItem(firstKey,'1');}catch{/* private mode: counts as returning */}
 const p=useGame.getState().p;
 track('enter',{first:first&&p.stage===1&&p.kills===0,version,stage:p.stage,source:acquisitionSource(startParam)});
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
 window.addEventListener('error',event=>track('error',{code:event.error?.name??'error',message:String(event.message??'')}));
 window.addEventListener('unhandledrejection',event=>{
  const reason=event.reason as {name?:string;message?:string}|undefined;
  track('error',{code:'rejection_'+(reason?.name??'unknown'),message:String(reason?.message??'')});
 });
 setInterval(()=>void sender.flush(),ANALYTICS_FLUSH_MS);
 setTimeout(()=>void sender.flush(),3000);
}
