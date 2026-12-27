import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,verify} from 'node:crypto';
import {createGamePixIdentityVerifier,type GamePixJose,type GamePixVerifiedJwt,type GamePixJwtOptions} from '../supabase/functions/_shared/gamepix-identity.ts';

const NOW=1_800_000_000_000,seconds=NOW/1000;
const iss='https://auth.gamepix.com',aud='gpx:game:test-fixture';
const basePayload={iss,aud,sub:'xsolla-fixture-id',iat:seconds-30,exp:seconds+870};
const token='header.payload.signature'; // for adapter-contract tests only
function fixture(result:GamePixVerifiedJwt={protectedHeader:{alg:'RS256'},payload:basePayload}){
 const keys={test:true};
 const urls:string[]=[];
 const calls:{token:string;options:GamePixJwtOptions}[]=[];
 const jose:GamePixJose<typeof keys>={
  createRemoteJWKSet(url){urls.push(url.href);return keys},
  async jwtVerify(raw,keyset,options){assert.equal(keyset,keys);calls.push({token:raw,options});return result}
 };
 return {jose,urls,calls};
}
test('fixed JWKS, audience, allowlisted algorithm and required claims; only verified subject returned',async()=>{
 const f=fixture(),verifyIdentity=createGamePixIdentityVerifier('test-fixture',f.jose);
 assert.deepEqual(await verifyIdentity(token,NOW),{provider:'gamepix',subject:'xsolla-fixture-id'});
 assert.deepEqual(f.urls,[iss+'/.well-known/jwks.json']);
 assert.deepEqual(f.calls,[{token,options:{issuer:iss,audience:aud,algorithms:['RS256'],requiredClaims:['iss','aud','sub','exp'],currentDate:new Date(NOW),clockTolerance:0}}]);
});
test('local SDK mock and invalid/oversize tokens never reach verifier',async()=>{
 const f=fixture(),v=createGamePixIdentityVerifier('test-fixture',f.jose);
 for(const input of [null,undefined,42,'','gpx-local-mock-token','Bearer '+token,'a.b.','a.b.c.d','a.b.'+'a'.repeat(16384)])assert.equal(await v(input,NOW),undefined);
 assert.equal(await v(token,NaN),undefined);
 assert.equal(f.calls.length,0);
});
test('invalid title configuration rejected before keyset construction',()=>{
 const f=fixture();
 for(const id of ['', 'https://evil.test','a b','../x','a'.repeat(129)])assert.throws(()=>createGamePixIdentityVerifier(id,f.jose),/Invalid configured/);
 assert.deepEqual(f.urls,[]);
});
test('wrong issuer, title, algorithm, injected header key URLs and multi-audience rejected',async()=>{
 const variants:GamePixVerifiedJwt[]=[
  {protectedHeader:{alg:'HS256'},payload:basePayload},
  {protectedHeader:{alg:'none'},payload:basePayload},
  ...['jku','x5u','jwk','x5c'].map(key=>({protectedHeader:{alg:'RS256',[key]:'https://evil.test'},payload:basePayload})),
  {protectedHeader:{alg:'RS256'},payload:{...basePayload,iss:'https://evil.test'}},
  {protectedHeader:{alg:'RS256'},payload:{...basePayload,aud:'gpx:game:other'}},
  {protectedHeader:{alg:'RS256'},payload:{...basePayload,aud:[aud,'gpx:game:other']}},
 ];
 for(const result of variants){const f=fixture(result);assert.equal(await createGamePixIdentityVerifier('test-fixture',f.jose)(token,NOW),undefined);}
});
test('expiry, future validity and malformed claims fail closed',async()=>{
 for(const patch of [{exp:undefined},{exp:seconds},{exp:seconds+901},{exp:String(seconds+1)},{iat:seconds+1},{iat:seconds-901},{iat:seconds+0.5},{nbf:seconds+1},{nbf:-1},{sub:''},{sub:'  user'},{sub:'id\u0000'},{sub:42},{sub:'x'.repeat(257)}]){
  const f=fixture({protectedHeader:{alg:'RS256'},payload:{...basePayload,...patch}});
  assert.equal(await createGamePixIdentityVerifier('test-fixture',f.jose)(token,NOW),undefined,JSON.stringify(patch));
 }
});
test('valid single audience array and optional time claims supported',async()=>{
 const f=fixture({protectedHeader:{alg:'RS256'},payload:{iss,aud:[aud],sub:'opaque-id',exp:seconds+1}});
 assert.deepEqual(await createGamePixIdentityVerifier('test-fixture',f.jose)(token,NOW),{provider:'gamepix',subject:'opaque-id'});
});
test('signature/JWKS/verification failure returns no identity',async()=>{
 const f=fixture();f.jose.jwtVerify=async()=>{throw new Error('invalid signature or keys unavailable')};
 assert.equal(await createGamePixIdentityVerifier('test-fixture',f.jose)(token,NOW),undefined);
});
test('signed fixture and tampered subject: cryptographic smoke fixture, NOT a production JOSE implementation',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const encode=(x:unknown)=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const header=encode({alg:'RS256',kid:'local-fixture'});
 const data=header+'.'+encode(basePayload);
 const signature=sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');
 const localToken=data+'.'+signature;
 // Test-only in-process keyset; production must use standard JOSE with fixed remote JWKS.
 const jose:GamePixJose<typeof publicKey>={
  createRemoteJWKSet(){return publicKey},
  async jwtVerify(raw,keyset){
   const [h,p,s]=raw.split('.');
   if(!verify('RSA-SHA256',Buffer.from(h+'.'+p),keyset,Buffer.from(s,'base64url')))throw new Error('bad fixture signature');
   return {protectedHeader:JSON.parse(Buffer.from(h,'base64url').toString()),payload:JSON.parse(Buffer.from(p,'base64url').toString())};
  },
 };
 const v=createGamePixIdentityVerifier('test-fixture',jose);
 assert.deepEqual(await v(localToken,NOW),{provider:'gamepix',subject:'xsolla-fixture-id'});
 assert.equal(await v(header+'.'+encode({...basePayload,sub:'attacker'})+'.'+signature,NOW),undefined);
});
