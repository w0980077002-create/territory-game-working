import {useEffect,useState,type ReactNode} from 'react';
import {cachedFirst1000,cachedFounders,onFirst1000,onFounders,type FoundersView} from '../community/founders';
import {Icon} from './Icon';
import './founders.css';

/** The last S$s FOUNDERS state the login reply brought; no request of its own. */
function useFounders(){
 const [view,setView]=useState(()=>cachedFounders());
 useEffect(()=>onFounders(setView),[]);
 return view;
}

/** FOUNDERS 1000 state from the login reply; null while the campaign is closed. */
export function useFirst1000(){
 const [view,setView]=useState(()=>cachedFirst1000());
 useEffect(()=>onFirst1000(setView),[]);
 return view;
}

/** Header title for the first 1000 Founders (cosmetic only); others keep the fallback. */
export function FounderTitle({fallback}:{fallback:ReactNode}){
 const view=useFirst1000();
 if(!view?.founder)return fallback;
 return <span className="founder-title" aria-label="Звание: Основатель"><i aria-hidden="true">ᚠ</i><b>Основатель</b></span>;
}

/** Hero panel: the title (if earned) and the public counter of verified Founders. No reward beyond the title. */
export function First1000Card(){
 const view=useFirst1000();
 if(!view)return null;
 const full=view.count>=view.limit;
 return <section className={`first1000-card${view.founder?' is-founder':''}`} aria-label="FOUNDERS 1000">
  <header>
   <span className="first1000-seal" aria-hidden="true">ᚠ</span>
   <div><strong>FOUNDERS 1000</strong><small>{`Основателей · ${view.count} / ${view.limit}`}</small>
    {view.founder&&<em className="founder-title-badge">Основатель</em>}</div>
  </header>
  <div className="first1000-bar" role="progressbar" aria-label="Основателей" aria-valuemin={0} aria-valuemax={view.limit} aria-valuenow={view.count}>
   <i style={{width:`${Math.min(100,view.count/view.limit*100)}%`}}/>
  </div>
  <p className="first1000-note">{view.founder?'Вы среди первых 1000 подтверждённых игроков. Звание навсегда закреплено за вашим аккаунтом.'
   :full?'Все 1000 мест Основателей заняты.'
   :'Победите первого босса кампании или участвуйте в завершённом бою с мировым боссом. Первые 1000 игроков, подтвердивших условие на сервере, получают звание. После первого босса кампании оно обновится без нового входа, если сервер доступен.'}</p>
  <p className="first1000-note">Только звание: без ресурсов, усилений и влияния на силу героя.</p>
 </section>;
}

/** Brotherhood invite screen: the same public counter. Inviting is voluntary and brings no extra reward. */
export function First1000Invite(){
 const view=useFirst1000();
 if(!view||view.count>=view.limit)return null;
 return <p className="first1000-invite"><b>FOUNDERS 1000</b>{' · '}{`Основателей ${view.count} / ${view.limit}. Друзья, которые придут сейчас, тоже могут успеть войти в первую тысячу.`}</p>;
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
   <div><strong>S$s FOUNDERS</strong><small>{`Красные алмазы · ${view.red}`}</small>
    {view.founder&&<em className="founders-badge">Покровитель студии</em>}</div>
  </header>
  <p className="founders-note">1 красный алмаз = 1 USDT подтверждённой поддержки студии S$s Interactive. Это непередаваемый знак поддержки без игровых преимуществ, без гарантии выкупа и финансовой доходности; не обменивается и не выводится.</p>
  {view.open&&<p className="founders-note founders-open">Владелец открыл для вас добровольную поддержку студии.</p>}
 </section>;
}
