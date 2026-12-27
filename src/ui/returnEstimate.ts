import type {Player} from '../core/types';
import {mineBufferHours,previewMine} from '../core/mine';
import {shipCapacity,shipCollection,shipRate} from '../core/shipyard';
import {dailyGift,dailyGiftReceived} from '../saga/events';
import {availableHorn} from '../saga/shop';
import balance from '../../config/test-balance.v1.json';

const hour=3600000;
export function returnSummary(p:Player,now:number,localOnly:boolean){
 const mine=previewMine(p.mineAt,now),horn=availableHorn(p,now);
 const rules=balance.horn_test_settings,max=rules.maximum_charges;
 const hornWait=Math.max(0,p.hornAt+(max-p.horn)*rules.recharge_one_charge_every_seconds*1000-now);
 const gift=dailyGift(now);
 const fleet=localOnly&&p.shipyard?shipCollection(p.shipyard,now):null;
 const rate=fleet?shipRate(fleet.fleet):0;
 const capacity=fleet?shipCapacity(fleet.fleet):0;
 return {
  mine,mineWait:Math.max(0,p.mineAt+mineBufferHours*hour-now),
  horn,max,hornWait:horn>=max?0:hornWait,
  giftReady:!dailyGiftReceived(p,gift.day),giftGold:gift.base.gold,
  voyages:p.shipyard?.ships.filter(s=>s.voyage&&s.voyage.endsAt<=now).length??0,
  local:fleet&&rate>0?{amount:fleet.amount,capacity,
   limited:(p.redDiamonds??0)+fleet.amount>1_000_000_000,
   wait:Math.max(0,capacity-fleet.fleet.stored)/rate*hour+Math.max(0,fleet.fleet.lastAt-now)}:null,
 };
}
