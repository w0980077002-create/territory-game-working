import {useMemo,useRef,useState} from 'react';
import {stageLabel,stats} from '../core/formulas';
import {compareProgress,continueFromTelegram,continueOnDevice,useSaveChoice} from '../core/saveChoice';
import {useGame} from '../core/store';
import type {Player} from '../core/types';
import {DialogShell} from './SagaUI';

const fmt=(v:number)=>v>=1e6?`${(v/1e6).toFixed(1)}M`:v>=1e4?`${(v/1000).toFixed(1)}K`:Math.round(v).toLocaleString('ru');
/** The window opens by itself, so a tap already on its way to the battle must not pick a copy. */
const SETTLE_MS=700;
type Side='telegram'|'device';
export function SaveChoice(){
 const cloud=useSaveChoice(s=>s.cloud),device=useGame(s=>s.p),open=useGame(s=>s.open);
 const shownAt=useRef(performance.now()),[confirm,setConfirm]=useState<Side>();
 const order=cloud?compareProgress(cloud.player,device):0;
 if(!cloud)return null;
 const pick=(side:Side,behind:boolean)=>{
  if(performance.now()-shownAt.current<SETTLE_MS)return;
  if(behind&&confirm!==side){setConfirm(side);return}
  if(side==='telegram')continueFromTelegram();else continueOnDevice();
 };
 return <DialogShell panel="save-choice" title="Какой прогресс продолжить?" footer={null}>
  <div className="save-choice">
   <Copy side="telegram" title="В Telegram" player={cloud.player} order={order} confirm={confirm==='telegram'} pick={pick}/>
   <Copy side="device" title="На этом устройстве" player={device} order={-order} confirm={confirm==='device'} pick={pick}/>
  </div>
  <p className="hint">Другая копия останется: Меню → Сохранение и восстановление.</p>
  <button type="button" className="action secondary" onClick={()=>open(null)}>Решить позже</button>
 </DialogShell>;
}
function Copy({side,title,player,order,confirm,pick}:{side:Side;title:string;player:Player;order:number;confirm:boolean;pick:(side:Side,behind:boolean)=>void}){
 const power=useMemo(()=>stats(player).cp,[player]);
 return <section className="save-copy" data-copy={side} data-ahead={order>0||undefined} aria-label={title}>
  <h3>{title}</h3><em>{order>0?'Дальше по игре':''}</em>
  <dl>
   <div><dt>Уровень</dt><dd>{player.level}</dd></div>
   <div><dt>Этап</dt><dd>{stageLabel(player.stage)}</dd></div>
   <div><dt>Сила</dt><dd>{fmt(power)}</dd></div>
   <div><dt>Золото</dt><dd>{fmt(player.gold)}</dd></div>
   <div><dt>Самоцветы</dt><dd>{fmt(player.gems)}</dd></div>
  </dl>
  {confirm&&<p role="alert">Здесь прогресса меньше. Точно продолжить с него?</p>}
  <button type="button" className={order<0?'action secondary':'action'} onClick={()=>pick(side,order<0)}>{confirm?'Да, продолжить':'Продолжить'}</button>
 </section>;
}
