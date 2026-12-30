import {BackupWarning} from './BackupWarning';
import {useMemo,useRef,useState} from 'react';
import {stageLabel,stats} from '../core/formulas';
import {savedTime} from '../core/conflictBackup';
import {continueCurrent,continueOther,useSaveChoice} from '../core/saveChoice';
import {compareProgress,useGame} from '../core/store';
import type {Player} from '../core/types';
import {DialogShell} from './SagaUI';

const fmt=(v:number)=>v>=1e6?`${(v/1e6).toFixed(1)}M`:v>=1e4?`${(v/1000).toFixed(1)}K`:Math.round(v).toLocaleString('ru');
/** The window opens by itself and «Да» appears under the same finger: a tap on its way or a double tap must not pick a copy. */
const SETTLE_MS=700,CONFIRM_MS=1000;
/** A stage number never breaks at its hyphen. */
const whole=(stage:number)=>stageLabel(stage).replace('-','\u2011');
type Side='other'|'current';
export function SaveChoice(){
 const other=useSaveChoice(s=>s.other),current=useGame(s=>s.p),open=useGame(s=>s.open);
 const readyAt=useRef(performance.now()+SETTLE_MS),[confirm,setConfirm]=useState<Side>();
 if(!other)return null;
 const order=compareProgress(other.player,current);
 const pick=(side:Side,behind:boolean)=>{
  if(performance.now()<readyAt.current)return;
  if(behind&&confirm!==side){readyAt.current=performance.now()+CONFIRM_MS;setConfirm(side);return}
  if(side==='other')continueOther();else continueCurrent();
 };
 const cards=[
  <Copy key="other" side="other" title={other.source==='telegram'?'С другого устройства':'Сохранённая копия'} player={other.player} against={current} confirm={confirm==='other'} pick={pick}/>,
  <Copy key="current" side="current" title="Текущий прогресс" player={current} against={other.player} confirm={confirm==='current'} pick={pick}/>
 ];
 return <DialogShell panel="save-choice" title="Какой прогресс продолжить?" footer={null}>
  <BackupWarning/>
  <div className="save-choice">{order>0?cards:cards.reverse()}</div>
  <p className="hint">Другая копия останется: Меню → Сохранение и восстановление.</p>
  <button type="button" className="action secondary" onClick={()=>open(null)}>Решить позже</button>
 </DialogShell>;
}
function Copy({side,title,player,against,confirm,pick}:{side:Side;title:string;player:Player;against:Player;confirm:boolean;pick:(side:Side,behind:boolean)=>void}){
 const order=compareProgress(player,against),power=useMemo(()=>stats(player).cp,[player]);
 return <section className="save-copy" data-copy={side} data-ahead={order>0||undefined} aria-label={title}>
  <h3>{title}</h3><em>{order>0?'Дальше по игре':''}</em>
  <dl>
   <div className="save-time"><dt>Последняя игра</dt><dd>{savedTime(player.playedAt??player.savedAt)??'—'}</dd></div>
   <div><dt>Уровень</dt><dd>{player.level}</dd></div>
   <div><dt>Этап</dt><dd>{stageLabel(player.stage)}</dd></div>
   <div><dt>Сила</dt><dd>{fmt(power)}</dd></div>
   <div><dt>Золото</dt><dd>{fmt(player.gold)}</dd></div>
   <div><dt>Самоцветы</dt><dd>{fmt(player.gems)}</dd></div>
  </dl>
  {confirm&&<p role="alert">{player.stage<against.stage?`Вернуться с этапа ${whole(against.stage)} на ${whole(player.stage)}?`:'Здесь прогресса меньше. Точно продолжить с него?'}</p>}
  <button type="button" className={order<0?'action secondary':'action'} onClick={()=>pick(side,order<0)}>{confirm?'Да, вернуться':'Продолжить'}</button>
 </section>;
}
