// Read-only check of a manual USDT payout on TON: the owner sends from the treasury, then gives the TXID.
// Nothing here signs or sends; it only compares one on-chain jetton transfer with the server's snapshot of
// the withdrawal. Field names follow toncenter v3 (checked daily by scripts/qa/live-ton.sh).
export const USDT_MASTER='0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe';
/** Ledger unit = 0.0001 USDT; USDT on TON has 6 decimals, so one unit is 100 on-chain units. */
export const ONCHAIN_PER_UNIT=100n;
const TONCENTER='https://toncenter.com/api/v3/';

export interface PayoutSnapshot {
 request:string; // withdrawal id; the transfer comment must be `vvr-w-<id>`
 treasury:string; // raw 0:<hex> address the payout must come from
 destination:string; // raw address frozen in the withdrawal (proven by ton_proof)
 units:bigint; // ledger units (0.0001 USDT)
 approvedAt:string; // the transfer must be included after the manual approval
}
export type PayoutCheck=
 |{status:'ok';txid:string;trace:string;network:'ton-mainnet';jettonMaster:string;treasury:string;destination:string;
   amountOnchain:string;units:string;feeNanotons:string|null;includedAt:string}
 |{status:'pending'}
 |{status:'mismatch';reason:string};
type Get=(path:string)=>Promise<unknown>;

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const raw=(v:unknown)=>typeof v==='string'?v.toLowerCase():'';

