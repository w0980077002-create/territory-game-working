import type {Player} from '../core/types';
import {lang} from '../i18n';
import copy from '../i18n/first-week.json';
import {firstWeek} from '../saga/firstWeek';
import {useUtcDay} from './useUtcDay';
import {Icon} from './Icon';
import './firstWeek.css';

export function FirstWeek({p,onGo}:{p:Player;onGo:(route:string)=>void}){
 const rows=firstWeek(p,useUtcDay()),current=rows.find(row=>!row.done),w=copy[lang];
 return <details className="saga-disclosure first-week">
  <summary><Icon name="book"/><span>{w.title} · {rows.filter(r=>r.done).length}/{rows.length}</span></summary>
  <div className="week-route">
   <small>{w.intro}</small>
   <strong>{current?w.now+' · '+w[current.key]:w.all}</strong>
   {rows.map(row=><button key={row.key} type="button" data-focus={row===current} onClick={()=>onGo(row.route)}>
    <b>{row.done?'✓ ':''}{w.day} {row.day}</b>
    <span>{w[row.key]}
     {!row.done&&'hint' in row&&<small>{w[row.hint]} {'value' in row&&row.value}</small>}
    </span>
   </button>)}
  </div>
 </details>;
}
