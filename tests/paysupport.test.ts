import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleWebhook,webhookSecret} from '../supabase/functions/_shared/stars.ts';

const player=123456789, owner='987654321', session='test-session', bot='test-token';
const base={message_id:42,from:{id:player},chat:{id:player,type:'private'}};
const secret=await webhookSecret(session);

async function simulate(message:object,opts:{owner?:string|null;deliveryFails?:boolean;secret?:string;paid?:boolean}={}){
 const calls:{method:string;body:Record<string,unknown>}[]=[];
 const rpcCalls:{name:string;body:unknown}[]=[];
 const orig=globalThis.fetch;
 globalThis.fetch=async (input,init)=>{
  const method=String(input).split('/').pop()!;
  const body=JSON.parse(String(init?.body));calls.push({method,body});
  return Response.json({ok:!(opts.deliveryFails&&body.chat_id===owner)});
 };
 try{
  const response=await handleWebhook(new Request('https://example.test/webhook',{
   method:'POST',headers:{'x-telegram-bot-api-secret-token':opts.secret??secret},
   body:JSON.stringify({update_id:99,message})}),session,bot,async(name,body)=>{
    rpcCalls.push({name,body});
    return {ok:true,data:name==='vvr_stars_owner_telegram'?(opts.owner===undefined?owner:opts.owner):{status:'ok',gems:10}};
   });
  return {status:response.status,calls,rpcCalls};
 }finally{globalThis.fetch=orig;}
}
test('bare command asks for a reply, without falsely claiming delivery',async()=>{
 const result=await simulate({...base,text:'/paysupport'});
 assert.equal(result.status,200);
 assert.equal(result.calls.length,1);
 assert.deepEqual(result.calls[0].body.reply_markup,{force_reply:true});
 assert.equal(result.rpcCalls.length,0);
 assert.match(String(result.calls[0].body.text),/Ответьте/);
});
test('reply to support prompt reaches owner and returns a ticket',async()=>{
 const first=await simulate({...base,text:'/paysupport'});
 const result=await simulate({...base,text:'Оплатил 50 Stars, самоцветы не пришли',reply_to_message:{from:{is_bot:true},text:first.calls[0].body.text}});
 assert.equal(result.calls.length,2);
 assert.equal(result.calls[0].body.chat_id,owner);
 assert.match(String(result.calls[0].body.text),/50 Stars/);
 assert.match(String(result.calls[1].body.text),/VVR-123456789-42.*передано/);
 assert.deepEqual(result.rpcCalls.map(x=>x.name),['vvr_stars_owner_telegram']);
});
test('inline description works and unrelated text is ignored',async()=>{
 const result=await simulate({...base,text:'/paysupport@VikingRomeGame refund please'});
 assert.match(String(result.calls[0].body.text),/refund please/);
 assert.equal((await simulate({...base,text:'random message'})).calls.length,0);
 assert.equal((await simulate({...base,text:'/paysupportwrong details'})).calls.length,0);
});
test('legacy prompt reply is accepted',async()=>{
 const result=await simulate({...base,text:'Покупка не пришла',reply_to_message:{from:{is_bot:true},text:'Обращение передано команде игры. Опишите покупку одним сообщением: что купили и когда.'}});
 assert.equal(result.calls[0].body.chat_id,owner);
});
test('no delivery claim when owner is missing or Telegram rejects the notification',async()=>{
 for(const opts of [{owner:null},{deliveryFails:true}]){
  const result=await simulate({...base,text:'/paysupport missing gems'},opts);
  assert.match(String(result.calls.at(-1)?.body.text),/Не удалось подтвердить/);
 }
});
test('groups, forged reply, and invalid webhook secret cannot submit a ticket',async()=>{
 assert.equal((await simulate({...base,chat:{id:-123,type:'group'},text:'/paysupport private information'})).calls.length,0);
 assert.equal((await simulate({...base,text:'details',reply_to_message:{from:{is_bot:false},text:'Обращение передано команде игры. Опишите покупку одним сообщением: что купили и когда.'}})).calls.length,0);
 const forged=await simulate({...base,text:'/paysupport details'},{secret:'bad'});
 assert.equal(forged.status,401);
 assert.equal(forged.calls.length,0);
});
test('payment handler still calls the existing payment RPC',async()=>{
 const result=await simulate({...base,successful_payment:{currency:'XTR',total_amount:50,invoice_payload:'12345678-1234-1234-1234-123456789abc',telegram_payment_charge_id:'test-charge'}});
 assert.deepEqual(result.rpcCalls.map(x=>x.name),['vvr_stars_paid']);
 assert.match(String(result.calls[0].body.text),/Начислено 10/);
});
