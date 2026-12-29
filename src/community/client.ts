import {tg} from '../core/telegram';
import {CommunityError,createDirectGateway,restBaseOf,type DirectAction} from './direct';
import {rememberFounders} from './founders';
import {dropSession,keepSession,savedSession} from './session';

const endpoint=import.meta.env.VITE_VVR_COMMUNITY_URL as string|undefined;
export const communityEnabled=!!endpoint;
export type Metric='world_boss_damage'|'arena_wins';
export type Trade={kind:'list';itemId:string;price:number}|{kind:'buy'|'cancel';listingId:string}
 |{kind:'request';catalogId:string;price:number}|{kind:'withdraw';requestId:string}|{kind:'fulfill';requestId:string;itemId:string};
export type Market={
 equipment?:{attack:number;equipped:string|null;enhancements?:Record<string,{rank:number;cost:number|null}>};
 gold:number;items:{id:string;catalogId:string;rank?:number}[];listings:{id:string;catalogId:string;rank?:number;price:number;mine:boolean;expired?:boolean}[];
 requests?:{id:string;catalogId:string;price:number;mine:boolean;expired:boolean}[];
 priceHistory?:{catalogId:string;price:number;at:string}[];
 history:{operationId:string;kind:Trade['kind']|'enhance';listingId?:string;price:number;at:string;commission?:number|null;sellerNet?:number|null}[];
};
export type GuildChange={kind:'create';name:string}|{kind:'apply'|'withdraw';guild:string}|
 {kind:'accept'|'reject';guild:string;applicant:string}|{kind:'leave'};
type GuildRole='leader'|'member';
export type GuildState={
 quests:{id:string;name:string;target:number;damage:number;gold:number;canClaim:boolean;claimed:boolean}[];
 directory:{id:string;name:string;members:number;applied:boolean}[];
 guild:{id:string;name:string;role:GuildRole;members:{name:string;role:GuildRole}[];applications:{id:string;name:string}[]}|null;
};
export type Chat={moderator:boolean;messages:{id:number;name:string;text:string;at:string}[]};
type Season={id:string;name:string;starts_at:string;ends_at:string};
export type Ranking={season:Season|null;seasons:Season[];rows:{rank:number;name:string;points:number;mine:boolean}[]};
export {CommunityError};
let session:Promise<string>|undefined;

async function request<T>(action:string,body:object,token?:string,signal?:AbortSignal,path='',keepalive=false):Promise<T>{
 if(!endpoint)throw new CommunityError(503);
 // keepalive lets a small request outlive the page (the Mini App closing right after a tap).
 const response=await fetch(endpoint+path,{method:'POST',credentials:'omit',signal,keepalive,
  headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
  body:JSON.stringify(path?body:{action,body}),
 });
 if(!response.ok)throw new CommunityError(response.status);
 return response.json() as Promise<T>;
}

export function connectCommunity(){
 if(session)return session;
 const initData=tg()?.initData;
 if(!initData)return Promise.reject(new CommunityError(401));
 session=request<{token:string;founders?:unknown}>('login',{initData},undefined,AbortSignal.timeout?.(7500)).then(reply=>{
  rememberFounders(reply.founders);
  keepSession(initData,reply.token);
  return reply.token;
 }).catch(error=>{
  // The page was reloaded after the signature had aged: go on with the session this launch already has.
  const saved=error instanceof CommunityError&&error.status===401?savedSession(initData):undefined;
  if(saved)return saved;
  session=undefined;
  throw error;
 });
 return session;
}

/** A session the server refused is not offered again. */
async function forget(refused:Promise<string>){
 session=undefined;
 try{dropSession(await refused)}catch{/* the login itself failed: there is no token */}
}

async function authenticated<T>(action:string,body:object,signal?:AbortSignal,path='',keepalive=false){
 const current=connectCommunity();
 try{return await request<T>(action,body,await current,signal,path,keepalive);}
 catch(error){
  if(error instanceof CommunityError&&error.status===401&&session===current)await forget(current);
  throw error;
 }
}

export function community<T>(action:string,body:object={},signal?:AbortSignal){
 return authenticated<T>(action,body,signal);
}
/** A small report that must reach the server even if the Mini App is being closed (analytics on hide). */
export function communityKeepalive<T>(action:string,body:object){
 return authenticated<T>(action,body,undefined,'',true);
}

// ── Direct database gateway (Мастер-ТЗ №14): see ./direct.ts ──
const gateway=createDirectGateway({
 restBase:restBaseOf(endpoint),key:(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string|undefined)??'',
 token:()=>connectCommunity(),
});
export const directGatewayEnabled=gateway.enabled;
export const directOrEdge=gateway.directOrEdge;
export type {DirectAction};

