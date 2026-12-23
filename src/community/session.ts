/**
 * The server accepts Telegram's signature only for ten minutes after the Mini App is opened, while the session it issues
 * lives for twelve hours. A page reloaded later (Android restores a minimised Mini App that way) keeps the old signature,
 * so the session of that very launch is kept on the device and used when the server refuses the signature.
 * It belongs to one launch: another account or a new launch has another signature and never reads it.
 */
export const SESSION_KEY='vvr-community-session';
type Saved={launch:string;token:string};
const launchOf=(initData:string)=>new URLSearchParams(initData).get('hash')??'';
/** Expiry written by the server inside the token; the server still checks the token itself. */
function expiresAt(token:string){
 try{
  const {expires}=JSON.parse(atob(token.split('.')[0].replace(/-/g,'+').replace(/_/g,'/'))) as {expires?:unknown};
  return typeof expires==='number'?expires:0;
 }catch{return 0}
}
export function keepSession(initData:string,token:string){
 const launch=launchOf(initData);
 if(launch)try{localStorage.setItem(SESSION_KEY,JSON.stringify({launch,token} satisfies Saved))}catch{/* the session stays in memory */}
}
export function savedSession(initData:string,now=Date.now()){
 try{
  const saved=JSON.parse(localStorage.getItem(SESSION_KEY)??'null') as Partial<Saved>|null,launch=launchOf(initData);
  if(launch&&saved?.launch===launch&&typeof saved.token==='string'&&expiresAt(saved.token)>now+60_000)return saved.token;
 }catch{/* unreadable storage is the same as no session */}
 return undefined;
}
export function dropSession(token?:string){
 try{
  const saved=JSON.parse(localStorage.getItem(SESSION_KEY)??'null') as Partial<Saved>|null;
  if(!token||saved?.token===token)localStorage.removeItem(SESSION_KEY);
 }catch{/* nothing to drop */}
}
