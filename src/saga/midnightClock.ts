import config from '../../config/midnight-2027.v1.json';
import {isolatedProfile} from '../core/profile';

const DAY=86_400_000;
const search=()=>new URLSearchParams(typeof window==='undefined'?'':window.location?.search??'');
/** A separate test hero (own save key) sees the event on a chosen day: ?hero=midnight-2027&midnightDay=0…8. */
const previewDay=(()=>{
 const query=search();
 if(!isolatedProfile||query.get('hero')!=='midnight-2027')return undefined;
 const day=Number(query.get('midnightDay')??1);
 return Number.isInteger(day)&&day>=0&&day<=8?day:1;
})();
/** The holiday starts in Telegram. Packages for other storefronts are built with this name defined and stay without it. */
declare const __VVR_PORTAL_PREVIEW__:unknown;
const portalPackage=typeof __VVR_PORTAL_PREVIEW__!=='undefined';
export const midnightEnabled=config.enabled&&!portalPackage||previewDay!==undefined;

let offset=0;
/** The clock of the event: the device clock corrected by the time of the server that serves the game. */
export function midnightNow(now=Date.now()){
 if(previewDay!==undefined)return Date.parse(config.startAt)+(previewDay-1)*DAY+now%DAY;
 return now+offset;
}
/** A device clock a minute off is left alone: the answer itself is only accurate to a second or so. */
export function clockOffset(serverDate:string|null,sentAt:number,receivedAt:number){
 const server=Date.parse(serverDate??'');
 if(!Number.isFinite(server)||receivedAt<sentAt)return 0;
 const difference=server+500-(sentAt+receivedAt)/2;
 return Math.abs(difference)>60_000?difference:0;
}
/** One small request to our own address. Without an answer the device clock stays. */
export async function syncMidnightClock(){
 if(!midnightEnabled||previewDay!==undefined||typeof window==='undefined')return;
 try{
  const sentAt=Date.now();
  const response=await fetch(window.location.pathname+'?clock='+sentAt,{method:'HEAD',cache:'no-store'});
  if(response.ok)offset=clockOffset(response.headers.get('date'),sentAt,Date.now());
 }catch{/* offline: the device clock is good enough for a keepsake */}
}
