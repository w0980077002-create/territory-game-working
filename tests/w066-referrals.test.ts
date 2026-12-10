import {createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {issueVvrSession} from '../supabase/functions/_shared/vvr-identity';

test('W066 Edge attributes only a signed start parameter and reads only the session owner',async()=>{
 const now=Date.now();
 const bot='isolated-telegram-bot-token',secret='isolated-community-session-secret';
 const inviter='11111111-1111-4111-8111-111111111111',player='22222222-2222-4222-8222-222222222222';
 const env:Record<string,string>={TELEGRAM_BOT_TOKEN:bot,VVR_SESSION_SECRET:secret,
  SUPABASE_URL:'https://isolated-w066.example',SUPABASE_SERVICE_ROLE_KEY:'isolated-service-role'};
 let handle!:(request:Request)=>Promise<Response>;
 const rpcCalls:{name:string;args:unknown}[]=[];
 let founders:Response|undefined;
 const network=globalThis.fetch;
 Object.assign(globalThis,{Deno:{env:{get:(name:string)=>env[name]},serve:(handler:typeof handle)=>{handle=handler;}}});
 globalThis.fetch=async (url,init)=>{
  const name=String(url).split('/').at(-1)!;
  rpcCalls.push({name,args:JSON.parse(String(init?.body))});
  const result:Record<string,unknown>={
   vvr_network_policy:true,
   vvr_referrals:{startParam:'ref_'+player,rows:[],next:null},
   vvr_brotherhood_claim:{status:'received',wallet:{gems:25}},
  };
  if(name==='vvr_brotherhood_admin'||name==='vvr_admin_find_player')return Response.json({code:'42501'},{status:403});
  if(name==='vvr_login_profile'&&founders)return founders.clone();
  return Response.json(result[name]??player);
 };
 try{
  // Load the Deno entry point at test runtime, outside the browser type-check.
  await import(new URL('../supabase/functions/vvr-community/index.ts',import.meta.url).href);
  const app='https://isolated-w066.example/functions/v1/vvr-community';
  const post=(action:string,body:object,token?:string)=>handle(new Request(app+'?tgWebAppStartParam=ref_'+inviter,{
   method:'POST',body:JSON.stringify({action,body}),headers:token?{Authorization:'Bearer '+token}:{},
  }));
  const signed=(startParam?:string,user:object={id:801,first_name:'Friend'})=>{
   const fields=new URLSearchParams({auth_date:String(Math.floor(now/1000)),user:JSON.stringify(user)});
   if(startParam)fields.set('start_param',startParam);
   fields.sort();
   const seed=createHmac('sha256','WebAppData').update(bot).digest();
   fields.set('hash',createHmac('sha256',seed).update([...fields].map(([key,value])=>key+'='+value).join('\n')).digest('hex'));
   return fields;
  };

  const modified=signed('ref_'+inviter);
  modified.set('start_param','ref_'+player);
  assert.equal((await post('login',{initData:String(modified)})).status,401);
  assert.equal((await post('login',{initData:String(signed()),inviter})).status,400);
  assert.equal(rpcCalls.length,0);
  const login=await post('login',{initData:String(signed('ref_'+inviter))});
  assert.equal(login.status,200);
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_network_policy',args:{p_feature:'brotherhood',p_telegram:'801'}});
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_resolve_referred_player',
   args:{p_telegram:'801',p_name:'Friend',p_inviter:inviter}});
  // S$s FOUNDERS state rides on the login reply; an unusable answer leaves the reply exactly as before.
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_login_profile',args:{p_player:player,p_username:null,p_photo:null}});
  assert.deepEqual(Object.keys(await login.json() as object),['token']);
  for(const parameter of [undefined,'ref_invalid','mail_acceptance']){
   assert.equal((await post('login',{initData:String(signed(parameter))})).status,200);
   assert.deepEqual(rpcCalls.shift(),{name:'vvr_resolve_player',args:{p_telegram:'801',p_name:'Friend'}});
   assert.deepEqual(rpcCalls.shift(),{name:'vvr_login_profile',args:{p_player:player,p_username:null,p_photo:null}});
  }
  // The Telegram @username and avatar from the signed launch data go along (for the owner's search); malformed ones do not.
  assert.equal((await post('login',{initData:String(signed(undefined,{id:801,first_name:'Friend',username:'friend_801',photo_url:'https://t.me/i/userpic/320/abc.svg'}))})).status,200);
  rpcCalls.shift();
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_login_profile',args:{p_player:player,p_username:'friend_801',p_photo:'https://t.me/i/userpic/320/abc.svg'}});
  assert.equal((await post('login',{initData:String(signed(undefined,{id:801,first_name:'Friend',username:'a b',photo_url:'https://evil.example/x.png'}))})).status,200);
  rpcCalls.shift();
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_login_profile',args:{p_player:player,p_username:null,p_photo:null}});
  founders=Response.json({visible:true,red:'12.5',founder:true,open:false});
  const withFounders=await (await post('login',{initData:String(signed())})).json() as {token:unknown;founders:unknown};
  assert.equal(typeof withFounders.token,'string');
  assert.deepEqual(withFounders.founders,{visible:true,red:'12.5',founder:true,open:false});
  // Before the migration the function is missing (404): the login still answers with the token only.
  founders=Response.json({code:'PGRST202'},{status:404});
  const old=await post('login',{initData:String(signed())});
  assert.equal(old.status,200);
  assert.deepEqual(Object.keys(await old.json() as object),['token']);
  founders=undefined;
  rpcCalls.splice(0);
  const session=await issueVvrSession(player,secret,now);
  assert.equal((await post('referrals',{})).status,401);
  assert.equal((await post('referrals',{player:inviter},session)).status,400);
  assert.equal((await post('referral_reward',{invitee:player},session)).status,400);
  assert.equal(rpcCalls.length,0);
  const state=await post('referrals',{},session);
  assert.equal(state.status,200);
  assert.deepEqual(await state.json(),{startParam:'ref_'+player,rows:[],next:null});
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_network_policy',args:{p_feature:'brotherhood',p_player:player}});
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_referrals',args:{p_player:player,p_before:null}});
  assert.equal((await post('brotherhood_claim',{award:inviter})).status,401);
  assert.equal((await post('brotherhood_claim',{award:inviter,level:100},session)).status,400);
  assert.equal((await post('brotherhood_claim',{award:inviter,recipient:inviter},session)).status,400);
  assert.equal((await post('brotherhood_admin',{enabled:'yes'},session)).status,400);
  assert.equal(rpcCalls.length,0);
  assert.deepEqual(await (await post('brotherhood_claim',{award:inviter},session)).json(),{status:'received',wallet:{gems:25}});
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_network_policy',args:{p_feature:'brotherhood',p_player:player}});
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_brotherhood_claim',args:{p_player:player,p_award:inviter}});
  assert.equal((await post('brotherhood_admin',{enabled:false},session)).status,403);
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_brotherhood_admin',args:{p_player:player,p_enabled:false}});
  assert.equal((await post('admin_find_player',{telegramId:'802'})).status,401);
  assert.equal((await post('admin_find_player',{telegramId:'802',actor:inviter},session)).status,400);
  assert.equal((await post('admin_find_player',{telegramId:'802'},session)).status,403);
  assert.deepEqual(rpcCalls.shift(),{name:'vvr_admin_find_player',args:{p_actor:player,p_telegram:'802'}});
 }finally{
  globalThis.fetch=network;
  Reflect.deleteProperty(globalThis,'Deno');
 }
});
