// VVR #81 GP2: isolated GamePix identity verifier contract.
// Production must inject a trusted JOSE implementation; never inject request-controlled
// keys, URLs, verifier options or mocks. Not used by any deployed Edge function yet.
// SDK v3 source: https://partners.gamepix.com/sdk/doc/javascript
const ISSUER='https://auth.gamepix.com';
const JWKS_URL=ISSUER+'/.well-known/jwks.json';
const MAX_LIFETIME_SECONDS=15*60;
const MAX_JWT_CHARS=16384;
const MAX_SUBJECT_CHARS=256;

export type GamePixJwtOptions={
 issuer:string;
 audience:string;
 algorithms:['RS256'];
 requiredClaims:string[];
 currentDate:Date;
 clockTolerance:number;
};
export type GamePixVerifiedJwt={
 protectedHeader:{alg?:string;[key:string]:unknown};
 payload:{[key:string]:unknown};
};
/** Adapter for a standard JOSE library, supplied exclusively by trusted server startup. */
export interface GamePixJose<KeySet>{
 createRemoteJWKSet(url:URL):KeySet;
 jwtVerify(token:string,keyset:KeySet,options:GamePixJwtOptions):Promise<GamePixVerifiedJwt>;
}
export type GamePixIdentity={provider:'gamepix';subject:string};

/** Create once per configured title; JOSE keeps its bounded JWKS cache/rotation behavior. */
export function createGamePixIdentityVerifier<KeySet>(gameId:string,jose:GamePixJose<KeySet>){
 if(typeof gameId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(gameId))throw new Error('Invalid configured GamePix game ID');
 const audience='gpx:game:'+gameId;
 const keys=jose.createRemoteJWKSet(new URL(JWKS_URL));

 return async function verifyGamePixIdentity(token:unknown,nowMs=Date.now()):Promise<GamePixIdentity|undefined>{
  if(typeof token!=='string'||token.length>MAX_JWT_CHARS||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))return;
  if(!Number.isSafeInteger(nowMs)||nowMs<0||!Number.isFinite(new Date(nowMs).getTime()))return;
  const nowSeconds=Math.floor(nowMs/1000);
  try{
   const {protectedHeader,payload}=await jose.jwtVerify(token,keys,{
    issuer:ISSUER,audience,algorithms:['RS256'],requiredClaims:['iss','aud','sub','exp'],
    currentDate:new Date(nowMs),clockTolerance:0,
   });
   // Defense in depth: these checks apply only to library-verified claims.
   // Never read a subject from the client, local SDK mock or unverified JWT.
   if(protectedHeader.alg!=='RS256'||['jku','x5u','jwk','x5c'].some(key=>key in protectedHeader))return;
   if(payload.iss!==ISSUER)return;
   // GamePix tokens are scoped to one title. Reject unexpected multi-audience claims.
   if(payload.aud!==audience&&!(Array.isArray(payload.aud)&&payload.aud.length===1&&payload.aud[0]===audience))return;
   const exp=payload.exp,iat=payload.iat,nbf=payload.nbf;
   if(typeof exp!=='number'||!Number.isSafeInteger(exp)||exp<=nowSeconds||exp>nowSeconds+MAX_LIFETIME_SECONDS)return;
   if(iat!==undefined&&(typeof iat!=='number'||!Number.isSafeInteger(iat)||iat<0||iat>nowSeconds||iat>=exp||exp-iat>MAX_LIFETIME_SECONDS))return;
   if(nbf!==undefined&&(typeof nbf!=='number'||!Number.isSafeInteger(nbf)||nbf<0||nbf>nowSeconds||nbf>=exp))return;
   const subject=payload.sub;
   if(typeof subject!=='string'||subject.length===0||subject.length>MAX_SUBJECT_CHARS||subject.trim()!==subject||/[\p{Cc}\p{Cf}]/u.test(subject))return;
   // This is not a VVR player UUID, session or permission. Linking requires a
   // separate, server-enforced proof-of-ownership transaction.
   return {provider:'gamepix',subject};
  }catch{
   // Tokens, raw JOSE errors and claims must never enter logs or analytics.
   return undefined;
  }
 };
}
