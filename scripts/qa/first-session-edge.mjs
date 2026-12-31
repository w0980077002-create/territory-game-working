// Invoked only by first-session-signed.sh with its isolated PostgreSQL instance.
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const sql=input=>execFileSync('docker',['exec','-i',process.env.PGBOX,'psql','-U','postgres','-AtXq','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8'});
const key=crypto.randomUUID();
let handler;
const env={VVR_WEB_ORIGIN:'http://127.0.0.1:18791',SUPABASE_URL:'http://localhost',SUPABASE_SERVICE_ROLE_KEY:'fixture',VVR_SESSION_SECRET:key,TELEGRAM_BOT_TOKEN:'test-fixture'};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
import {createHmac} from 'node:crypto';
import {acquisitionSource} from '../../src/core/analyticsBus.ts';
globalThis.fetch=async(url,{body})=>{
 const rpc=url.split('/').pop();
 assert.match(url,/^http:\/\/localhost\/rest\/v1\/rpc\/vvr_\w+$/);
 const args=Object.entries(JSON.parse(body)).map(([k,v])=>{
  assert.match(k,/^p_\w+$/);
  return k+'=> '+(v===null?'null':"'"+(typeof v==='string'?v:JSON.stringify(v)).replaceAll("'","''")+"'");
 });
 return Response.json(JSON.parse(sql('set role service_role;select to_json(public.'+rpc+'('+args.join(',')+'))')));
};
await import('../../supabase/functions/vvr-community/index.ts');
async function call(action,body,token='',status=200){
 const r=await handler(new Request('http://localhost',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({action,body})}));
 const reply=await r.json();
 assert.equal(r.status,status,reply.error);
 return reply;
}
const signed=(id,start='',invalid=false)=>{
 const data=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'Fixture'})});
 if(start)data.set('start_param',start);
 data.sort();
 const key=createHmac('sha256','WebAppData').update(env.TELEGRAM_BOT_TOKEN).digest();
 data.set('hash',createHmac('sha256',key).update([...data].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
 if(invalid)data.set('start_param','src_fake');
 return String(data);
};
const login=async(id,start='',invalid=false)=>(await call('login',{initData:signed(id,start,invalid)},'',invalid?401:200)).token;

const start='src_tcatalog';
await login(78005,start,true);
const token=await login(78005,start);
const session=crypto.randomUUID();
const batch={events:[
 {kind:'enter',id:crypto.randomUUID(),session,ago:10,first:false,source:acquisitionSource(start)},
 {kind:'battle',id:crypto.randomUUID(),session,ago:5,mode:'campaign',stage:1,seconds:5,win:true},
 {kind:'enter',id:crypto.randomUUID(),session:crypto.randomUUID(),ago:0,first:true,source:'direct'}
]};
assert.equal((await call('track',batch,token)).stored,3);
assert.equal((await call('track',batch,token)).stored,0);
console.log('SYNTHETIC PASS signed Edge login, tamper rejection, track, retry');
