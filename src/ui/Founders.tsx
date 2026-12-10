import {useEffect,useState,type ReactNode} from 'react';
import {cachedFounders,foundersInvoice,readFounders,refreshFoundersDaily,type FoundersState} from '../community/founders';
import {communityEnabled} from '../community/client';
import {tg} from '../core/telegram';
import {Icon} from './Icon';
import './founders.css';

/** Header line for players who supported the studio: red diamonds and the S$s FOUNDERS status; others keep the game title. */
export function FoundersLine({fallback}:{fallback:ReactNode}){
 const [line,setLine]=useState(()=>cachedFounders());
 useEffect(()=>{
  if(!communityEnabled||!tg()?.initData)return;
  const update=(e:Event)=>{const s=(e as CustomEvent<FoundersState>).detail;setLine({at:Date.now(),red:s.red,founder:s.founder})};
  window.addEventListener('vvr:founders',update);
  refreshFoundersDaily();
  return ()=>window.removeEventListener('vvr:founders',update);
 },[]);
 if(!line?.founder)return fallback;
 return <span className="founders-line" aria-label={`S$s FOUNDERS · красных алмазов: ${line.red}`}>
  <Icon name="red-diamond"/><b>{line.red}</b><em>S$s FOUNDERS</em>
 </span>;
}

/** Shop card: own red diamonds and status, and — only with the owner's permission — the support offer. */
export function FoundersCard(){
 const [state,setState]=useState<FoundersState>(),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=()=>readFounders().then(setState,()=>undefined);
 useEffect(()=>{void load()},[]);
 if(!state||(!state.founder&&!state.offer))return null;
 async function support(usdt:number){
  const open=tg()?.openInvoice;
  if(busy)return;
  if(!open){setMessage('Оплата Stars доступна в приложении Telegram');return}
  setBusy(true);setMessage('');
  try{
   const r=await foundersInvoice(usdt);
   if(r.status!=='ok'||!r.link){setBusy(false);setMessage('Предложение сейчас недоступно');void load();return}
   open(r.link,status=>{
    setBusy(false);
    if(status==='paid'){
     setMessage('Спасибо за поддержку! Красные алмазы будут начислены после подтверждения Telegram.');
     for(const delay of [1500,4000,9000])setTimeout(()=>void load(),delay);
    }else if(status==='failed')setMessage('Оплата не прошла');
   });
  }catch{setBusy(false);setMessage('Не удалось создать счёт · попробуйте ещё раз')}
 }
 return <section className="founders-card" aria-label="S$s FOUNDERS">
  <header>
   <Icon name="red-diamond"/>
   <div><strong>S$s FOUNDERS</strong><small>{`Красные алмазы · ${state.red}`}</small></div>
   {state.founder&&<em className="founders-badge">Основатель</em>}
  </header>
  {state.offer&&<>
   <p className="hint">Поддержите студию S$s Interactive. 1 красный алмаз = 1 USDT поддержки.</p>
   <div className="founders-tiers">{state.tiers.map(t=>
    <button type="button" key={t.usdt} className="shop-buy" disabled={busy} onClick={()=>void support(t.usdt)}
     aria-label={`Поддержать на ${t.usdt} USDT · ${t.stars} Stars`}><span>{t.usdt} USDT</span><b>⭐ {t.stars.toLocaleString('ru')}</b></button>)}</div>
  </>}
  <p className="hint founders-note">Красные алмазы не дают игровых преимуществ, не передаются, не обмениваются и не выводятся.</p>
  {message&&<p role="status">{message}</p>}
 </section>;
}
