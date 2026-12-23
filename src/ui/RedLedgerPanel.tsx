import {useEffect,useState} from 'react';
import {communityEnabled,requestRedLedger} from '../community/client';
import {applyRedReceipt,RED_CATALOG,redFleet,redText,type RedSku} from '../core/redLedger';
import type {Ship} from '../core/shipyard';
import {useGame} from '../core/store';
import {platform} from '../platform';
import {Action} from './SagaUI';

type State={status:string;minimum?:string;available?:string;held?:string;requestsOpen?:boolean;walletVerified?:boolean;
 requests?:{id:string;units:string;status:string}[]};
type Report={status:string;nominal?:number;factor?:number|null;estimate?:number};
const names:Record<RedSku,string>={'region-supplies':'Припасы региона','blacksmith-coins':'Казна кузнеца','relic-shards':'Осколки реликвий',
 'summon-seal':'Печать призыва','squad-rations':'Жалованье призывателя'};
const statusNames:Record<string,string>={requested:'на проверке',reviewed:'одобрена',rejected:'отклонена',paid:'выплачена'};
const opKey='vvr-red-spend';

/** Shown only once the owner opens the backed ledger; until then the Shipyard keeps the test red only. */
export function RedLedgerPanel({ships}:{ships:readonly Ship[]}){
 const [state,setState]=useState<State>(),[report,setReport]=useState<Report>(),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const fleet=JSON.stringify(redFleet(ships));
 async function load(){
  const next=await requestRedLedger<State>({kind:'state'});
  setState(next);
  if(next.status==='ok')setReport(await requestRedLedger<Report>({kind:'report',fleet:JSON.parse(fleet)}));
 }
 useEffect(()=>{
  if(!communityEnabled||!platform().auth.signed())return;
  load().catch(()=>setState(undefined));
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[fleet]);
 if(state?.status!=='ok')return null;
 const available=Number(state.available??0),minimum=Number(state.minimum??50000);
 async function spend(sku:RedSku){
  if(busy)return;
  let pending:{sku:string;operation:string}|null=null;
  try{pending=JSON.parse(sessionStorage.getItem(opKey)??'null')}catch{/* fresh */}
  const order=pending?.sku===sku?pending:{sku,operation:crypto.randomUUID()};
  try{sessionStorage.setItem(opKey,JSON.stringify(order))}catch{/* retry in this dialog */}
  setBusy(true);setMessage('');
  try{
   const r=await requestRedLedger<{status:string;operation?:string;sku?:string}>({kind:'spend',operation:order.operation,sku});
   if(r.status==='ok'&&r.operation){useGame.getState().mutate(p=>{applyRedReceipt(p,r.operation!,sku)});setMessage('Получено: '+names[sku]);}
   else setMessage(r.status==='insufficient'?'Недостаточно красных':'Покупка временно недоступна');
   try{sessionStorage.removeItem(opKey)}catch{/* nothing */}
   await load();
  }catch{setMessage('Не удалось подтвердить покупку · попробуйте ещё раз')}finally{setBusy(false)}
 }
 async function withdraw(){
  if(busy)return;
  setBusy(true);setMessage('');
  try{
   const r=await requestRedLedger<{status:string}>({kind:'request',operation:crypto.randomUUID(),units:String(available)});
   setMessage(r.status==='ok'?'Заявка принята · проверка до 14 дней':r.status==='verified_wallet_required'?'Подключите TON-кошелёк в Лавке → Донат':'Заявка сейчас недоступна');
   await load();
  }catch{setMessage('Не удалось отправить заявку')}finally{setBusy(false)}
 }
 return <section className="naval-panel" aria-label="Обеспеченные красные алмазы"><div className="naval-card red-ledger">
  <h4>Обеспеченные красные · {redText(available)}</h4>
  {report?.nominal!==undefined&&<p className="naval-reward">Доля флота {redText(report.nominal)}/сут{report.factor!=null?` · вчера ×${Number(report.factor).toFixed(2)} ≈ ${redText(report.estimate??0)}`:''}</p>}
  <p className="hint">1 красный = 1 USDT. Раздача зависит от фонда и числа участников и не гарантируется.</p>
  <div className="red-shop">{RED_CATALOG.map(item=><button type="button" key={item.sku} disabled={busy||available<item.units}
   onClick={()=>void spend(item.sku)}>{names[item.sku]} · {redText(item.units)}</button>)}</div>
  {state.requestsOpen&&<Action disabled={busy||available<minimum||!state.walletVerified} onClick={()=>void withdraw()}>
   {available<minimum?`Вывод от ${redText(minimum)} USDT`:`Вывести ${redText(available)} USDT`}</Action>}
  {state.requests?.slice(0,3).map(r=><p key={r.id} className="hint">Заявка {redText(r.units)} · {statusNames[r.status]??r.status}</p>)}
  {message&&<p role="status">{message}</p>}
 </div></section>;
}
