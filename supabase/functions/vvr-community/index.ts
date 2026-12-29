import {normalizeSaga} from '../../../src/saga/save.ts';
import {adPostback, assortmentAction, assortmentWebhook} from '../_shared/assortment.ts';
import {issueVvrSession,readVvrSession,verifyTelegramIdentity} from '../_shared/vvr-identity.ts';
import {makeSecretReader} from '../_shared/w066-secrets.ts';
import {handleStarsAction} from '../_shared/stars.ts';
import {handleTonAction} from '../_shared/ton.ts';

const project=Deno.env.get('SUPABASE_URL');
const roleKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const readSecrets=makeSecretReader(project??'',roleKey??'',{
 sessionKey:Deno.env.get('VVR_SESSION_SECRET')??'',botToken:Deno.env.get('TELEGRAM_BOT_TOKEN')??'',
});
const origin=Deno.env.get('VVR_WEB_ORIGIN')??'https://w0980077002-create.github.io';
const actions=new Set(['login','auction','trade','chat','post','hide','ranking','guild','guild_roster','guild_boss_claim','referrals','brotherhood_claim','brotherhood_admin','admin_unlock','admin_lock','admin_password','admin_find_player','admin_status','admin_apply','admin_analytics','track','stars_offers','stars_invoice','premium_transfer','admin_finance','admin_bot','admin_stars_refund','ton_wallet','admin_treasury','ton_proof_payload','admin_crypto_sync','premium_wallet','equip','unequip','enhance']);
actions.add('shipyard_invoice');
actions.add('admin_measures');
actions.add('shipyard_paid');
actions.add('game_red');
actions.add('admin_ads');
actions.add('rewarded_outcome');
actions.add('admin_founders');
actions.add('faction_week');
const sanctions=['chat_mute','trade_ban','network_ban'];
const flagNames=['arena_ranked','arena_team','auction_trade','chat','world_boss','premium_shop','stars_shop','faction_week'];
const starsActions=new Set(['stars_offers','stars_invoice','shipyard_invoice','shipyard_paid','premium_transfer','admin_finance','admin_bot','admin_stars_refund','ton_wallet','admin_treasury']);
const networkActions:Partial<Record<string,string>>={
 auction:'auction_trade',trade:'auction_trade',market_workshop:'auction_trade',chat:'chat_view',post:'chat',hide:'chat',
 referrals:'brotherhood',brotherhood_claim:'brotherhood',
};
actions.add('market_workshop');
actions.add('reminders');
actions.add('remind');
for(const action of ['mail_inbox','mail_claim','admin_mail_send','admin_mail_history','admin_players','admin_mark_test'])actions.add(action);
for(const action of ['promo_redeem','admin_promo_list','admin_promo_create','admin_promo_toggle'])actions.add(action);
const promoCode=/^[A-Za-z0-9][A-Za-z0-9 -]{2,30}$/;
const maxInput=16_384;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const isUuid=(id:unknown):id is string=>typeof id==='string'&&uuid.test(id);
function isRecord(value:unknown):value is Record<string,unknown>{
 return !!value&&typeof value==='object'&&!Array.isArray(value);
}

const text=(value:unknown,max:number)=>typeof value==='string'&&value.length>0&&value.length<=max;

const adPlaces=['privileges','dragon','daily','pve','forge','companions','horn','wings','dark'];
const assortmentActions=new Set(['assortment','assortment_invoice','rewarded_ad','rewarded_claims','rewarded_done']);
for(const action of assortmentActions) actions.add(action);

function validAdmin(body:Record<string,unknown>){
 if(Object.keys(body).length!==4||!isUuid(body.operationId)||typeof body.reason!=='string'||
  body.reason.trim().length<3||body.reason.length>280||!isRecord(body.payload))return false;
 const p=body.payload,keys=Object.keys(p).length;
 if(body.kind==='flag')return keys===2&&typeof p.name==='string'&&flagNames.includes(p.name)&&typeof p.enabled==='boolean';
 if(!isUuid(p.player))return false;
 if(body.kind==='credit')return keys===2&&Number.isSafeInteger(p.amount)&&Number(p.amount)>0&&Number(p.amount)<=1_000_000;
 if(body.kind==='cancel_purchase')return keys===2&&isUuid(p.purchase);
 if(typeof p.kind!=='string'||!sanctions.includes(p.kind))return false;
 if(body.kind==='lift')return keys===2;
 return body.kind==='sanction'&&keys===3&&(p.expiresAt===null||typeof p.expiresAt==='string'&&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(p.expiresAt)&&Number.isFinite(Date.parse(p.expiresAt)));
}

const levelList=(value:unknown)=>Array.isArray(value)&&value.length>=1&&value.length<=3&&value.every(v=>Number.isInteger(v)&&Number(v)>=1&&Number(v)<=5);
/** Game red diamonds: the device never sends an amount to credit; the server works from its fleet and clock. */
function validGameRed(body:Record<string,unknown>){
 const keys=Object.keys(body);
 if(body.kind==='state')return keys.every(k=>['kind','legacyLevels','legacyBalance'].includes(k))&&
  (body.legacyLevels===undefined||levelList(body.legacyLevels))&&
  (body.legacyBalance===undefined||Number.isSafeInteger(body.legacyBalance)&&Number(body.legacyBalance)>=0&&Number(body.legacyBalance)<=1_000_000_000);
 if(body.kind==='claim')return keys.length===2&&isUuid(body.operationId);
 return body.kind==='seal'&&keys.length===3&&isUuid(body.operationId)&&Number.isInteger(body.count)&&Number(body.count)>=1&&Number(body.count)<=50;
}

