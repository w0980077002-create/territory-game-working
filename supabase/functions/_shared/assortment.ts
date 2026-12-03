import {botApi, handleWebhook, webhookSecret} from './stars.ts';

type Rpc = (name: string, body: unknown) => Promise<{ok: boolean; data: unknown}>;
type Reply = (status: number, body: unknown) => Response;
const encoder = new TextEncoder();

type Checkout = {pre_checkout_query?: {id?: string}; message?: {
  chat?: {id?:number;type?:string};
  successful_payment?: {currency?:string;total_amount?:unknown};
  refunded_payment?: {currency?:string;total_amount?:unknown;invoice_payload?:string;telegram_payment_charge_id?:string};
}};

export async function assortmentWebhook(request: Request, session: string, bot: string, rpc: Rpc) {
  if(request.headers.get('x-telegram-bot-api-secret-token')!==await webhookSecret(session)) {
    return new Response('{}',{status:401});
  }
  const update=await request.clone().json().catch(()=>null) as Checkout|null;
  const refund=update?.message?.refunded_payment;
  const chat=update?.message?.chat;
  if(refund?.currency==='XTR'&&chat?.type==='private'&&Number.isSafeInteger(refund.total_amount)&&
     /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(refund.invoice_payload??'')) {
    const result=await rpc('vvr_assortment_refunded',{p_order:refund.invoice_payload,p_telegram:String(chat.id),
      p_stars:refund.total_amount,p_charge:refund.telegram_payment_charge_id??''});
    if(!result.ok||result.data!==null)return new Response('{}',{status:result.ok?200:500});
  }
  return handleWebhook(request, session, bot, async (name, body) => {
    if (name === 'vvr_stars_precheck' || name === 'vvr_shipyard_precheck') {
      const check = await rpc('vvr_assortment_precheck', {...body as object,p_query:update?.pre_checkout_query?.id ?? ''});
      if (!check.ok || check.data !== null) return check;
    }
    if (name==='vvr_stars_paid') {
      const payment=update?.message?.successful_payment;
      if (payment?.currency!=='XTR' || !Number.isSafeInteger(payment.total_amount)) {
        return {ok:true,data:{status:'invalid_currency'}};
      }
    }
    return rpc(name, body);
  });
}

const attemptId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
async function sameSecret(given:string,secret:string){
  const key=await crypto.subtle.importKey('raw',encoder.encode('vvr-ad-compare'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const [a,b]=await Promise.all([given,secret].map(text=>crypto.subtle.sign('HMAC',key,encoder.encode(text))));
  const x=new Uint8Array(a),y=new Uint8Array(b);
  return x.every((byte,i)=>byte===y[i]);
}

/**
 * Monetag Rewarded Interstitial postback (server to server). The URL set in the Monetag SSP is
 *   <project>/functions/v1/vvr-community/rewarded-ad-postback?key=<secret>&ymid={ymid}&zone={zone_id}&reward={reward_event_type}
 * (optionally &price={estimated_price}). `ymid` is our attempt id (never the Telegram id). A paid (`valued`) or unpaid
 * (`non_valued`) event is recorded; the view counts only together with the game's SDK-finished report.
 */
export async function adPostback(url:URL,secret:string|undefined,zone:string|undefined):Promise<
  {status:'forbidden'|'ignored'}|{status:'accepted';attempt:string;receipt:string;valued:boolean;price:number|null}> {
  if (!secret||!zone||!await sameSecret(url.searchParams.get('key')??'',secret)) return {status:'forbidden'};
  const attempt=(url.searchParams.get('ymid')??'').toLowerCase(),reward=url.searchParams.get('reward');
  // Paid ('valued') and unpaid ('non_valued') impressions both confirm the show; the view still counts only once the
  // game reports that the SDK finished it (vvr_rewarded_ad_done). Anything else is ignored.
  if (!attemptId.test(attempt)||url.searchParams.get('zone')!==zone||(reward!=='valued'&&reward!=='non_valued')) return {status:'ignored'};
  const raw=url.searchParams.get('price'),price=raw&&/^[0-9]{1,6}(\.[0-9]{1,8})?$/.test(raw)?Number(raw):null;
  return {status:'accepted',attempt,receipt:'monetag:'+attempt,valued:reward==='valued',price};
}

function adSdk(base: string|undefined): string|null {
  if (!base) return null;
  try {
    const url = new URL(base);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export async function assortmentAction(kind:string, body:Record<string,unknown>, player:string, bot:string,
  rpc:Rpc, reply:Reply, ad:{sdk?:string;zone?:string;secret?:string}) {
  const adReady=!!ad.secret&&!!ad.zone&&/^[0-9]{1,12}$/.test(ad.zone)&&!!adSdk(ad.sdk);
  if (kind==='assortment') {
    const state = await rpc('vvr_assortment_state',{p_player:player});
    if (!state.ok || !state.data || typeof state.data!=='object') return reply(503,{error:'unavailable'});
    const data = state.data as {adsOpen?:boolean};
    return reply(200,{...data,adsReady:!!data.adsOpen && adReady});
  }
  if (kind==='rewarded_ad') {
    if (!adReady) return reply(200,{status:'unavailable'});
    const result = await rpc('vvr_rewarded_ad_start',{p_player:player,p_place:typeof body.place==='string'?body.place:'privileges'});
    const start = result.data as {status?:string;attempt?:string}|null;
    if (!result.ok || !start || typeof start.status!=='string') return reply(200,{status:'unavailable'});
    if (start.status!=='ok' || typeof start.attempt!=='string') return reply(200,{status:start.status});
    return reply(200,{status:'ok',attempt:start.attempt,zone:ad.zone,sdk:adSdk(ad.sdk)});
  }
  if (kind==='rewarded_done') {
    const result = await rpc('vvr_rewarded_ad_done',{p_player:player,p_attempt:body.attempt});
    return result.ok && typeof result.data==='string' ? reply(200,{status:result.data}) : reply(503,{error:'unavailable'});
  }
  if (kind==='rewarded_claims') {
    const [result,left] = await Promise.all([rpc('vvr_rewarded_ad_receipts',{p_player:player}),rpc('vvr_rewarded_ad_left',{p_player:player})]);
    return result.ok ? reply(200,{status:'ok',receipts:result.data,...(left.ok?{left:left.data}:{})}) : reply(503,{error:'unavailable'});
  }
  const result = await rpc('vvr_assortment_order',{p_player:player,p_sku:body.sku});
  if (!result.ok || !result.data || typeof result.data!=='object') return reply(503,{error:'unavailable'});
  const order = result.data as {status:string; order?:string;title?:string;stars?:number;kind?:string};
  if (order.status!=='ok') return reply(200,order);
  const invoice = await botApi(bot,'createInvoiceLink',{title:order.title,
    description:order.kind==='bundle'?'Набор ресурсов VIKING VS ROME. Награды придут письмом в Почту игры. Возврат до получения: /paysupport.'
      :'Игровое оформление и удобства VIKING VS ROME. Возврат: /paysupport.',
    payload:order.order,currency:'XTR',prices:[{label:order.title,amount:order.stars}]});
  // The order id lets the client report Telegram's callback for this order (funnel measurement, not a payment).
  return invoice.ok ? reply(200,{status:'ok',link:invoice.result,order:order.order}) : reply(503,{error:'invoice_failed'});
}
