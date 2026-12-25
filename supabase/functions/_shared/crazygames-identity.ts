// Server-only identity contract, not wired into any Edge endpoint.
// https://docs.crazygames.com/sdk/user/#verify-the-token
// Inject a trusted JOSE library at server startup only. The game has no authority to
// choose keys, title scope, verifier options, clock, or the returned player identity.
const JWKS_URL='https://userportal.crazygames.com/.well-known/jwks.json';
const MAX_LIFETIME_SECONDS=3600;
export interface CrazyGamesJose<KeySet>{
 createRemoteJWKSet(url:URL):KeySet;
 jwtVerify(token:string,keyset:KeySet,options:{algorithms:['RS256'];requiredClaims:string[];currentDate:Date;clockTolerance:number}):Promise<{
  protectedHeader:{[key:string]:unknown};payload:{[key:string]:unknown};
 }>;
}
export type CrazyGamesIdentity={provider:'crazygames';subject:string};
export function createCrazyGamesIdentityVerifier<KeySet>(gameId:string,jose:CrazyGamesJose<KeySet>){
 if(typeof gameId!=='string'||!/^\d{1,32}$/.test(gameId))throw Error('A configured CrazyGames game ID is required');
 const keyset=jose.createRemoteJWKSet(new URL(JWKS_URL));
 return async function verifyIdentity(token:unknown,nowMs=Date.now()):Promise<CrazyGamesIdentity|undefined>{
  if(typeof token!=='string'||token.length>16384||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))return;
  if(!Number.isSafeInteger(nowMs)||nowMs<0||!Number.isFinite(new Date(nowMs).getTime()))return;
  try{
   const {protectedHeader:h,payload:p}=await jose.jwtVerify(token,keyset,{
    algorithms:['RS256'],requiredClaims:['userId','gameId','iat','exp'],currentDate:new Date(nowMs),clockTolerance:0,
   });
   // Only the recommended IN_GAME_AUTH key, not legacy tokens or injected key locations.
   if(h.alg!=='RS256'||h.kid!=='ingame-auth'||['jku','jwk','x5u','x5c'].some(k=>k in h))return;
   const now=Math.floor(nowMs/1000),iat=p.iat,exp=p.exp,nbf=p.nbf;
   if(p.gameId!==gameId||typeof iat!=='number'||typeof exp!=='number'||!Number.isSafeInteger(iat)||!Number.isSafeInteger(exp)||
    iat<0||iat>now||exp<=now||exp<=iat||exp-iat>MAX_LIFETIME_SECONDS)return;
   if(nbf!==undefined&&(typeof nbf!=='number'||!Number.isSafeInteger(nbf)||nbf<0||nbf>now||nbf>=exp))return;
   const subject=p.userId;
   if(typeof subject!=='string'||subject.length===0||subject.length>256||subject.trim()!==subject||/[\p{Cc}\p{Cf}]/u.test(subject))return;
   // No username/avatar/token retained; an external subject is NOT a W066 UUID or session.
   return {provider:'crazygames',subject};
  }catch{return undefined}
 };
}
