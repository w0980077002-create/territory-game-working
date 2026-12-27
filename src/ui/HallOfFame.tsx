import type {Player} from '../core/types';
import {art,rarityColors} from '../data/catalog';
import {stageLabel} from '../core/formulas';
import {hallOfFame} from '../saga/hallOfFame';

/** The sixty bosses of the campaign: the fallen ones, the one ahead and the silhouettes still to be met. */
export function HallOfFame({p}:{p:Player}){
 const hall=hallOfFame(p.stage),land=hall.halls.find(h=>h.current)!,ahead=land.bosses.find(b=>b.next)!;
 return <div className="hall">
  <div className="coll-progress"><span>Боссы кампании</span><b>{hall.beaten}/{hall.total}</b><progress value={hall.beaten} max={hall.total} aria-label="Боссы кампании"/></div>
  <div className="hall-next">
   <img src={art(ahead.id)} alt=""/>
   <p><small>Следующий босс</small><strong>{ahead.title}</strong><span><span>{land.name}</span> · {stageLabel(p.stage).replace('-','\u2011')}</span></p>
   <p className="hall-count"><small>Всего побед</small><b>{hall.victories.toLocaleString('ru')}</b></p>
  </div>
  {hall.halls.map(h=><details key={h.id} className={'saga-disclosure'+(h.beaten===h.bosses.length?' complete':'')} open={h.current}>
   <summary><span><span>{h.name}</span> · {h.beaten}/{h.bosses.length}</span></summary>
   <div className="coll-grid">{h.bosses.map(b=><div key={b.title} className={`coll-cell${b.wins?'':' locked'}${b.next?' ahead':''}`} style={{'--rarity':rarityColors[b.finale?4:2]} as React.CSSProperties}>
    <img src={art(b.id)} alt="" loading="lazy" decoding="async" style={b.wins||b.next?undefined:{filter:'brightness(0) invert(.3)'}}/>
    <strong>{b.wins||b.next?b.title:'???'}</strong>
    <small>{b.next?'Следующий':b.wins>1?`Побед: ${b.wins}`:b.wins?'Повержен':'Ещё впереди'}</small>
   </div>)}</div>
  </details>)}
 </div>;
}
