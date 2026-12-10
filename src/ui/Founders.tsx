import {useEffect,useState,type ReactNode} from 'react';
import {cachedFounders,readFounders,type FoundersState} from '../community/founders';
import {communityEnabled} from '../community/client';
import {tg} from '../core/telegram';
import {Icon} from './Icon';
import './founders.css';

/** Header line for players the owner marked as S$s FOUNDERS: red diamonds and the status; others keep the game title.
 * Drawn from what the hero card last loaded, so starting the game sends no extra request. */
export function FoundersLine({fallback}:{fallback:ReactNode}){
 const [line,setLine]=useState(()=>cachedFounders());
 useEffect(()=>{
  const update=(e:Event)=>{const s=(e as CustomEvent<FoundersState>).detail;setLine(s.visible?{at:Date.now(),red:s.red??'0',founder:!!s.founder}:null)};
  window.addEventListener('vvr:founders',update);
  return ()=>window.removeEventListener('vvr:founders',update);
 },[]);
 if(!line?.founder)return fallback;
 return <span className="founders-line" aria-label={`S$s FOUNDERS · красных алмазов: ${line.red}`}>
  <Icon name="red-diamond"/><b>{line.red}</b><em>S$s FOUNDERS</em>
 </span>;
}

/** Hero card: own red diamonds and status. Shown only when the owner has switched it on for this player. No purchases. */
export function FoundersCard(){
 const [state,setState]=useState<FoundersState>();
 useEffect(()=>{if(communityEnabled&&tg()?.initData)void readFounders().then(setState,()=>undefined)},[]);
 if(!state?.visible)return null;
 return <section className="founders-card" aria-label="S$s FOUNDERS">
  <header>
   <Icon name="red-diamond"/>
   <div><strong>S$s FOUNDERS</strong><small>{`Красные алмазы · ${state.red??'0'}`}</small></div>
   {state.founder&&<em className="founders-badge">Основатель</em>}
  </header>
  <p className="founders-note">1 красный алмаз = 1 USDT подтверждённой поддержки студии S$s Interactive. Красные алмазы не дают игровых преимуществ, не передаются, не обмениваются и не выводятся.</p>
 </section>;
}