const decimal=(value:unknown,min:number,max:number)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const txid=/^[A-Za-z0-9_:+/=.-]{8,200}$/;
const reasonText=(value:unknown)=>typeof value==='string'&&value.trim().length>=3&&value.length<=280;
/** S$s FOUNDERS owner commands; the database checks the owner, amounts and duplicates again. */
function validFounders(body:Record<string,unknown>){
 const keys=Object.keys(body).sort().join(',');
 switch(body.kind){
  case 'state':return keys==='kind';
  case 'find':return keys==='kind,query'&&text(body.query,64)&&String(body.query).trim().length>0;
  case 'global':return keys==='enabled,kind'&&typeof body.enabled==='boolean';
  case 'access':return keys==='enabled,kind,player'&&isUuid(body.player)&&typeof body.enabled==='boolean';
  // Confirmed USDT transfer only: 1 USDT = 1 red diamond, with its TXID (required; the database counts it once).
  case 'credit':return keys==='kind,operation,paymentRef,player,reason,usdt'&&isUuid(body.operation)&&isUuid(body.player)&&
   decimal(body.usdt,0.01,1_000_000)&&reasonText(body.reason)&&typeof body.paymentRef==='string'&&txid.test(body.paymentRef.trim());
  case 'reverse':return keys==='entry,kind,operation,reason'&&isUuid(body.operation)&&Number.isSafeInteger(body.entry)&&Number(body.entry)>0&&reasonText(body.reason);
  case 'correct':return keys==='kind,operation,player,reason,red'&&isUuid(body.operation)&&isUuid(body.player)&&
   decimal(body.red,-1_000_000,1_000_000)&&body.red!==0&&reasonText(body.reason);
  default:return false;
 }
}

