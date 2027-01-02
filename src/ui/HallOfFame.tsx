import {BossChallenge} from './BossChallenge';
import type {Player} from '../core/types';
import {art,rarityColors} from '../data/catalog';
import {stageLabel} from '../core/formulas';
import {hallOfFame} from '../saga/hallOfFame';
import {bossScout} from '../saga/bossScout';
import {useGame} from '../core/store';
import {lang} from '../i18n';
import words from '../i18n/boss-scout.json';
import {MiniReward} from './MiniReward';
import {Icon} from './Icon';

/** What waits in the fight ahead, how to answer it, what the victory pays and where to get ready. */
function Scout({p}:{p:Player}){
 const scout=bossScout(p),open=useGame(s=>s.open),w=words[lang],trophy=scout.trophy;
 return <section className="hall-scout" aria-label={w.label}>
  <h3>{w.moves}</h3>
  <ol className="scout-phases">{scout.phases.map((moves,i)=><li key={i}><b>{['I','II','III'][i]}</b><ul>{moves.map(m=><li key={m.ability}><span>{m.ability}</span>{m.blows>1&&<em>{w.series.replace('{0}',String(m.blows))}</em>}{m.slow&&<em>{w.slow}</em>}{m.heals&&<em className="heals">{w.heals}</em>}</li>)}</ul></li>)}</ol>
  <h3>{w.answer}</h3>
  <p>{scout.advice??(scout.marks?w.how:w.howCue)}</p>
  <h3>{w.reward}</h3>
  <MiniReward reward={scout.reward}/>
  <p className="scout-trophy"><small>{trophy?w.sure:w.maybe}</small>{trophy?.setArmor&&<span>{w.setArmor}</span>}<strong>{trophy?.name??w.random}</strong></p>
  <h3>{w.prepare}</h3>
  <div className="scout-prepare"><button type="button" onClick={()=>open('equipment')}><Icon name="armor"/><span>{w.gear}</span></button><button type="button" onClick={()=>open('skills')}><Icon name="skill-crushing-strike"/><span>{w.skills}</span></button></div>
 </section>;
}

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
  {hall.victories>0&&<BossChallenge stage={hall.victories}/>}
  <Scout p={p}/>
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
