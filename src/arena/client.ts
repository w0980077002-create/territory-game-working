import {telegramAccountId} from '../core/telegram';
import {platform} from '../platform';
import type {ConsumableId,ConsumablesQuote} from './potion';
import {arenaApiOrigin,onlineArenaEnabled} from './staging';

const sessionKey=()=> 'vvr-arena-session:'+(telegramAccountId()??localFixture()??'anonymous');
let tabId:string;
let memorySession:{key:string;token:string}|undefined;
let pendingLogin:{key:string;promise:Promise<string>}|undefined;
export class ArenaRequestError extends Error{
 constructor(readonly status:number,message:string){super(message)}
}
export function tokenFromSession(){
 const key=sessionKey();
 if(memorySession?.key===key)return memorySession.token;
 try{return sessionStorage.getItem(key)??''}catch{return ''}
}
export function saveSession(token:string){
 const key=sessionKey();
 memorySession={key,token};
 try{sessionStorage.setItem(key,token)}catch{/* In-memory session is still active. */}
}
const localFixture=()=>!arenaApiOrigin&&location.hostname==='127.0.0.1'?
 new URLSearchParams(location.search).get('arenaLocal'):null;
export async function request<T>(path:string,token='',data?:Record<string,unknown>):Promise<T>{
 const response=await fetch(arenaApiOrigin+'/arena-api/'+path,{
  method:data?'POST':'GET',signal:AbortSignal.timeout(4500),cache:'no-store',
  headers:{...(token?{Authorization:'Bearer '+token,'X-Arena-Tab':tabId??=crypto.randomUUID()}:{}),
   ...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,
 });
 const result=await response.json();
 if(!response.ok)throw new ArenaRequestError(response.status,result.error??'Арена временно недоступна');
 return result as T;
}
async function authenticate(){
 const fixture=localFixture();
 const initData=platform().auth.credential()?.initData||(fixture? (await request<{initData:string}>('local?user='+fixture)).initData:'');
 if(!initData)throw new Error('Войдите через Telegram');
 const session=await request<{token:string}>('auth','',{initData});
 saveSession(session.token);
 return session.token;
}
// Boot, the lobby and a first tap can all request the same session.
export function login(){
 const key=sessionKey();
 if(pendingLogin?.key===key)return pendingLogin.promise;
 const promise=authenticate().finally(()=>{if(pendingLogin?.promise===promise)pendingLogin=undefined});
 pendingLogin={key,promise};
 return promise;
}
export const signedArena=()=>onlineArenaEnabled&&(platform().auth.signed()||!!localFixture());

export async function sessionRequest<T>(path:string,data?:Record<string,unknown>){
 const token=tokenFromSession()||await login();
 try{return await request<T>(path,token,data);}
 catch(error){
  if(!(error instanceof ArenaRequestError)||error.status!==401)throw error;
  saveSession('');
  return request<T>(path,await login(),data);
 }
}
export type ConsumableOperation={operation:string;stage:number;price:number;item:ConsumableId};
export const consumablesRequest=(data?:ConsumableOperation)=>sessionRequest<ConsumablesQuote>('live/consumables',data);
