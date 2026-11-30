import type {Player} from '../core/types';
import {regionMaterial,type Reward} from './rewards';
import type {SoloResource} from './soloEconomy';
import {availableHorn} from './shop';
import balance from '../../config/test-balance.v1.json';

/** A gift from the administration or a Shop purchase: only resources the server whitelists (never withdrawable red
 * diamonds). `regionMats` are materials of the hero's current region; `solo` are the save's own resources. */
export interface AdminGift {gold?:number;gems?:number;chaosite?:number;horn?:number;tokens?:number;res?:Record<string,number>;mats?:Record<string,number>;
 solo?:Partial<Record<SoloResource,number>>;regionMats?:number}
export function giftReward(g:AdminGift,p?:Pick<Player,'stage'>):Reward{
 const mats:Record<string,number>={...(g.mats??{})};
 if(g.regionMats){const id=regionMaterial((p??{stage:1}) as Player);mats[id]=(mats[id]??0)+g.regionMats}
 return {...(g.gold?{gold:g.gold}:{}),...(g.gems?{gems:g.gems}:{}),...(g.chaosite?{chaosite:g.chaosite}:{}),
  ...(g.horn?{horn:g.horn}:{}),...(g.tokens?{tokens:g.tokens}:{}),...(g.res?{res:g.res}:{}),...(Object.keys(mats).length?{mats}:{}),
  ...(g.solo&&Object.keys(g.solo).length?{solo:g.solo}:{})} as Reward;
}
/** Horn charges are capped: a letter with more charges than the Horn can take waits until there is room, so nothing
 * paid is lost. Returns the free room when it is too small, otherwise undefined. */
export function hornRoomShort(p:Player,g:AdminGift,now=Date.now()){
 const room=balance.horn_test_settings.maximum_charges-availableHorn(p,now);
 return (g.horn??0)>room?room:undefined;
}
