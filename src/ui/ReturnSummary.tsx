import {useGame} from '../core/store';
import {platform} from '../platform';
import {communityEnabled} from '../community/client';
import {lang} from '../i18n';
import copy from '../i18n/return-summary.json';
import {returnSummary} from './returnEstimate';
import {CardDialog} from './SagaUI';
import {Icon} from './Icon';
import './returnSummary.css';

export function ReturnSummary({now,close}:{now:number;close:()=>void}){
 const p=useGame(s=>s.p),open=useGame(s=>s.open);
 const s=returnSummary(p,now,!communityEnabled&&platform().id!=='telegram');
 const w=copy[lang];
 const minutes=(ms:number)=>{
  const m=Math.ceil(ms/60000);
  return m<60?m+' '+w.min:Math.floor(m/60)+' '+w.hours+(m%60?' '+m%60+' '+w.min:'');
 };
 const cap=(ms:number)=>ms>0?w.cap+' · '+minutes(ms):w.full;
 return <CardDialog title={w.title} className="return-summary" onClose={close}>
  <small>{w.note}</small>
  <button type="button" onClick={close}><Icon name="coins"/><span>
   <b>{w.mine}</b> · {s.mine.gold} {w.gold} · {s.mine.chaosite} {w.chaos}
   <small>{s.mine.waitMs?w.wait+' '+minutes(s.mine.waitMs):w.ready} · {cap(s.mineWait)}</small>
  </span></button>
  <button type="button" onClick={()=>open('loot')}><Icon name="horn"/><span>
   <b>{w.horn}</b> · {s.horn}/{s.max}<small>{cap(s.hornWait)}</small>
  </span></button>
  <button type="button" onClick={()=>open('rewards')}><Icon name="gift"/><span>
   <b>{w.gift}</b> · {s.giftReady?s.giftGold+' '+w.gold:w.taken}
  </span></button>
  <button type="button" onClick={()=>open('shipyard')}><Icon name="ship"/><span>
   <b>{w.yard}</b> · {s.local?s.local.amount+'/'+s.local.capacity:w.check}
   {s.local&&<small>{s.local.limited?w.limit:cap(s.local.wait)}</small>}
   {s.voyages>0&&<small>{w.voyages} · {s.voyages}</small>}
  </span></button>
 </CardDialog>;
}
