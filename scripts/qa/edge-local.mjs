// Local W066 for browser checks: scratch PostgreSQL behind the real Edge functions, never a live database.
// /rest/v1/rpc/* runs the same SQL functions as service_role; /functions/v1/* goes to the functions under Deno.
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile),{PGHOST,PGPORT,COMMUNITY_PORT,CAMPAIGN_PORT,PORT}=process.env;
const sql=async(query,vars={})=>(await run('psql',['-XqAt','-v','ON_ERROR_STOP=1','-h',PGHOST,'-p',PGPORT,'-U','postgres',
 ...Object.entries(vars).flatMap(([k,v])=>['-v',k+'='+v]),'-c',query],{maxBuffer:1<<24})).stdout.trim();
const read=async request=>{const parts=[];for await(const part of request)parts.push(part);return Buffer.concat(parts)};
const known=new Map();
async function rpc(name,body){
 if(!/^[a-z0-9_]+$/.test(name))throw Error('bad name');
 if(!known.has(name))known.set(name,JSON.parse(await sql(`select coalesce(json_object_agg(a.n,format_type(a.t,null)),'{}') from pg_proc p,unnest(p.proargnames,p.proargtypes::oid[]) a(n,t) where p.pronamespace='public'::regnamespace and p.proname='${name}'`)));
 const types=known.get(name),quote=v=>"'"+(typeof v==='string'?v:JSON.stringify(v)).replaceAll("'","''")+"'";
 const args=Object.entries(body).map(([k,v])=>{if(!types[k])throw Error(name+' has no '+k);return `${k}=>${v===null?'null':quote(v)}::${types[k]}`});
 return sql(`set role service_role;select to_json(public.${name}(${args.join(',')}))`);
}
createServer(async(request,response)=>{
 const path=new URL(request.url,'http://local').pathname,body=await read(request);
 try{
  if(path.startsWith('/rest/v1/rpc/')){
   try{const out=await rpc(path.slice(13),JSON.parse(body.toString()||'{}'));response.writeHead(200,{'content-type':'application/json'}).end(out||'null')}
   catch(error){const text=String(error.stderr||error);console.error(path,text.slice(0,300));response.writeHead(400,{'content-type':'application/json'}).end(JSON.stringify({code:'P0001',message:/ERROR:\s+(.*)/.exec(text)?.[1]??'error'}))}
   return;
  }
  const port=path.startsWith('/functions/v1/vvr-community')?COMMUNITY_PORT:path.startsWith('/functions/v1/vvr-campaign')?CAMPAIGN_PORT:'';
  if(!port)return response.writeHead(404,{'access-control-allow-origin':'*'}).end('{}');
  const answer=await fetch('http://127.0.0.1:'+port+path.replace('/functions/v1',''),{method:request.method,body:body.length?body:undefined,
   headers:Object.fromEntries(['content-type','authorization','origin','access-control-request-headers','access-control-request-method'].filter(k=>request.headers[k]).map(k=>[k,request.headers[k]]))});
  const headers=Object.fromEntries(answer.headers);delete headers['content-encoding'];delete headers['content-length'];
  response.writeHead(answer.status,headers).end(Buffer.from(await answer.arrayBuffer()));
 }catch(error){console.error(path,String(error));response.writeHead(502).end('{}')}
}).listen(Number(PORT),'127.0.0.1');
