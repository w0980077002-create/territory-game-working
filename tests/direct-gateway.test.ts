import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDirectGateway,restBaseOf,CommunityError} from '../src/community/direct';

const base='https://p.supabase.co/rest/v1';
function gateway(answers:(number|object)[],token=async()=>'tok'){
 const calls:{url:string;body:{p_token:string;p_action:string;p_body:object};apikey:string}[]=[];
 const fetch=(async(url:string,init:RequestInit)=>{
  calls.push({url,body:JSON.parse(String(init.body)),apikey:(init.headers as Record<string,string>).apikey});
  const next=answers.shift()??500;
  if(typeof next==='number')return new Response(JSON.stringify({message:next===409?'world_boss_cooldown':'x'}),{status:next});
  return new Response(JSON.stringify(next),{status:200});
 }) as unknown as typeof globalThis.fetch;
 return {calls,g:createDirectGateway({restBase:base,key:'sb_publishable_x',token,fetch})};
}

test('the REST base is derived only from the community Edge Function address',()=>{
 assert.equal(restBaseOf('https://p.supabase.co/functions/v1/vvr-community'),base);
 assert.equal(restBaseOf('http://127.0.0.1:18792/functions/v1/vvr-community/'),'http://127.0.0.1:18792/rest/v1');
 assert.equal(restBaseOf('https://example.com/api'),'');
 assert.equal(restBaseOf(undefined),'');
});

test('a gateway action goes to the database with the session token and no Edge call',async()=>{
 const {calls,g}=gateway([{stored:3}]);
 let edge=0;
 assert.deepEqual(await g.directOrEdge('track',{events:[1]},async()=>{edge++;return {stored:0}}),{stored:3});
 assert.equal(edge,0);
 assert.equal(calls[0].url,base+'/rpc/vvr_direct');
 assert.equal(calls[0].apikey,'sb_publishable_x');
 assert.deepEqual(calls[0].body,{p_token:'tok',p_action:'track',p_body:{events:[1]}});
});

test('a missing gateway (404) switches the launch to the Edge Function',async()=>{
 const {calls,g}=gateway([404]);
 let edge=0;
 await g.directOrEdge('rewarded_claims',{},async()=>{edge++;return 1});
 await g.directOrEdge('rewarded_claims',{},async()=>{edge++;return 1});
 assert.equal(edge,2);assert.equal(calls.length,1);assert.equal(g.enabled(),false);
});

test('a server error falls back once; real refusals are passed on unchanged',async()=>{
 const {g}=gateway([503,{ok:1},400,403,409]);
 assert.equal(await g.directOrEdge('boss_state',{},async()=>'edge'),'edge');
 assert.equal(g.enabled(),true,'a single 5xx keeps the gateway');
 assert.deepEqual(await g.directOrEdge('boss_state',{},async()=>'edge'),{ok:1});
 for(const status of [400,403,409]){
  await assert.rejects(g.directOrEdge('boss_attack',{requestId:'x'},async()=>'edge'),
   (e:unknown)=>e instanceof CommunityError&&e.status===status);
 }
});

test('the 409 game error keeps its code for the player',async()=>{
 const {g}=gateway([409]);
 await assert.rejects(g.directOrEdge('boss_attack',{},async()=>'edge'),(e:unknown)=>e instanceof CommunityError&&e.detail==='world_boss_cooldown');
});

test('two refusals of the session in a row move the launch back to the Edge Function',async()=>{
 const {calls,g}=gateway([401,{ok:1},401,401]);
 assert.equal(await g.directOrEdge('track',{},async()=>'edge'),'edge');
 assert.deepEqual(await g.directOrEdge('track',{},async()=>'edge'),{ok:1},'one expired token is not enough');
 await g.directOrEdge('track',{},async()=>'edge');
 assert.equal(g.enabled(),true);
 await g.directOrEdge('track',{},async()=>'edge');
 assert.equal(g.enabled(),false);
 await g.directOrEdge('track',{},async()=>'edge');
 assert.equal(calls.length,4);
});

test('without a session or a key the Edge Function decides',async()=>{
 const {calls,g}=gateway([{ok:1}],async()=>{throw new CommunityError(401)});
 assert.equal(await g.directOrEdge('track',{},async()=>'edge'),'edge');
 assert.equal(calls.length,0);
 const off=createDirectGateway({restBase:base,key:'',token:async()=>'t'});
 assert.equal(off.enabled(),false);
 assert.equal(await off.directOrEdge('track',{},async()=>'edge'),'edge');
});