type BrotherhoodResource='gold'|'gems'|'horn'|'chaosite'|'rune_scrolls'|'summon_seals'|'relic_shards';
export type BrotherhoodResources=Partial<Record<BrotherhoodResource,number>>;
export type BrotherhoodAward={id:string;kind:'welcome'|'oath'|'level'|'legend';tier:number;payload:BrotherhoodResources;received:boolean};
export type BrotherhoodPair={
 id:string;inviterId:string;name:string;active:boolean;days:number;verifiedLevel?:number;verifiedXp?:number;awards:BrotherhoodAward[];
};
export type BrotherhoodRewards={
 welcome:{inviter:BrotherhoodResources;invitee:BrotherhoodResources};
 level:Record<string,BrotherhoodResources>;
 oath:Record<string,BrotherhoodResources>;
 legend:Record<string,{title:'comrade'|'leader'|'chief';resources:BrotherhoodResources;honor?:string}>;
};
type BrotherhoodState={
 enabled:boolean;rewards:BrotherhoodRewards;incoming:BrotherhoodPair|null;outgoing:BrotherhoodPair[];
 invited:number;active:number;qualifiedFriends?:number;legendAwards?:BrotherhoodAward[];wallet:BrotherhoodResources;
};
export type BrotherhoodStats={
 enabled:boolean;invited:number;active:number;tiers:Record<string,number>;
 issued:BrotherhoodResources;rejections:Partial<Record<'self_referral'|'foreign_or_unknown_award',number>>;
};
type BrotherhoodClaim={status:'received';wallet:BrotherhoodResources}|{status:'paused'|'unavailable'};
export function claimBrotherhood(award:string){
 return community<BrotherhoodClaim>('brotherhood_claim',{award},AbortSignal.timeout?.(7500));
}
export function readBrotherhoodAdmin(enabled?:boolean){
 return community<BrotherhoodStats>('brotherhood_admin',enabled===undefined?{}:{enabled},AbortSignal.timeout?.(7500));
}

export type ReferralState={
 startParam:string;
 rows:{id:string;name:string;at:string;status:'confirmed'|'rewarded'}[];
 next:string|null;
 brotherhood?:BrotherhoodState;
};
export function readReferrals(before:string|null){
 return community<ReferralState>('referrals',before?{before}:{},AbortSignal.timeout?.(7500));
}

export type W066Snapshot={revision:number;raw:string;at:string};
export function stageArenaGear(snapshot:object){
 return authenticated<string>('',{snapshot},AbortSignal.timeout(7500),'/arena-loadout');
}

export function readW066Snapshot(previous:boolean){
 return authenticated<W066Snapshot|null>('',{previous},undefined,'/backup');
}

export function storeW066Snapshot(expected:number,requestId:string,raw:string){
 // Keep the original wire format for profiles that never received a personal item.
 let protectedGear=false;
 try{protectedGear=!!JSON.parse(raw)?.saga?.box?.hunt?.made?.length}catch{ /* invalid snapshots are rejected by the server */ }
 return authenticated<number>('',{expected,requestId,raw,...(protectedGear?{gearVersion:1}:{})},undefined,'/backup');
}

export function requestCampaignProof<T>(body:object,timeout=10000){
 return requestW066Function<T>('vvr-campaign',body,timeout);
}

/** Backed red ledger (vvr-red-ledger): balance, fleet share, spends and withdrawal requests. */
export function requestRedLedger<T>(body:object){
 return requestW066Function<T>('vvr-red-ledger',body,7500);
}

export function requestTeamArena<T>(body:object){
 return requestW066Function<T>('vvr-arena',body,7500);
}

async function requestW066Function<T>(slug:string,body:object,timeout:number):Promise<T>{
 if(!endpoint)throw new CommunityError(503);
 const url=new URL(endpoint,location.href);
 url.pathname=url.pathname.replace(/vvr-community\/?$/,slug);
 const response=await fetch(url,{
  method:'POST',credentials:'omit',signal:AbortSignal.timeout?.(timeout),
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+await connectCommunity()},
  body:JSON.stringify(body),
 });
 if(!response.ok){
  if(response.status===401&&session)await forget(session);
  throw new CommunityError(response.status);
 }
 return response.json() as Promise<T>;
}

export type PremiumOffer={sku:string;price:number;resource:string;amount:number};
export type PremiumWallet={status:'ok';balance:number;offers:PremiumOffer[];purchaseAvailable?:boolean};
export type PremiumPurchase={status:'ok';balance:number;receipt:PremiumOffer&{operationId:string}}|
 {status:'insufficient'|'unavailable'|'refunded';balance:number};

export const requestGameRed=<T>(body:object)=>community<T>('game_red',body,AbortSignal.timeout?.(7500));
export const readPremiumWallet=()=>community<PremiumWallet>('premium_wallet',{},AbortSignal.timeout?.(7500));
export const buyPremiumOffer=(sku:string,operationId:string)=>
 community<PremiumPurchase>('premium_wallet',{sku,operationId},AbortSignal.timeout?.(7500));
