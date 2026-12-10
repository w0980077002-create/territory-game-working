import {useEffect,useState,type ReactNode} from 'react';
import {cachedFounders,onFounders,type FoundersView} from '../community/founders';
import {Icon} from './Icon';
import './founders.css';

/** The last S$s FOUNDERS state the login reply brought; no request of its own. */
function useFounders(){
 const [view,setView]=useState(()=>cachedFounders());
 useEffect(()=>onFounders(setView),[]);
 return view;
}

/** Header line for players with red diamonds: the balance and the S$s FOUNDERS status; others keep the game title. */
export function FoundersLine({fallback}:{fallback:ReactNode}){
 const view=useFounders();
 if(!view?.founder)return fallback;
 return <span className="founders-line" aria-label={`S$s FOUNDERS · красных алмазов: ${view.red}`}>
  <Icon name="red-diamond"/><b>{view.red}</b><em>S$s FOUNDERS</em>
 </span>;
}

/** Hero card: red diamonds and status, always shown to a player who has them; also shown when the owner has opened
 * new support for this player. Nothing to buy here. */
export function FoundersCard(){
 const view:FoundersView|null=useFounders();
 if(!view)return null;
 return <section className="founders-card" aria-label="S$s FOUNDERS">
  <header>
   <Icon name="red-diamond"/>
   <div><strong>S$s FOUNDERS</strong><small>{`Красные алмазы · ${view.red}`}</small></div>
   {view.founder&&<em className="founders-badge">Основатель</em>}
  </header>
  <p className="founders-note">1 красный алмаз = 1 USDT подтверждённой поддержки студии S$s Interactive. Это непередаваемый знак поддержки без игровых преимуществ, без гарантии выкупа и финансовой доходности; не обменивается и не выводится.</p>
  {view.open&&<p className="founders-note founders-open">Владелец открыл для вас добровольную поддержку студии.</p>}
 </section>;
}
