import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCrazyGamesIdentityVerifier,type CrazyGamesJose} from '../supabase/functions/_shared/crazygames-identity.ts';
const now=1800000000000,s=now/1000;
const basePayload={userId:'fixture-user',gameId:'20267',iat:s-20,exp:s+3580,username:'fixture',profilePictureUrl:'https://example.test/icon'};
const header={alg:'RS256',kid:'ingame-auth'};
const token='header.payload.signature';
function fixture(p:Record<string,unknown>=basePayload,h:Record<string,unknown>=header,fails=false){
 const calls:unknown[]=[];
 const jose:CrazyGamesJose<string>={createRemoteJWKSet(url){calls.push(url.href);return 'trusted-keys'},
  async jwtVerify(raw,keyset,options){calls.push({raw,keyset,options});if(fails)throw Error('bad signature');return {protectedHeader:h,payload:p}}};
 return {jose,calls,verify:createCrazyGamesIdentityVerifier('20267',jose)};
}
test('trusted fixed JWKS scope and exact signing key; omit profile data',async()=>{
 const f=fixture();assert.deepEqual(await f.verify(token,now),{provider:'crazygames',subject:'fixture-user'});
 assert.deepEqual(f.calls,['https://userportal.crazygames.com/.well-known/jwks.json',
  {raw:token,keyset:'trusted-keys',options:{algorithms:['RS256'],requiredClaims:['userId','gameId','iat','exp'],currentDate:new Date(now),clockTolerance:0}}]);
});
test('wrong title, expiry, future iat/nbf, excessive lifetime and invalid subject fail closed',async()=>{
 for(const changes of [{gameId:'123'},{gameId:20267},{exp:s},{iat:s+1},{nbf:s+1},{exp:s+3601},{userId:''},{userId:'bad\u0000id'},{iat:undefined},{exp:undefined}]){
  assert.equal(await fixture({...basePayload,...changes}).verify(token,now),undefined);
 }
});
test('legacy, wrong algorithm and injected key locations are rejected',async()=>{
 for(const h of [{alg:'none',kid:'ingame-auth'},{alg:'RS256',kid:'ingame-auth-legacy'},{...header,jku:'https://example.test/keys'},{...header,jwk:{}}])
  assert.equal(await fixture(basePayload,h).verify(token,now),undefined);
});
test('bad signature and malformed token never establish identity',async()=>{
 assert.equal(await fixture(basePayload,header,true).verify(token,now),undefined);
 const f=fixture();for(const raw of [null,{},'bad','a.b.c.d','a'.repeat(20000)])assert.equal(await f.verify(raw,now),undefined);
 assert.equal(f.calls.length,1);
});
