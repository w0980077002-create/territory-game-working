/**
 * Shop funnel measurements (#81). The client reports only what it sees: the Shop opened, an offer shown on screen
 * (once per SKU per app session) and what Telegram's invoice callback said for an order. Payment itself is never
 * taken from the client: the server counts it from its own order, the paid webhook, the letter and the refund.
 */
import {track,trackOnce} from '../core/analyticsBus';

export type ShopFrom='shop'|'chest';
export function shopOpened(from:ShopFrom){track('shop_open',{from})}

/** Callback ref: the offer counts as seen once at least half of its card is on screen. */
const watched=new WeakSet<Element>(),shown=new Set<string>();
export function offerSeen(sku:string,from:ShopFrom){
 return (node:Element|null)=>{
  // Each card is observed once (refs are re-attached on every render) and only until it is first seen.
  if(!node||watched.has(node)||shown.has(sku))return;
  watched.add(node);
  const seen=()=>{shown.add(sku);trackOnce('offer:'+sku,'offer_view',{sku,from})};
  if(typeof IntersectionObserver==='undefined'){seen();return}
  const io=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){seen();io.disconnect()}},{threshold:.5});
  io.observe(node);
 };
}

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const results=new Set(['paid','cancelled','failed','pending']);
/** What Telegram's openInvoice callback reported for a server order. Not a payment: the server confirms that. */
export function checkoutOutcome(sku:string,order:string|undefined,status:string){
 if(!order||!uuid.test(order))return false;
 track('checkout',{sku,order,result:results.has(status)?status:'failed'});
 return true;
}

/** One invoice at a time: a second tap while the first is being created is ignored (React state lags a tap). */
export function invoiceGate(){
 let open=false;
 return {
  enter(){if(open)return false;open=true;return true},
  leave(){open=false},
 };
}
