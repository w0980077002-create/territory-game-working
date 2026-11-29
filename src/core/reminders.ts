/** When the game would like to remind the player (opt-in Telegram messages from the bot). Pure: no network. */
import type {Player} from './types';
import balance from '../../config/test-balance.v1.json';

const horn=balance.horn_test_settings;
/** Earliest return of a ship on a voyage, if any. */
export function shipsReturnAt(p:Pick<Player,'shipyard'>,now=Date.now()){
 const ends=(p.shipyard?.ships??[]).map(ship=>ship.voyage?.endsAt).filter((t):t is number=>typeof t==='number'&&t>now);
 return ends.length?Math.min(...ends):undefined;
}
/** When the Horn of Trophies reaches its maximum, if it is not full now. */
export function hornFullAt(p:Pick<Player,'horn'|'hornAt'>,now=Date.now()){
 const step=horn.recharge_one_charge_every_seconds*1000,charges=p.horn+Math.floor(Math.max(0,now-p.hornAt)/step);
 if(charges>=horn.maximum_charges)return undefined;
 return p.hornAt+(horn.maximum_charges-p.horn)*step;
}
