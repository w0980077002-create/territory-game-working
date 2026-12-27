/**
 * SDK test only: one serializable checkpoint, no direct browser storage.
 * The game's synchronous commit stages a draft in RAM; only SDK set + exact
 * raw readback advances the SDK-visible confirmed snapshot (not remote cloud acknowledgement). No automatic conflict overwrite.
 */
export const PLAYGAMA_TEST_PROGRESS_KEY='vvr_sdk_test_progress_v1';
export const PLAYGAMA_TEST_GAME_KEY='lootborn-portal-sdk-test-v1:playgama';
// Conservative local-test budget; NOT an asserted provider quota.
export const PLAYGAMA_TEST_MAX_BYTES=256*1024;
export type PlaygamaLanguage='ru'|'en';
type Snapshot={version:1;player:string|null;language:PlaygamaLanguage|null};
type Phase='locked'|'ready'|'pending'|'saved'|'failed'|'conflict';
export interface ProgressSdk{
 get(keys:string[],tryParseJson?:boolean):Promise<unknown>;
 set(keys:string[],data:string[]):Promise<unknown>;
}
export function decodeProgress(raw:string|null,maxBytes=PLAYGAMA_TEST_MAX_BYTES):Snapshot{
 if(raw===null)return {version:1,player:null,language:null};
 if(typeof raw!=='string'||!raw||new TextEncoder().encode(raw).length>maxBytes)throw Error('Invalid or oversized Bridge checkpoint');
 const p:unknown=JSON.parse(raw);
 if(!p||typeof p!=='object'||Array.isArray(p))throw Error('Invalid Bridge checkpoint');
 const v=p as Record<string,unknown>;
 if(Object.keys(v).length!==3||v.version!==1||!(v.player===null||(typeof v.player==='string'&&v.player.length>0))||
  !(v.language===null||v.language==='ru'||v.language==='en'))throw Error('Invalid Bridge checkpoint');
 return {version:1,player:v.player as string|null,language:v.language as PlaygamaLanguage|null};
}
export function readProgressResult(result:unknown):string|null{
 if(!Array.isArray(result)||result.length!==1||!(result[0]===null||(typeof result[0]==='string'&&result[0].length>0)))throw Error('Bridge returned invalid storage data');
 return result[0];
}
const kills=(raw:string|null)=>{if(raw===null)return 0;try{const n:unknown=JSON.parse(raw).kills;return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?n:0}catch{return 0}};
type Options={maxBytes?:number;delayMs?:number;timeoutMs?:number;retryDelayMs?:number};
class StorageTimeout extends Error{}
export function createPlaygamaProgress(sdk:ProgressSdk,initial:string|null,options:Options={}){
 const maxBytes=options.maxBytes??PLAYGAMA_TEST_MAX_BYTES,delay=options.delayMs??650,limit=options.timeoutMs??8000,retryDelay=options.retryDelayMs??750;
 if(!Number.isSafeInteger(maxBytes)||maxBytes<=0||!Number.isFinite(delay)||delay<0||!Number.isFinite(limit)||limit<=0||!Number.isFinite(retryDelay)||retryDelay<0)throw Error('Invalid checkpoint bounds');
 let confirmed=initial,base=decodeProgress(initial,maxBytes),draft={...base};
 let phase:Phase='locked',error:string|null=null,revision=0,acknowledged=0,confirmedWrites=0;
 let validate:((raw:string)=>boolean)|undefined,timer:ReturnType<typeof setTimeout>|undefined,flight:Promise<boolean>|undefined;
 const callbacks=new Set<()=>void>();
 const emit=()=>{for(const fn of callbacks)fn()};
 const stopped=()=>phase==='failed'||phase==='conflict';
 function stop(reason:Phase,message:string){
  if(stopped())return;
  phase=reason;error=message;clearTimeout(timer);timer=undefined;emit();
 }
 function activate(check:(raw:string)=>boolean){
  if(phase!=='locked')return !stopped();
  try{
   if(base.player!==null&&!check(base.player))throw Error('Invalid player progress; stored copy left untouched');
   validate=check;phase=confirmed===null?'ready':'saved';emit();return true;
  }catch{stop('failed','Invalid player progress; stored copy left untouched');return false}
 }
 function status(){return {phase,pending:revision!==acknowledged,confirmedWrites,confirmedKills:kills(base.player),loaded:initial!==null,error}}
 function checkActive(){
  if(!validate||stopped())throw Error('Bridge progress is locked');
 }
 async function bounded<T>(fn:()=>Promise<T>):Promise<T>{
  let alarm:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([Promise.resolve().then(fn),new Promise<never>((_,reject)=>{alarm=setTimeout(()=>reject(new StorageTimeout('Bridge storage timed out')),limit)})])}
  finally{clearTimeout(alarm)}
 }
 const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,retryDelay));
 // Only retry transport failures, not malformed or unexpected stored values.
 async function readCheckpoint():Promise<string|null>{
  let result:unknown;
  try{result=await bounded(()=>sdk.get([PLAYGAMA_TEST_PROGRESS_KEY],false))}
  catch{await pause();result=await bounded(()=>sdk.get([PLAYGAMA_TEST_PROGRESS_KEY],false))}
  return readProgressResult(result);
 }
 // A timed-out mutation may still be in flight. Wait once more for the SAME
 // promise; if it never settles, quarantine the session: no new set at all.
 async function writeCheckpoint(encoded:string){
  const settled=Promise.resolve().then(()=>sdk.set([PLAYGAMA_TEST_PROGRESS_KEY],[encoded]))
   .then(result=>result===false?'rejected' as const:'accepted' as const,()=>'rejected' as const);
  try{return await bounded(()=>settled)}
  catch(e){if(!(e instanceof StorageTimeout))throw e;return await bounded(()=>settled)}
 }
 function schedule(){
  if(timer!==undefined||flight||stopped())return;
  timer=setTimeout(()=>{timer=undefined;void flush()},delay);
 }
 function stage(next:Snapshot){
  checkActive();
  if(next.player===draft.player&&next.language===draft.language)return;
  const encoded=JSON.stringify(next);
  if(new TextEncoder().encode(encoded).length>maxBytes){
   stop('failed','Bridge checkpoint is too large; last confirmed copy retained');throw Error('Checkpoint too large');
  }
  draft=next;revision++;phase='pending';schedule();emit();
 }
 function stagePlayer(raw:string){
  checkActive();
  if(!validate!(raw)){stop('failed','Invalid player checkpoint; last confirmed copy retained');throw Error('Invalid player checkpoint')}
  stage({...draft,player:raw});
 }
 function stageLanguage(language:PlaygamaLanguage){
  if(language!=='en'&&language!=='ru')throw Error('Invalid language');
  stage({...draft,language});
 }
 function flush():Promise<boolean>{
  if(!validate||stopped())return Promise.resolve(false);
  if(flight)return flight;
  clearTimeout(timer);timer=undefined;
  if(revision===acknowledged)return Promise.resolve(true);
  flight=(async()=>{
   try{
    while(revision!==acknowledged&&!stopped()){
     const next={...draft},generation=revision,encoded=JSON.stringify(next);
     // One retry at most, only after a settled rejection and exact old readback.
     // Re-read immediately before each set; never replace an unfamiliar copy.
     for(let attempt=0;attempt<2;attempt++){
      const current=await readCheckpoint();
      if(current!==confirmed){stop('conflict','Bridge checkpoint changed elsewhere; no overwrite attempted');return false}
      const outcome=await writeCheckpoint(encoded);
      if(outcome==='rejected')await pause();
      const observed=await readCheckpoint();
      if(observed===encoded)break; // settled error-after-commit is still SDK-visible success
      if(outcome==='rejected'&&observed===confirmed){
       if(attempt===0)continue;
       stop('failed','Bridge checkpoint rejected twice; last verified checkpoint retained');return false;
      }
      stop('conflict','Bridge readback differed; no retry attempted');return false;
     }
     confirmed=encoded;base=next;acknowledged=generation;confirmedWrites++;
     phase=revision===acknowledged?'saved':'pending';emit();
    }
    return !stopped();
   }catch{stop('failed','Bridge write not confirmed; last verified checkpoint retained');return false}
  })().finally(()=>{flight=undefined;if(revision!==acknowledged&&!stopped())schedule()});
  return flight;
 }
 return {activate,status,stagePlayer,stageLanguage,flush,
  getPlayer:()=>draft.player,getLanguage:()=>draft.language,
  subscribe(fn:()=>void){callbacks.add(fn);return()=>{callbacks.delete(fn)}}};
}