/** User-friendly (base64url, 36 bytes) or raw address → lowercase raw `wc:hex`; undefined if malformed. */
export function rawAddress(address:string):string|undefined{
 if(/^-?[0-9]:[0-9a-fA-F]{64}$/.test(address))return address.toLowerCase();
 if(!/^[A-Za-z0-9_-]{48}$/.test(address))return;
 const bytes=Uint8Array.from(atob(address.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 let crc=0;
 for(const byte of bytes.subarray(0,34)){crc^=byte<<8;for(let i=0;i<8;i++)crc=crc&0x8000?(crc<<1)^0x1021:crc<<1;crc&=0xffff}
 if(crc!==(bytes[34]<<8|bytes[35]))return;
 const wc=bytes[1]===0xff?-1:bytes[1];
 return wc+':'+Array.from(bytes.subarray(2,34),b=>b.toString(16).padStart(2,'0')).join('');
}

/** Accepts the hash as hex (explorers) or base64/base64url (toncenter, wallets); returns standard base64. */
export function txHashBase64(hash:string):string|undefined{
 const text=hash.trim();
 if(/^[0-9a-fA-F]{64}$/.test(text))return btoa(String.fromCharCode(...text.match(/../g)!.map(b=>parseInt(b,16))));
 if(/^[A-Za-z0-9+/_-]{43}=?$/.test(text)){
  const b64=text.replace(/-/g,'+').replace(/_/g,'/').replace(/=?$/,'=');
  try{return atob(b64).length===32?b64:undefined}catch{return}
 }
}
const hex=(b64:string)=>Array.from(atob(b64),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');

export const toncenter:Get=async path=>{
 const r=await fetch(TONCENTER+path,{signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw new Error('toncenter_'+r.status);
 return r.json();
};

/** Finds the treasury's outgoing USDT transfer with this transaction or trace hash and checks it against the snapshot. */
export async function verifyUsdtPayout(snapshot:PayoutSnapshot,txHash:string,get:Get=toncenter):Promise<PayoutCheck>{
 const hash=txHashBase64(txHash);
 if(!hash)return {status:'mismatch',reason:'invalid_hash'};
 const since=Math.floor(Date.parse(snapshot.approvedAt)/1000);
 const list=await get('jetton/transfers?owner_address='+encodeURIComponent(snapshot.treasury)+'&jetton_master='+
  encodeURIComponent(USDT_MASTER)+'&direction=out&start_utime='+since+'&limit=100&sort=desc');
 const transfers=record(list)&&Array.isArray(list.jetton_transfers)?list.jetton_transfers.filter(record):[];
 const t=transfers.find(item=>item.transaction_hash===hash||item.trace_id===hash);
 if(!t){
  // Unknown to the transfer index: either not final/indexed yet, or not a treasury USDT transfer at all.
  const tx=await get('transactions?hash='+encodeURIComponent(hash)+'&limit=1');
  const known=record(tx)&&Array.isArray(tx.transactions)&&tx.transactions.length>0;
  return known?{status:'mismatch',reason:'not_a_treasury_usdt_transfer'}:{status:'pending'};
 }
 const comment=record(t.decoded_forward_payload)?t.decoded_forward_payload.comment:undefined;
 const amount=typeof t.amount==='string'&&/^[0-9]{1,30}$/.test(t.amount)?BigInt(t.amount):-1n;
 const now=Number(t.transaction_now);
 const reason=
  t.transaction_aborted!==false?'aborted':
  raw(t.jetton_master)!==USDT_MASTER?'wrong_asset':
  raw(t.source)!==snapshot.treasury.toLowerCase()?'wrong_sender':
  raw(t.destination)!==snapshot.destination.toLowerCase()?'wrong_destination':
  amount!==snapshot.units*ONCHAIN_PER_UNIT?'wrong_amount':
  !Number.isSafeInteger(now)||now<since?'before_approval':
  comment!=='vvr-w-'+snapshot.request?'wrong_memo':'';
 if(reason)return {status:'mismatch',reason};
 const txid=String(t.transaction_hash);
 const detail=await get('transactions?hash='+encodeURIComponent(txid)+'&limit=1').catch(()=>null);
 const fee=record(detail)&&Array.isArray(detail.transactions)&&record(detail.transactions[0])?detail.transactions[0].total_fees:null;
 return {status:'ok',txid:hex(txid),trace:hex(String(t.trace_id)),network:'ton-mainnet',jettonMaster:USDT_MASTER,
  treasury:snapshot.treasury.toLowerCase(),destination:snapshot.destination.toLowerCase(),amountOnchain:amount.toString(),
  units:snapshot.units.toString(),feeNanotons:typeof fee==='string'&&/^[0-9]+$/.test(fee)?fee:null,
  includedAt:new Date(now*1000).toISOString()};
}

export type DepositCheck={status:'ok';txid:string;units:string;amountOnchain:string;source:string;includedAt:string}|
 {status:'pending'}|{status:'mismatch';reason:string};

/** Incoming USDT to the treasury that backs the red fund. Units are floor(on-chain / 100); dust below 0.0001 is ignored. */
export async function verifyUsdtDeposit(treasury:string,txHash:string,get:Get=toncenter):Promise<DepositCheck>{
 const hash=txHashBase64(txHash);
 if(!hash)return {status:'mismatch',reason:'invalid_hash'};
 const list=await get('jetton/transfers?owner_address='+encodeURIComponent(treasury)+'&jetton_master='+
  encodeURIComponent(USDT_MASTER)+'&direction=in&limit=100&sort=desc');
 const transfers=record(list)&&Array.isArray(list.jetton_transfers)?list.jetton_transfers.filter(record):[];
 const t=transfers.find(item=>item.transaction_hash===hash||item.trace_id===hash);
 if(!t){
  const tx=await get('transactions?hash='+encodeURIComponent(hash)+'&limit=1');
  return record(tx)&&Array.isArray(tx.transactions)&&tx.transactions.length?{status:'mismatch',reason:'not_a_treasury_usdt_transfer'}:{status:'pending'};
 }
 const amount=typeof t.amount==='string'&&/^[0-9]{1,30}$/.test(t.amount)?BigInt(t.amount):0n;
 const reason=t.transaction_aborted!==false?'aborted':raw(t.jetton_master)!==USDT_MASTER?'wrong_asset':
  raw(t.destination)!==treasury.toLowerCase()?'wrong_destination':amount<ONCHAIN_PER_UNIT?'too_small':'';
 if(reason)return {status:'mismatch',reason};
 return {status:'ok',txid:hex(String(t.transaction_hash)),units:(amount/ONCHAIN_PER_UNIT).toString(),amountOnchain:amount.toString(),
  source:raw(t.source),includedAt:new Date(Number(t.transaction_now)*1000).toISOString()};
}
