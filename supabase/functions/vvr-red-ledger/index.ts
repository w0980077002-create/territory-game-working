import {readVvrSession} from '../_shared/vvr-identity.ts';
import {makeSecretReader} from '../_shared/w066-secrets.ts';
import {rawAddress,verifyUsdtDeposit,verifyUsdtPayout} from '../_shared/tonPayout.ts';

const project = Deno.env.get('SUPABASE_URL');
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const origin = Deno.env.get('VVR_WEB_ORIGIN') ?? 'https://w0980077002-create.github.io';
const readSecrets = makeSecretReader(project ?? '', serviceKey ?? '', {botToken:'', sessionKey:Deno.env.get('VVR_SESSION_SECRET') ?? ''});
const headers = {
  'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,
  'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization,content-type',
};
const reply = (status:number, body:unknown) => new Response(JSON.stringify(body),{status,headers});
const record = (value:unknown):value is Record<string,unknown> =>
  !!value && typeof value==='object' && !Array.isArray(value);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const units = /^(?:0|[1-9][0-9]{0,15})$/;
const commandFields:Record<string,readonly string[]> = {
  state:[],admin_state:[],award:[],request:['units'],approve:['request'],reject:['request'],
  dispatch:['request'],settle:['request'],
};

function validCommand(value:unknown) {
  if (!record(value) || typeof value.kind!=='string' || !Object.hasOwn(commandFields,value.kind)) return false;
  const fields=commandFields[value.kind];
  const reading=['state','admin_state','award','dispatch','settle'].includes(value.kind);
  if (Object.keys(value).length!==fields.length+(reading?1:2) || (!reading &&
    (typeof value.operation!=='string'||!uuid.test(value.operation)))) return false;
  return fields.every(field=>{
    const item=value[field];
    if (typeof item!=='string'||item.length===0||item.length>96) return false;
    return field==='units'?units.test(item):field==='request'&&uuid.test(item);
  });
}

const hulls=['scout','merchant','warship','dragon','odin'];
const txText=/^[A-Za-z0-9+/=_-]{43,64}$/;
/** Red 1.0 commands (docs/economy/red-diamonds-1.0.md); the database decides who may run each one. */
function economyCommand(value:Record<string,unknown>){
  const keys=Object.keys(value).length;
  switch (value.kind) {
    case 'report': return keys===2&&Array.isArray(value.fleet)&&value.fleet.length<=3&&value.fleet.every(ship=>
      record(ship)&&Object.keys(ship).length===2&&hulls.includes(String(ship.hull))&&Number.isInteger(ship.level)&&Number(ship.level)>=1&&Number(ship.level)<=5);
    case 'spend': return keys===3&&typeof value.operation==='string'&&uuid.test(value.operation)&&typeof value.sku==='string'&&/^[a-z0-9-]{1,32}$/.test(value.sku);
    case 'close_day': return keys===2&&typeof value.day==='string'&&/^\d{4}-\d\d-\d\d$/.test(value.day);
    case 'budget': return keys===2&&typeof value.units==='string'&&units.test(value.units)&&BigInt(value.units)<=100000000n;
    case 'deposit': return keys===2&&typeof value.tx==='string'&&txText.test(value.tx);
    case 'admin': return keys===1;
    case 'payout': return keys===3&&typeof value.request==='string'&&uuid.test(value.request)&&typeof value.tx==='string'&&txText.test(value.tx);
    default: return false;
  }
}
const economyKinds=new Set(['admin','report','spend','close_day','budget','deposit','payout']);

