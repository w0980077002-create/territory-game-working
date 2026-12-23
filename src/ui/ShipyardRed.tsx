import {useEffect,useRef,useState,type ReactNode} from 'react';
import {communityEnabled,requestGameRed} from '../community/client';
import {applyGameRedSeals,applyRedResets,gameRedReady,legacyLevels,type GameRedState} from '../core/gameRed';
import type {Player} from '../core/types';
import {markServerReds,useGame} from '../core/store';
import {platform} from '../platform';
import {CollectionStatus,useCollectionClock} from './CollectionStatus';
import {Icon} from './Icon';
import {Action} from './SagaUI';

type Ok=Extract<GameRedState,{status:'ok'}>;
type Pending={kind:'claim'|'seal';count?:number;operationId:string};
const pendingKey='vvr-game-red-op';
if(communityEnabled)markServerReds();
const fmt=(n:number)=>Math.floor(n).toLocaleString('ru');

function readPending():Pending|null{try{return JSON.parse(sessionStorage.getItem(pendingKey)??'null')}catch{return null}}
function writePending(value:Pending|null){try{value?sessionStorage.setItem(pendingKey,JSON.stringify(value)):sessionStorage.removeItem(pendingKey)}catch{/* retry in this dialog */}}

/**
 * Drakkar reds. In a build with the W066 server the server account is the only balance: claim and
 * seal trade go through the server, and the device balance is shown as kept but never spendable (an
 * edited save, an old copy or another device cannot bypass the account or its reset). The previous
 * local block is shown only in builds without the server. Reset runs are mirrored on the save.
 */
export function ShipyardRed({p,localView}:{p:Player;localView:ReactNode}){
 const [state,setState]=useState<GameRedState>(),[failed,setFailed]=useState(false),[fetchedAt,setFetchedAt]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const now=useCollectionClock();
 const opened=useRef(false);
 function accept(next:GameRedState){
  setState(next);setFetchedAt(Date.now());
  useGame.getState().mutate(q=>{
   const reset=applyRedResets(q,next.reset);
   const seals=next.status==='ok'&&applyGameRedSeals(q,next.operation);
   return reset||seals;
  });
 }
 function load(){
  setFailed(false);
  requestGameRed<GameRedState>({kind:'state',legacyLevels:legacyLevels(p.shipyard),legacyBalance:p.redDiamonds??0})
   .then(next=>{accept(next);const pending=readPending();if(next.status==='ok'&&pending)void send(pending);})
   .catch(()=>{setState(undefined);setFailed(true)});
 }
 useEffect(()=>{
  if(opened.current||!communityEnabled||!platform().auth.signed())return;
  opened.current=true;
  load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 async function send(order:Pending){
  setBusy(true);setMessage('');writePending(order);
  try{
   const next=await requestGameRed<GameRedState>(order.kind==='seal'?{kind:'seal',operationId:order.operationId,count:order.count}
    :{kind:'claim',operationId:order.operationId});
   writePending(null);accept(next);
   if(next.status!=='ok'){setMessage('Серверная Верфь сейчас закрыта');return;}
   const done=next.operation?.kind===order.kind;
   if(order.kind==='claim')setMessage(done?'Собрано рубинов: '+fmt(next.operation!.delta):next.result==='limit'?'Достигнут лимит рубинов':'Корабли продолжают добычу');
   else setMessage(done?'Получено печатей призыва: '+next.operation!.detail.seals:'Недостаточно рубинов Верфи');
  }catch{setMessage('Нет связи · повторите, операция не будет засчитана дважды');}
  finally{setBusy(false)}
 }
 if(!communityEnabled)return <>{localView}</>;
 if(state?.status!=='ok'){
  const kept=p.redDiamonds??0;
  const note=!platform().auth.signed()?'Рубины Верфи учитываются на сервере · откройте игру в Telegram'
   :state?.status==='disabled'?'Добыча рубинов Верфи переходит на сервер игры и откроется после запуска'
   :failed?'Нет связи с сервером · рубины Верфи доступны только онлайн':'Загрузка счёта Верфи…';
  return <section className="naval-panel" aria-label="Драккары старого флота"><div className="naval-card">
   <h4>Драккары · Рубины Верфи</h4>
   <p className="hint">{note}</p>
   {kept>0&&<p className="hint">{`Рубины на устройстве: ${fmt(kept)} · сохранены, не тратятся`}</p>}
   {failed&&platform().auth.signed()&&<Action kind="secondary" onClick={load}>Повторить</Action>}
  </div></section>;
 }
 const s:Ok=state,{stored,cap,ready}=gameRedReady(s,fetchedAt,now);
 const price=s.rules.sealPrice,affordable=Math.min(s.rules.maxSeals,Math.floor(s.balance/price));
 const waitMs=ready>0||s.rate<=0?0:Math.ceil((1-stored%1)*3_600_000/s.rate);
 const pending=readPending();
 const levelText=(l:number[])=>l.map(n=>'ур. '+n).join(', '),serverLevels=levelText(s.levels),localLevels=levelText(legacyLevels(p.shipyard));
 return <section className="naval-panel" aria-label="Драккары старого флота"><div className="naval-card">
  <h4>Драккары · Рубины Верфи</h4>
  <div className="harbor-economy"><strong className="content-with-icon"><Icon name="red-diamond"/>{`Рубины Верфи: ${fmt(s.balance)}`}</strong>
   <span>{`Игровая валюта · без вывода · ${s.rate} в час · запас до ${cap}`}</span></div>
  {localLevels!==serverLevels&&<p className="hint shipyard-fleet-note">{`Суда на причалах (${localLevels}) ходят в морские походы на этом устройстве. Рубины Верфи добывает флот на сервере: ${serverLevels}.`}</p>}
  <details className="saga-disclosure"><summary>{`На кораблях · ${Math.floor(stored)} из ${cap}`}</summary>
   <p>{`Баланс и добыча хранятся на сервере игры. Драккары (${s.levels.map(l=>'ур. '+l).join(', ')}) добывают по ${s.rules.perLevelHour} рубину в час за уровень, запас — до ${s.rules.maxStoredHours} часов. Рубины Верфи меняются только на печати призыва и не выводятся.`}</p></details>
  <CollectionStatus title="Следующий рубин" waitMs={waitMs} progress={ready>0?1:stored%1} readyText={`К сбору · рубинов: ${ready}`}/>
  <Action disabled={busy||ready<=0} onClick={()=>void send(pending?.kind==='claim'?pending:{kind:'claim',operationId:crypto.randomUUID()})}>
   {ready>0?'Забрать рубины · '+ready:'Добыча продолжается'}</Action>
  <div className="row"><Icon name="red-diamond"/><div className="row-content"><strong>Обмен у корабельщика</strong>
   <small>{`${price} рубинов → 1 печать призыва`}</small></div>
   <Action disabled={busy||affordable<1} onClick={()=>void send(pending?.kind==='seal'&&pending.count===1?pending:{kind:'seal',count:1,operationId:crypto.randomUUID()})}>
    {affordable<1?`Нужно ${price} рубинов`:`Обменять · ${price} рубинов`}</Action>
  </div>
  {affordable>1&&<Action kind="secondary" disabled={busy} onClick={()=>void send(pending?.kind==='seal'&&pending.count===affordable?pending:{kind:'seal',count:affordable,operationId:crypto.randomUUID()})}>
   {`Обменять все · ${affordable} печ. за ${affordable*price} рубинов`}</Action>}
  {message&&<p role="status" className="hint">{message}</p>}
 </div></section>;
}