function valid(action:string,body:Record<string,unknown>){
 const keys=Object.keys(body).length;
 switch(action){
  case 'login':return keys===1&&typeof body.initData==='string';
  case 'auction':case 'chat':case 'guild':return keys===0;
  case 'faction_week':return keys===0||(keys===2&&(body.faction==='viking'||body.faction==='rome')&&typeof body.weekStart==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(body.weekStart));
  case 'referrals':return keys===0||(keys===1&&isUuid(body.before));
  case 'brotherhood_claim':return keys===1&&isUuid(body.award);
  case 'premium_wallet':return keys===0||(keys===2&&isUuid(body.operationId)&&typeof body.sku==='string'&&/^[a-z0-9-]{1,48}$/.test(body.sku));
  case 'brotherhood_admin':return keys===0||(keys===1&&typeof body.enabled==='boolean');
  case 'admin_find_player':return keys===1&&typeof body.telegramId==='string'&&/^[1-9][0-9]{0,15}$/.test(body.telegramId);
  case 'admin_status':return keys===0||keys===1&&Number.isSafeInteger(body.before)&&Number(body.before)>0;
  case 'admin_apply':return validAdmin(body);
  case 'admin_unlock':return keys===2&&text(body.login,32)&&text(body.password,72);
  case 'admin_lock':return keys===0;
  case 'admin_analytics':return keys===0||keys===1&&Number.isSafeInteger(body.days)&&Number(body.days)>=1&&Number(body.days)<=90||
   keys===2&&Number.isSafeInteger(body.days)&&Number(body.days)>=1&&Number(body.days)<=90&&['real','test','all'].includes(String(body.scope));
  case 'admin_ads':return keys===0||keys===1&&['real','test','all'].includes(String(body.scope));
  case 'rewarded_outcome':return keys===3&&isUuid(body.attempt)&&['done','not_shown','stalled','late_done','sdk_error'].includes(String(body.outcome))&&
   Number.isSafeInteger(body.seconds)&&Number(body.seconds)>=0&&Number(body.seconds)<=3600;
  case 'admin_measures':return keys===2&&Number.isSafeInteger(body.days)&&Number(body.days)>=1&&Number(body.days)<=90&&['real','test','all'].includes(String(body.scope));
  case 'mail_inbox':case 'admin_mail_history':return keys===0;
  case 'mail_claim':return keys===1&&isUuid(body.mail);
  case 'admin_mail_send':return keys>=5&&keys<=6&&isUuid(body.operationId)&&['one','list','active','all'].includes(String(body.target))&&
   text(body.subject,80)&&text(body.body,1000)&&isRecord(body.payload)&&
   (body.telegram===undefined?keys===5:keys===6&&Array.isArray(body.telegram)&&body.telegram.length<=500&&body.telegram.every(t=>typeof t==='string'&&/^[1-9][0-9]{0,15}$/.test(t)));
  case 'admin_players':return keys<=3&&(body.query===undefined||typeof body.query==='string'&&body.query.length<=64)&&
   (body.filter===undefined||['all','real','test','sanctioned','paying'].includes(String(body.filter)))&&
   (body.offset===undefined||Number.isSafeInteger(body.offset)&&Number(body.offset)>=0&&Number(body.offset)<=100000)&&
   Object.keys(body).every(k=>['query','filter','offset'].includes(k));
  case 'admin_mark_test':return keys===2&&isUuid(body.player)&&typeof body.test==='boolean';
  case 'promo_redeem':return keys===1&&typeof body.code==='string'&&promoCode.test(body.code);
  case 'admin_promo_list':return keys===0;
  case 'admin_promo_toggle':return keys===2&&isUuid(body.id)&&typeof body.active==='boolean';
  case 'admin_promo_create':return keys===8&&isUuid(body.operationId)&&typeof body.code==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{2,22}[A-Za-z0-9]$/.test(body.code)&&
   text(body.subject,80)&&text(body.body,1000)&&isRecord(body.payload)&&
   Number.isSafeInteger(body.maxUses)&&Number(body.maxUses)>=1&&Number(body.maxUses)<=1_000_000&&
   Number.isSafeInteger(body.days)&&Number(body.days)>=1&&Number(body.days)<=365&&
   Number.isSafeInteger(body.mailDays)&&Number(body.mailDays)>=1&&Number(body.mailDays)<=90;
  case 'assortment':case 'rewarded_claims':return keys===0;
  case 'rewarded_done':return keys===1&&isUuid(body.attempt);
  case 'rewarded_ad':return keys===0||keys===1&&typeof body.place==='string'&&adPlaces.includes(body.place);
  case 'assortment_invoice':return keys===1&&typeof body.sku==='string'&&/^(edition-[a-z]{3,8}|bundle-[a-z0-9-]{3,24})$/.test(body.sku);
  case 'game_red':return validGameRed(body);
  case 'reminders':return keys===1&&typeof body.enabled==='boolean';
  case 'remind':return keys===2&&(body.kind==='ships'||body.kind==='horn')&&typeof body.at==='string'&&
   /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(body.at)&&Number.isFinite(Date.parse(body.at));
  case 'stars_offers':return keys===0;
  case 'stars_invoice':return keys===1&&typeof body.sku==='string'&&/^[a-z0-9-]{1,32}$/.test(body.sku);
  case 'shipyard_invoice':return keys===1&&typeof body.hull==='string'&&['scout','merchant','warship','dragon','odin'].includes(body.hull);
  case 'shipyard_paid':
   if(body.kind==='state')return keys===1;
   if(body.kind==='cosmetic'||body.kind==='planner')return keys===2&&isUuid(body.order);
   if(!isUuid(body.order)||!Number.isSafeInteger(body.version)||Number(body.version)<1||Number(body.version)>2147483647)return false;
   if(body.kind==='launch')return keys===4&&[1,4,8,12,24].includes(Number(body.hours))&&typeof body.hours==='number';
   if(body.kind==='outfit')return keys===4&&typeof body.rig==='string'&&['sails','nets','pennant'].includes(body.rig);
   return keys===3&&typeof body.kind==='string'&&['claim','repair','upgrade','salvage'].includes(body.kind);
  case 'premium_transfer':return keys===2&&isUuid(body.operationId)&&Number.isSafeInteger(body.amount)&&Number(body.amount)>=1&&Number(body.amount)<=1_000_000;
  case 'admin_finance':return keys===0||keys===1&&Number.isSafeInteger(body.days)&&Number(body.days)>=1&&Number(body.days)<=3650;
  case 'admin_bot':return keys===0||keys===1&&body.connect===true;
  case 'admin_stars_refund':return keys===1&&isUuid(body.order);
  case 'admin_founders':return validFounders(body);
  case 'ton_wallet':return keys===1&&(body.action==='get'||body.action==='unlink')||keys===3&&body.action==='link'&&typeof body.address==='string'&&/^-?[0-9]:[0-9a-f]{64}$/.test(body.address)&&isRecord(body.proof);
  case 'ton_proof_payload':case 'admin_crypto_sync':return keys===0;
  case 'admin_treasury':return keys===0;
  case 'track':return keys===1&&Array.isArray(body.events)&&body.events.length>=1&&body.events.length<=25;
  case 'admin_password':return keys===3&&text(body.oldPassword,72)&&text(body.login,32)&&text(body.password,72);
  case 'market_workshop':
   if(keys===0)return true;
   if(!isUuid(body.operationId))return false;
   if(body.kind==='choose')return keys===3&&typeof body.profession==='string'&&['smith','leatherworker','tailor','jeweler'].includes(body.profession);
   if(body.kind==='gather')return keys===2;
   return body.kind==='craft'&&keys===4&&isUuid(body.own)&&isUuid(body.partner);
  case 'trade':
   if(!isUuid(body.operationId))return false;
   if(body.kind==='request')return keys===4&&typeof body.catalogId==='string'&&/^[-a-z0-9:]{1,48}$/.test(body.catalogId)
    &&Number.isSafeInteger(body.price)&&Number(body.price)>=10&&Number(body.price)<=1_000_000_000;
   if(body.kind==='withdraw')return keys===3&&isUuid(body.requestId);
   if(body.kind==='fulfill')return keys===4&&isUuid(body.requestId)&&isUuid(body.itemId);
   return body.kind==='list'?keys===4&&isUuid(body.itemId)&&typeof body.price==='number'&&
    Number.isSafeInteger(body.price)&&body.price>=1&&body.price<=1_000_000_000:
    keys===3&&(body.kind==='buy'||body.kind==='cancel')&&isUuid(body.listingId);
  case 'enhance':return keys===3&&isUuid(body.item)&&isUuid(body.operationId)&&
   Number.isSafeInteger(body.expectedRank)&&Number(body.expectedRank)>=0&&Number(body.expectedRank)<62;
  case 'equip':case 'unequip':return keys===1&&isUuid(body.item);
  case 'guild_boss_claim':return keys===1&&isUuid(body.eventId);
  case 'guild_roster':
   switch(body.kind){
    case 'create':return keys===2&&typeof body.name==='string'&&body.name.trim().length>=3&&body.name.length<=64;
    case 'apply':case 'withdraw':return keys===2&&isUuid(body.guild);
    case 'accept':case 'reject':return keys===3&&isUuid(body.guild)&&isUuid(body.applicant);
    case 'leave':return keys===1;
    default:return false;
   }
  case 'post':return keys===2&&isUuid(body.operationId)&&typeof body.text==='string'&&body.text.length<=960;
  case 'hide':return keys===1&&typeof body.message==='number'&&Number.isSafeInteger(body.message)&&body.message>0;
  case 'ranking':return (keys===1&&body.season===undefined||keys===2&&isUuid(body.season))&&
   (body.metric==='world_boss_damage'||body.metric==='arena_wins');
  default:return false;
 }
}