async function call(name:string, body:object):Promise<{ok:boolean;data:unknown}> {
  const response=await fetch(project+'/rest/v1/rpc/'+name,{method:'POST',headers:{
    authorization:'Bearer '+serviceKey,apikey:serviceKey!,'content-type':'application/json',
  },body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  return {ok:response.ok,data:await response.json()};
}

async function economy(actor:string,value:Record<string,unknown>):Promise<Response> {
  switch (value.kind) {
    case 'admin': return rpc('vvr_red_admin',{p_actor:actor});
    case 'report': return rpc('vvr_red_report',{p_player:actor,p_fleet:value.fleet});
    case 'spend': return rpc('vvr_red_spend',{p_player:actor,p_operation:value.operation,p_sku:value.sku});
    case 'close_day': return rpc('vvr_red_close_day',{p_actor:actor,p_day:value.day});
    case 'budget': return rpc('vvr_red_budget',{p_actor:actor,p_units:value.units});
  }
  // TXID checks. Admin rights are checked by the database before any network read; settling needs the owner.
  if (value.kind==='deposit') {
    const settings=await call('vvr_treasury',{p_actor:actor});
    const treasury=settings.ok&&record(settings.data)?rawAddress(String(settings.data.ton??'')):undefined;
    if (!settings.ok) return reply(403,{error:'ledger_request_rejected'});
    if (!treasury) return reply(503,{error:'treasury_unavailable'});
    const check=await verifyUsdtDeposit(treasury,String(value.tx)).catch(()=>null);
    if (!check) return reply(503,{error:'toncenter_unavailable'});
    if (check.status!=='ok') return reply(200,check);
    return rpc('vvr_red_deposit',{p_actor:actor,p_txid:check.txid,p_units:check.units});
  }
  const snapshot=await call('vvr_red_payout_snapshot',{p_actor:actor,p_request:value.request});
  if (!snapshot.ok) return reply(403,{error:'ledger_request_rejected'});
  const s=record(snapshot.data)?snapshot.data:{};
  const treasury=rawAddress(String(s.treasury??''));
  if (s.status!=='ok'||!treasury) return reply(200,s);
  const check=await verifyUsdtPayout({request:String(value.request),treasury,destination:String(s.destination),
    units:BigInt(String(s.units)),approvedAt:String(s.approvedAt)},String(value.tx)).catch(()=>null);
  if (!check) return reply(503,{error:'toncenter_unavailable'});
  if (check.status!=='ok') return reply(200,check);
  const settled=await call('vvr_red_settle',{p_actor:actor,p_request:value.request,p_txid:check.txid,p_units:check.units,
    p_fee:check.feeNanotons});
  return settled.ok?reply(200,{...check,settled:settled.data}):reply(503,{error:'settle_failed',check});
}

async function readBody(request:Request):Promise<Uint8Array> {
  const reader=request.body?.getReader();
  if (!reader) throw Error('body_required');
  const buffer=new Uint8Array(8192);
  let length=0;
  try {
    for (;;) {
      const part=await reader.read();
      if (part.done) return buffer.slice(0,length);
      if (length+part.value.length>buffer.byteLength) {
        await reader.cancel();
        throw Error('body_limit');
      }
      buffer.set(part.value,length);
      length+=part.value.length;
    }
  } finally {reader.releaseLock();}
}

async function rpc(name:string, body:object) {
  const response=await fetch(project+'/rest/v1/rpc/'+name,{method:'POST',headers:{
    authorization:'Bearer '+serviceKey,apikey:serviceKey!,'content-type':'application/json',
  },body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  const value:unknown=await response.json();
  if (response.ok) return reply(200,value);
  const code=record(value)?value.code:undefined;
  return reply(code==='42501'?403:code==='23505'?409:typeof code==='string'&&code.startsWith('22')?400:503,
    {error:'ledger_request_rejected'});
}

Deno.serve(async request=>{
  if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
  if (request.method!=='POST') return reply(405,{error:'method_not_allowed'});
  if (!project||!serviceKey) return reply(503,{error:'unavailable'});
  if (!new URL(request.url).pathname.endsWith('/vvr-red-ledger')) return reply(404,{error:'not_found'});
  let value:unknown;
  try {value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBody(request)));}
  catch {return reply(400,{error:'invalid_body'});}
  try {
    const token=request.headers.get('authorization')?.match(/^Bearer ([^ ]+)$/)?.[1];
    if (!token) return reply(401,{error:'session_required'});
    const {sessionKey}=await readSecrets();
    const actor=sessionKey?await readVvrSession(token,sessionKey,Date.now()):undefined;
    if (!actor) return reply(401,{error:'session_required'});
    if (record(value)&&economyKinds.has(String(value.kind))) {
      return economyCommand(value)?await economy(actor,value):reply(400,{error:'invalid_command'});
    }
    if (!validCommand(value)) return reply(400,{error:'invalid_command'});
    return await rpc('vvr_red_action',{p_actor:actor,p_command:value});
  } catch {return reply(503,{error:'unavailable'});}
});
