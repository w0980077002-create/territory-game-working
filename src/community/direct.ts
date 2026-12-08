// Direct database gateway (Мастер-ТЗ №14).
// Frequent reads and reports go to the database RPC public.vvr_direct with the same session token instead of the Edge
// Function: an Edge call counts against the monthly invocation quota, a database RPC does not. The publishable key only
// lets the browser reach the API; the session token inside the request is what the database checks.

export class CommunityError extends Error {
 constructor(readonly status:number,readonly detail?:string){super(String(status));}
}
export type DirectAction='track'|'rewarded_claims'|'boss_state'|'boss_attack'|'boss_claim'|'ad_outcome';

/** `https://<project>.supabase.co/functions/v1/vvr-community` → `https://<project>.supabase.co/rest/v1`; otherwise ''. */
export function restBaseOf(endpoint:string|undefined){
 if(!endpoint)return '';
 try{
  const url=new URL(endpoint,typeof location==='undefined'?'http://localhost/':location.href);
  const tail=/\/functions\/v1\/vvr-community\/?$/;
  return tail.test(url.pathname)?url.origin+url.pathname.replace(tail,'/rest/v1'):'';
 }catch{return ''}
}

export function createDirectGateway(options:{restBase:string;key:string;token:()=>Promise<string>;fetch?:typeof fetch}){
 /** Where a database answer was not usable (old schema, other signing key), the Edge Function serves the rest of the launch. */
 let off=!options.restBase||!options.key;
 let unauthorized=0;
 const send=async<T>(action:DirectAction,body:object,token:string,signal?:AbortSignal,keepalive=false):Promise<T>=>{
  const response=await (options.fetch??fetch)(options.restBase+'/rpc/vvr_direct',{method:'POST',credentials:'omit',signal,keepalive,
   headers:{'Content-Type':'application/json',apikey:options.key},
   body:JSON.stringify({p_token:token,p_action:action,p_body:body}),
  });
  if(!response.ok){
   const reason=await response.json().catch(()=>null) as {message?:unknown}|null;
   throw new CommunityError(response.status,typeof reason?.message==='string'?reason.message.slice(0,64):undefined);
  }
  return response.json() as Promise<T>;
 };
 /**
  * Sends a gateway action to the database; falls back to `edge` when the gateway is missing or unreachable.
  * 400, 403 and 409 are real answers (bad request, closed feature, game rule) and are not sent again elsewhere.
  */
 const directOrEdge=async<T>(action:DirectAction,body:object,edge:()=>Promise<T>,signal?:AbortSignal,keepalive=false):Promise<T>=>{
  if(off)return edge();
  let token:string;
  // No session (no Telegram, login failed): the Edge path decides, exactly as before.
  try{token=await options.token()}catch{return edge()}
  try{const answer=await send<T>(action,body,token,signal,keepalive);unauthorized=0;return answer;}
  catch(error){
   if(error instanceof CommunityError){
    if(error.status===400||error.status===403||error.status===409)throw error;
    if(error.status===401){
     // A token the database cannot verify while the Edge Function can (another signing key) would fail every time:
     // the second refusal in a row switches this launch back to the Edge Function, which also renews an expired session.
     if(++unauthorized>=2)off=true;
     return edge();
    }
    // 404: the gateway is not deployed (yet). Other statuses: this one request goes through the Edge Function.
    if(error.status===404)off=true;
    return edge();
   }
   if(signal?.aborted)throw error;
   return edge();
  }
 };
 return {directOrEdge,enabled:()=>!off};
}