async function input(request:Request,limit=maxInput){
 const stream=request.body?.getReader();
 if(!stream)throw new Error('missing_body');
 const decoder=new TextDecoder(),parts:string[]=[];
 let size=0;
 try{
  for(;;){
   const {done,value}=await stream.read();
   if(done)break;
   size+=value.length;
   if(size>limit){await stream.cancel();throw new Error('body_too_large');}
   parts.push(decoder.decode(value,{stream:true}));
  }
  return JSON.parse(parts.join('')+decoder.decode()) as unknown;
 }finally{stream.releaseLock();}
}

// Monetag zone and SDK are public; the postback secret comes from the Edge environment or, failing that, from Vault.
const adZone=Deno.env.get('VVR_REWARDED_AD_ZONE')||'12389375';
const adSdk=Deno.env.get('VVR_REWARDED_AD_SDK')||'https://libtl.com/sdk.js';
let adCache:{secret?:string;at:number}|undefined;
async function adSecret(){
 const env=Deno.env.get('VVR_REWARDED_AD_SECRET');
 if(env)return env;
 if(adCache&&Date.now()-adCache.at<60_000)return adCache.secret;
 try{
  const r=await rpc('vvr_ad_secret',{});
  adCache={secret:r.ok&&typeof r.data==='string'&&r.data.length>=32?r.data:undefined,at:Date.now()};
 }catch{adCache={at:Date.now()}}
 return adCache.secret;
}

async function rpc(name:string,body:unknown){
 const response=await fetch(project+'/rest/v1/rpc/'+name,{
  method:'POST',headers:{'Content-Type':'application/json',apikey:roleKey!,Authorization:'Bearer '+roleKey},
  body:JSON.stringify(body),
 });
 return {ok:response.ok,data:await response.json() as unknown};
}

function rpcError(data:unknown){
 const code=isRecord(data)?data.code:undefined;
 if(code==='42501')return 403;
 if(code==='P0429')return 429;
 if(code==='23505'||code==='23514')return 409;
 if(typeof code==='string'&&code.startsWith('22'))return 400;
 return 503;
}

async function backup(request:Request,sessionKey:string,reply:(status:number,body:unknown)=>Response){
 const bearer=request.headers.get('authorization');
 const player=bearer?.startsWith('Bearer ')?await readVvrSession(bearer.slice(7),sessionKey,Date.now()):undefined;
 if(!player)return reply(401,{error:'session_required'});
 let data:unknown;
 try{data=await input(request,4_300_000);}catch{return reply(400,{error:'invalid_snapshot'});}
 if(!isRecord(data))return reply(400,{error:'invalid_snapshot'});
 let result:{ok:boolean;data:unknown};
 if(Object.keys(data).length===1&&typeof data.previous==='boolean'){
  result=await rpc('vvr_snapshot_read',{p_player:player,p_previous:data.previous});
 }else if((Object.keys(data).length===3||Object.keys(data).length===4&&data.gearVersion===1)&&isUuid(data.requestId)&&typeof data.raw==='string'&&
  typeof data.expected==='number'&&Number.isInteger(data.expected)&&data.expected>=0&&data.expected<2_147_483_647){
  if(data.gearVersion===1){
   try{
    const save=JSON.parse(data.raw);
    const receipt=save?.saga?.box?.hunt;
    if(save?.version!==1||!Array.isArray(receipt?.made)||!receipt.made.length||
       JSON.stringify(receipt)!==JSON.stringify(normalizeSaga(save.saga).box.hunt))
     return reply(400,{error:'invalid_snapshot'});
   }catch{return reply(400,{error:'invalid_snapshot'})}
  }
  result=await rpc(data.gearVersion===1?'vvr_snapshot_store_guarded':'vvr_snapshot_store',{p_player:player,p_expected:data.expected,p_request:data.requestId,p_raw:data.raw});
 }else return reply(400,{error:'invalid_snapshot'});
 return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'snapshot_request_rejected'});
}

