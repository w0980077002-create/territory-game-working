import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rawAddress,txHashBase64,verifyUsdtPayout,USDT_MASTER,type PayoutSnapshot} from '../supabase/functions/_shared/tonPayout';

const treasury='0:69b857811f976d6bf0d4e0e81050a89146a407b6906a212b9879ff5eff3bcd4a';
const player='0:c9959a997e1d4e4383d8db37b86d2101ce78dcf1f1b3904d9888fe572ef0efd4';
const request='3f0c2b1e-7a44-4c55-9d66-1a2b3c4d5e6f';
const snapshot:PayoutSnapshot={request,treasury,destination:player,units:51316n,approvedAt:'2026-11-28T00:00:00Z'};
const hash='+f8YdJITpar70Qd2dDzzrWS2in/uGeRJdBzkpaA2NI4=',trace='Gwu+q9nwrZk5CWcsFT+xpa3zqmEGnyKsEU4aZt9TS0A=';
// Shape of a real toncenter v3 transfer (28.11.2026), re-addressed to the treasury.
const transfer=(over:Record<string,unknown>={})=>({query_id:'1',source:treasury.toUpperCase(),destination:player.toUpperCase(),
 amount:'5131600',source_wallet:'0:977D3EDB45C4C1E9A137C1B3F45BCF1F9AE901A9F376AB1ECF0AA3BB8126EB34',
 jetton_master:USDT_MASTER.toUpperCase(),transaction_hash:hash,transaction_lt:'1',transaction_now:1795897755,
 transaction_aborted:false,decoded_forward_payload:{'@type':'text_comment',comment:'vvr-w-'+request,type:'text_comment'},
 trace_id:trace,...over});
const api=(list:unknown[],known=true)=>async(path:string)=>path.startsWith('jetton/transfers')?{jetton_transfers:list}:
 {transactions:known?[{hash,total_fees:'2125551'}]:[]};

test('friendly addresses and hashes normalise to the forms toncenter returns', () => {
 assert.equal(rawAddress('UQBpuFeBH5dta_DU4OgQUKiRRqQHtpBqISuYef9e_zvNSkbQ'),treasury);
 assert.equal(rawAddress('EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs'),USDT_MASTER);
 assert.equal(rawAddress('UQBpuFeBH5dta_DU4OgQUKiRRqQHtpBqISuYef9e_zvNSkbR'),undefined,'checksum');
 const hexHash='f9ff1874921' + '3a5aafbd10776743cf3ad64b68a7fee19e449741ce4a5a036348e';
 assert.equal(txHashBase64(hexHash),hash);
 assert.equal(txHashBase64(hash.replace(/\+/g,'-').replace(/\//g,'_').replace('=','')),hash);
 assert.equal(txHashBase64('abc'),undefined);
});

test('a matching treasury USDT transfer is confirmed with canonical details', async () => {
 const r=await verifyUsdtPayout(snapshot,hash,api([transfer()]));
 assert.equal(r.status,'ok');
 if(r.status!=='ok')return;
 assert.equal(r.txid,'f9ff18749213a5aafbd10776743cf3ad64b68a7fee19e449741ce4a5a036348e');
 assert.equal(r.amountOnchain,'5131600');assert.equal(r.units,'51316');assert.equal(r.feeNanotons,'2125551');
 assert.equal(r.destination,player);assert.equal(r.includedAt,'2026-11-28T20:29:15.000Z');
 assert.equal((await verifyUsdtPayout(snapshot,trace,api([transfer()]))).status,'ok','the wallet trace hash works too');
});

test('anything that differs from the frozen withdrawal is a mismatch', async () => {
 const cases:[Record<string,unknown>,string][]=[
  [{transaction_aborted:true},'aborted'],[{jetton_master:'0:'+'1'.repeat(64)},'wrong_asset'],
  [{source:'0:'+'2'.repeat(64)},'wrong_sender'],[{destination:'0:'+'3'.repeat(64)},'wrong_destination'],
  [{amount:'5131599'},'wrong_amount'],[{transaction_now:1795800000},'before_approval'],
  [{decoded_forward_payload:null},'wrong_memo'],[{decoded_forward_payload:{comment:'vvr-w-other'}},'wrong_memo'],
 ];
 for(const [over,reason] of cases)assert.deepEqual(await verifyUsdtPayout(snapshot,hash,api([transfer(over)])),{status:'mismatch',reason},reason);
});

test('an unindexed hash is pending; a known non-USDT transaction is a mismatch', async () => {
 assert.deepEqual(await verifyUsdtPayout(snapshot,hash,api([],false)),{status:'pending'});
 assert.deepEqual(await verifyUsdtPayout(snapshot,hash,api([],true)),{status:'mismatch',reason:'not_a_treasury_usdt_transfer'});
 assert.deepEqual(await verifyUsdtPayout(snapshot,'zz',api([])),{status:'mismatch',reason:'invalid_hash'});
});

test('a treasury deposit is counted in ledger units once its transfer is found', async () => {
 const incoming=transfer({source:player.toUpperCase(),destination:treasury.toUpperCase(),amount:'25000050'});
 const {verifyUsdtDeposit}=await import('../supabase/functions/_shared/tonPayout');
 assert.deepEqual(await verifyUsdtDeposit(treasury,hash,api([incoming])),{status:'ok',
  txid:'f9ff18749213a5aafbd10776743cf3ad64b68a7fee19e449741ce4a5a036348e',units:'250000',amountOnchain:'25000050',
  source:player,includedAt:'2026-11-28T20:29:15.000Z'});
 assert.deepEqual(await verifyUsdtDeposit(treasury,hash,api([transfer({destination:player})])),{status:'mismatch',reason:'wrong_destination'});
 assert.deepEqual(await verifyUsdtDeposit(treasury,hash,api([],false)),{status:'pending'});
});
