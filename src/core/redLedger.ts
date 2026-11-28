/** Backed red diamonds (server ledger, docs/economy/red-diamonds-1.0.md). One unit = 0.0001 red = 0.0001 USDT. */
import type {Player} from './types';
import type {Ship} from './shipyard';
import {shopOffers} from '../saga/shop';
import {grant} from '../saga/rewards';

export const RED_SCALE=10_000;
/** Same prices as vvr.red_catalog: gem price × 0.0050 red. The server debits; the client only applies the item once. */
export const RED_CATALOG=[
 {sku:'region-supplies',units:400},{sku:'blacksmith-coins',units:600},{sku:'relic-shards',units:750},
 {sku:'summon-seal',units:1000},{sku:'squad-rations',units:1350},
] as const;
export type RedSku=typeof RED_CATALOG[number]['sku'];
/** Same table as vvr.red_rates: nominal share per day in units. */
export const RED_RATES:Record<string,readonly number[]>={
 scout:[55,72,91,113,138],warship:[52,68,86,107,130],dragon:[48,62,79,98,120],odin:[47,61,78,96,118],merchant:[45,59,74,92,113],
};
export const redText=(units:number|string)=>(Number(units)/RED_SCALE).toLocaleString('ru',{minimumFractionDigits:4,maximumFractionDigits:4});
/** Free hulls only; paid ships are server-side and never share in the distribution. */
export const redFleet=(ships:readonly Ship[])=>ships.filter(ship=>ship.hull&&ship.level>=1&&ship.level<=5).slice(0,3)
 .map(ship=>({hull:ship.hull!,level:ship.level}));
export const redNominal=(fleet:ReturnType<typeof redFleet>)=>fleet.reduce((sum,ship)=>sum+(RED_RATES[ship.hull]?.[ship.level-1]??0),0);

const receipt=(operation:string)=>'red:'+operation;
/** Applies the item bought with red exactly once per server operation. */
export function applyRedReceipt(p:Player,operation:string,sku:string,now=Date.now()){
 if(p.claimed.includes(receipt(operation)))return false;
 const offer=shopOffers(p,now).find(item=>item.id===sku&&item.currency==='gems');
 if(!offer)return false;
 grant(p,offer.reward,now);
 p.claimed.push(receipt(operation));
 // A spend is retried only from the open dialog; keep the latest receipts.
 const reds=p.claimed.filter(id=>id.startsWith('red:'));
 if(reds.length>20){const drop=new Set(reds.slice(0,reds.length-20));p.claimed=p.claimed.filter(id=>!drop.has(id));}
 return true;
}