async function arenaPublisher(request:Request,kind:'gear'|'profile'|'team'|'duel'|'potions'|'consumables'|'spending'|'policy',reply:(status:number,body:unknown)=>Response){
 const bearer=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!bearer)return reply(401,{error:'arena_publisher_required'});
 let data:unknown;
 try{data=await input(request,kind==='team'||kind==='spending'?16384:2048);}catch{return reply(400,{error:'invalid_arena_result'});}
 if(!isRecord(data))return reply(400,{error:'invalid_arena_result'});
 const validDate=(time:unknown)=>typeof time==='string'&&Number.isFinite(Date.parse(time));
 if(kind==='policy'){
  if(Object.keys(data).length!==2||typeof data.telegram!=='string'||!/^[1-9][0-9]{0,15}$/.test(data.telegram)||
   typeof data.feature!=='string'||!['arena_ranked','arena_team','arena_chat','brotherhood'].includes(data.feature))
   return reply(400,{error:'invalid_arena_policy'});
 }else if(kind==='gear'){
  if(Object.keys(data).length!==(data.receipt===undefined?2:3)||typeof data.telegram!=='string'||
   !/^[1-9][0-9]{0,15}$/.test(data.telegram)||typeof data.name!=='string'||
   (data.receipt!==undefined&&!isUuid(data.receipt)))return reply(400,{error:'invalid_arena_gear'});
 }else if(kind==='team'){
  if((Object.keys(data).length!==7&&!(Object.keys(data).length===8&&data.local===true))||!isUuid(data.match)||!['team','chaos'].includes(String(data.mode))||
   !validDate(data.startedAt)||!validDate(data.finishedAt)||!['hp','time','afk'].includes(String(data.reason))||
   ![0,1,null].includes(data.winner as number|null)||!Array.isArray(data.members))
   return reply(400,{error:'invalid_arena_result'});
 }else if(kind==='spending'){
  if(Object.keys(data).length!==1||!Array.isArray(data.entries)||data.entries.length<1||data.entries.length>100)
   return reply(400,{error:'invalid_arena_spending'});
 }else if((kind==='potions'||kind==='consumables'?
   ![2,kind==='potions'?5:6].includes(Object.keys(data).length)||Object.keys(data).length!==2&&
    (!isUuid(data.operation)||!Number.isSafeInteger(data.stage)||!Number.isSafeInteger(data.price)||
     kind==='consumables'&&typeof data.item!=='string'):
   Object.keys(data).length!==(kind==='profile'?2:4))||typeof data.telegram!=='string'||
  !/^[1-9][0-9]{0,15}$/.test(data.telegram)||typeof data.name!=='string'||
  Array.from(data.name).length<1||Array.from(data.name).length>32||
  (kind==='duel'&&(!isUuid(data.match)||!validDate(data.finishedAt)))){
  return reply(400,{error:'invalid_arena_result'});
 }
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bearer)));
 const tokenHash=Array.from(hash,byte=>byte.toString(16).padStart(2,'0')).join('');
 if(kind==='policy'){
  const result=await rpc('vvr_network_policy',{p_feature:data.feature,p_telegram:data.telegram,p_token_hash:tokenHash});
  return result.ok?reply(200,{allowed:result.data===true}):reply(rpcError(result.data),{error:'arena_policy_rejected'});
 }
 if(kind==='team'){
  if(data.local===true){
   const member=data.members[0];
   if(data.members.length!==1||!isRecord(member)||typeof member.telegram!=='string'||
    !/^[1-9][0-9]{0,15}$/.test(member.telegram))return reply(400,{error:'invalid_arena_result'});
   const policy=await rpc('vvr_network_policy',{p_feature:'brotherhood',p_telegram:member.telegram,p_token_hash:tokenHash});
   if(!policy.ok)return reply(rpcError(policy.data),{error:'arena_policy_rejected'});
   if(policy.data!==true)return reply(200,{accepted:true});
   const result=await rpc('vvr_ingest_arena_oath',{
    p_token_hash:tokenHash,p_match:data.match,p_mode:data.mode,p_started:data.startedAt,p_finished:data.finishedAt,
    p_reason:data.reason,p_members:data.members,
   });
   return result.ok&&result.data===true?reply(200,{accepted:true}):reply(rpcError(result.data),{error:'arena_oath_rejected'});
  }
  const result=await rpc('vvr_ingest_arena_team',{
   p_token_hash:tokenHash,p_match:data.match,p_mode:data.mode,p_started:data.startedAt,p_finished:data.finishedAt,
   p_reason:data.reason,p_winner:data.winner,p_members:data.members,
  });
  return result.ok&&result.data===true?reply(200,{accepted:true}):reply(rpcError(result.data),{error:'arena_result_rejected'});
 }
 if(kind==='spending'){
  const result=await rpc('vvr_arena_consumable_spending',{p_token_hash:tokenHash,p_entries:data.entries});
  return result.ok&&result.data===true?reply(200,{accepted:true}):reply(rpcError(result.data),{error:'arena_spending_rejected'});
 }
 if(kind==='potions'||kind==='consumables'){
  const result=await rpc(kind==='potions'?'vvr_arena_potions':'vvr_arena_consumables',{
   p_token_hash:tokenHash,p_telegram:data.telegram,p_name:data.name,
   p_operation:data.operation??null,p_stage:data.stage??null,p_price:data.price??null,
   ...(kind==='consumables'?{p_item:data.item??null}:{}),
  });
  return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'arena_potions_rejected'});
 }
 if(kind==='gear'){
  const result=await rpc('vvr_arena_gear',{p_token_hash:tokenHash,p_telegram:data.telegram,p_receipt:data.receipt??null});
  return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'arena_gear_rejected'});
 }
 if(kind==='profile'){
  const result=await rpc('vvr_arena_hero',{p_token_hash:tokenHash,p_telegram:data.telegram,p_name:data.name});
  return result.ok?reply(200,{attack:result.data}):reply(rpcError(result.data),{error:'arena_profile_rejected'});
 }
 const result=await rpc('vvr_ingest_arena_result',{
  p_token_hash:tokenHash,p_match:data.match,
  p_telegram:data.telegram,p_name:data.name,p_finished:data.finishedAt,
 });
 return result.ok?reply(200,{accepted:true}):reply(rpcError(result.data),{error:'arena_result_rejected'});
}

Deno.serve(async request=>{
 const requestedOrigin=request.headers.get('origin'),allowed=requestedOrigin===null||requestedOrigin===origin;
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type,authorization',
  'Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Content-Type':'application/json',Vary:'Origin'};
 const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
 if(!allowed)return reply(403,{error:'origin_forbidden'});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 const path=new URL(request.url).pathname;
 if(path.endsWith('/rewarded-ad-postback')){
  // Monetag calls this server to server (GET); a non-200 answer makes it retry, so only database failures return 500.
  const ad=await adPostback(new URL(request.url),await adSecret(),adZone);
  if(ad.status==='forbidden')return reply(403,{error:'forbidden'});
  if(ad.status==='ignored'||!project||!roleKey)return reply(200,{accepted:false});
  try{
   const result=await rpc('vvr_rewarded_ad_finish',{p_attempt:ad.attempt,p_receipt:ad.receipt,p_valued:ad.valued,p_price:ad.price});
   return result.ok?reply(200,{accepted:result.data===true}):reply(500,{error:'unavailable'});
  }catch{return reply(500,{error:'unavailable'});}
 }
 if(request.method!=='POST')return reply(405,{error:'method_not_allowed'});
 const publisherRoutes={
  'arena-result':'duel','arena-profile':'profile','arena-gear':'gear','arena-team-result':'team','arena-potions':'potions',
  'arena-consumables':'consumables','arena-consumable-spending':'spending','arena-policy':'policy',
 } as const;
 const route=path.slice(path.lastIndexOf('/')+1);
 if(Object.hasOwn(publisherRoutes,route)){
  if(!project||!roleKey)return reply(503,{error:'unavailable'});
  try{return await arenaPublisher(request,publisherRoutes[route as keyof typeof publisherRoutes],reply);}catch{return reply(503,{error:'unavailable'});}
 }
 const {botToken,sessionKey}=await readSecrets();
 if(!project||!roleKey||!botToken||sessionKey.length<32||sessionKey===botToken)return reply(503,{error:'unavailable'});
 if(path.endsWith('/arena-loadout')){
  const bearer=request.headers.get('authorization');
  const player=bearer?.startsWith('Bearer ')?await readVvrSession(bearer.slice(7),sessionKey,Date.now()):undefined;
  if(!player)return reply(401,{error:'session_required'});
  let data:unknown;
  try{data=await input(request,524288)}catch{return reply(400,{error:'invalid_loadout'})}
  if(!isRecord(data)||!isRecord(data.snapshot)||Object.keys(data).length!==1)return reply(400,{error:'invalid_loadout'});
  try{
   const result=await rpc('vvr_stage_arena_gear',{p_player:player,p_snapshot:data.snapshot});
   return result.ok&&isUuid(result.data)?reply(200,result.data):reply(409,{error:'loadout_rejected'});
  }catch{return reply(503,{error:'unavailable'})}
 }
 if(new URL(request.url).pathname.endsWith('/backup')){
  try{return await backup(request,sessionKey,reply);}catch{return reply(503,{error:'unavailable'});}
 }
 if(route==='stars-webhook'){
  try{return await assortmentWebhook(request,sessionKey,botToken,rpc);}catch{return new Response('{}',{status:500});}
 }
 let value:unknown;
 try{value=await input(request);}catch{return reply(400,{error:'invalid_request'});}
 if(!isRecord(value)||Object.keys(value).length!==2||typeof value.action!=='string'||!actions.has(value.action)||
   !isRecord(value.body)||!valid(value.action,value.body))return reply(400,{error:'invalid_request'});
 try{
  const now=Date.now();
  if(value.action==='login'){
   const identity=await verifyTelegramIdentity(value.body.initData as string,botToken,now);
   if(!identity)return reply(401,{error:'telegram_required'});
   const inviter=identity.startParam?.startsWith('ref_')?identity.startParam.slice(4):undefined;
   const args={p_telegram:identity.telegramId,p_name:identity.displayName};
   const canRefer=isUuid(inviter)&&await rpc('vvr_network_policy',{
    p_feature:'brotherhood',p_telegram:identity.telegramId,
   }).then(policy=>policy.ok&&policy.data===true,()=>false);
   const {ok,data}=canRefer
    ?await rpc('vvr_resolve_referred_player',{...args,p_inviter:inviter})
    :await rpc('vvr_resolve_player',args);
   if(!ok||!isUuid(data))return reply(503,{error:'unavailable'});
   // S$s FOUNDERS rides on the login reply (no extra request from the game); the same call keeps the Telegram @username
   // and avatar current for the owner's FOUNDERS search. Optional: if it fails, the login answers exactly as before.
   const [token,founders]=await Promise.all([issueVvrSession(data,sessionKey,now),
    rpc('vvr_login_profile',{p_player:data,p_username:identity.username??null,p_photo:identity.photoUrl??null})
     .then(result=>result.ok&&isRecord(result.data)?result.data:undefined,()=>undefined)]);
   return reply(200,founders?{token,founders}:{token});
  }
  const auth=request.headers.get('authorization');
  const player=auth?.startsWith('Bearer ')?await readVvrSession(auth.slice(7),sessionKey,now):undefined;
  if(!player)return reply(401,{error:'session_required'});
  const feature=networkActions[value.action];
  if(feature){
   const policy=await rpc('vvr_network_policy',{p_feature:feature,p_player:player});
   if(!policy.ok)return reply(503,{error:'network_policy_unavailable'});
   if(policy.data!==true)return reply(403,{error:'network_feature_restricted'});
  }
  if(value.action==='admin_unlock'||value.action==='admin_lock'||value.action==='admin_password'){
   const result=value.action==='admin_unlock'
    ?await rpc('vvr_admin_unlock',{p_actor:player,p_login:value.body.login,p_password:value.body.password})
    :value.action==='admin_lock'?await rpc('vvr_admin_lock',{p_actor:player})
    :await rpc('vvr_admin_password',{p_actor:player,p_old:value.body.oldPassword,p_login:value.body.login,p_password:value.body.password});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'admin_request_rejected'});
  }
  // Wallet ownership proofs live apart from Stars: ton_wallet is answered here, not by stars.ts.
  if(['ton_wallet','ton_proof_payload','admin_crypto_sync'].includes(value.action))return await handleTonAction(value.action,value.body,player,sessionKey,rpc,reply,rpcError);
  if(assortmentActions.has(value.action)){
   return await assortmentAction(value.action,value.body,player,botToken,rpc,reply,{sdk:adSdk,zone:adZone,secret:await adSecret()});
  }
  if(starsActions.has(value.action))return await handleStarsAction(value.action,value.body,player,botToken,sessionKey,project,rpc,reply,rpcError);
  if(value.action==='reminders'||value.action==='remind'){
   const result=value.action==='reminders'?await rpc('vvr_reminder_opt',{p_player:player,p_enabled:value.body.enabled})
    :await rpc('vvr_reminder_schedule',{p_player:player,p_kind:value.body.kind,p_at:value.body.at});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'reminder_rejected'});
  }
  if(value.action==='faction_week'){
   const result=await rpc('vvr_faction_week',{p_player:player,p_choice:value.body.faction??null,p_week:value.body.weekStart??null});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'faction_week_rejected'});
  }
  if(value.action==='admin_founders'){
   const result=await rpc('vvr_founders_admin',{p_actor:player,p_command:value.body});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'admin_request_rejected'});
  }
  if(value.action==='game_red'){
   const {kind,operationId,...rest}=value.body;
   const result=await rpc('vvr_game_red',{p_player:player,p_action:kind,p_operation:operationId??null,p_body:rest});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'game_red_rejected'});
  }
  if(value.action==='track'){
   const result=await rpc('vvr_track',{p_player:player,p_events:value.body.events});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'track_rejected'});
  }
  if(['mail_inbox','mail_claim','admin_mail_send','admin_mail_history','admin_players','admin_mark_test'].includes(value.action)){
   const b=value.body,call=value.action==='mail_inbox'?rpc('vvr_mail_inbox',{p_player:player})
    :value.action==='mail_claim'?rpc('vvr_mail_claim',{p_player:player,p_mail:b.mail})
    :value.action==='admin_mail_history'?rpc('vvr_admin_mail_history',{p_actor:player})
    :value.action==='admin_players'?rpc('vvr_admin_players',{p_actor:player,p_query:b.query??null,p_filter:b.filter??'all',p_offset:b.offset??0})
    :value.action==='admin_mark_test'?rpc('vvr_admin_mark_test',{p_actor:player,p_player:b.player,p_test:b.test})
    :rpc('vvr_admin_mail_send',{p_actor:player,p_operation:b.operationId,p_target:b.target,p_telegram:b.telegram??null,
     p_subject:b.subject,p_body:b.body,p_payload:b.payload});
   const result=await call;
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:value.action.startsWith('admin')?'admin_request_rejected':'mail_rejected'});
  }
  if(['promo_redeem','admin_promo_list','admin_promo_create','admin_promo_toggle'].includes(value.action)){
   const b=value.body,call=value.action==='promo_redeem'?rpc('vvr_promo_redeem',{p_player:player,p_code:b.code})
    :value.action==='admin_promo_list'?rpc('vvr_admin_promo_list',{p_actor:player})
    :value.action==='admin_promo_toggle'?rpc('vvr_admin_promo_toggle',{p_actor:player,p_code:b.id,p_active:b.active})
    :rpc('vvr_admin_promo_create',{p_actor:player,p_operation:b.operationId,p_code:b.code,p_subject:b.subject,p_body:b.body,
     p_payload:b.payload,p_max_uses:b.maxUses,p_days:b.days,p_mail_days:b.mailDays});
   const result=await call;
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:value.action==='promo_redeem'?'promo_rejected':'admin_request_rejected'});
  }
  if(value.action==='admin_ads'){
   const result=await rpc('vvr_ad_report',{p_actor:player,p_scope:value.body.scope??'real'});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'admin_request_rejected'});
  }
  if(value.action==='rewarded_outcome'){
   const result=await rpc('vvr_rewarded_ad_outcome',{p_player:player,p_attempt:value.body.attempt,p_outcome:value.body.outcome,p_seconds:value.body.seconds});
   return result.ok?reply(200,{status:result.data}):reply(rpcError(result.data),{error:'outcome_rejected'});
  }
  if(value.action==='admin_measures'){
   const result=await rpc('vvr_measures_report',{p_actor:player,p_days:value.body.days,p_scope:value.body.scope});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'admin_request_rejected'});
  }
  if(value.action==='admin_analytics'){
   const result=await rpc('vvr_analytics_report_scoped',{p_actor:player,p_days:value.body.days??14,p_scope:value.body.scope??'real'});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'admin_request_rejected'});
  }
  if(value.action==='admin_find_player'){
   const result=await rpc('vvr_admin_find_player',{p_actor:player,p_telegram:value.body.telegramId});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'admin_search_rejected'});
  }
  if(value.action==='admin_status'||value.action==='admin_apply'){
   const result=value.action==='admin_status'
    ?await rpc('vvr_admin_status',{p_actor:player,p_before:value.body.before??null})
    :await rpc('vvr_admin_apply',{p_actor:player,p_operation:value.body.operationId,
      p_kind:value.body.kind,p_reason:value.body.reason,p_payload:value.body.payload});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'admin_request_rejected'});
  }
  if(value.action==='premium_wallet'){
   const result=await rpc('vvr_premium_wallet',{p_player:player,p_operation:value.body.operationId??null,p_sku:value.body.sku??null});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'premium_wallet_request_rejected'});
  }
  if(value.action==='referrals'){
   const result=await rpc('vvr_referrals',{p_player:player,p_before:value.body.before??null});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'referrals_unavailable'});
  }
  if(value.action==='brotherhood_claim'||value.action==='brotherhood_admin'){
   const result=value.action==='brotherhood_claim'
    ?await rpc('vvr_brotherhood_claim',{p_player:player,p_award:value.body.award})
    :await rpc('vvr_brotherhood_admin',{p_player:player,p_enabled:value.body.enabled??null});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'brotherhood_unavailable'});
  }
  if(value.action==='enhance'){
   const result=await rpc('vvr_enhance_item',{p_player:player,p_item:value.body.item,
    p_expected:value.body.expectedRank,p_operation:value.body.operationId});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'enhancement_rejected'});
  }
  if(value.action==='equip'||value.action==='unequip'){
   const result=await rpc('vvr_equipment',{p_player:player,p_action:value.action,p_item:value.body.item});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'equipment_request_rejected'});
  }
  if(value.action==='market_workshop'){
   const {operationId,...command}=value.body;
   const result=await rpc('vvr_market_workshop',{p_player:player,p_operation:operationId??null,p_body:command});
   return result.ok?reply(200,result.data):reply(rpcError(result.data),{error:'workshop_rejected'});
  }
  if(value.action==='auction'){
   const [market,equipment]=await Promise.all([
    rpc('vvr_community',{p_player:player,p_action:'auction',p_body:{}}),
    rpc('vvr_equipment',{p_player:player,p_action:'equipment',p_item:null}),
   ]);
   if(!market.ok)return reply(rpcError(market.data),{error:'community_request_rejected'});
   if(!equipment.ok)return reply(rpcError(equipment.data),{error:'equipment_request_rejected'});
   if(!isRecord(market.data))return reply(503,{error:'unavailable'});
   return reply(200,{...market.data,equipment:equipment.data});
  }
  const endpoint=value.action.startsWith('guild')?'vvr_guild_community':'vvr_community';
  const {ok,data}=await rpc(endpoint,{p_player:player,p_action:value.action,p_body:value.body});
  return ok?reply(200,data):reply(rpcError(data),{error:'community_request_rejected'});
 }catch{return reply(503,{error:'unavailable'});}
});
