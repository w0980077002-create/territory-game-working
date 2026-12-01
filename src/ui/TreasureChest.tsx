import {useEffect,useState} from 'react';
import {useGame} from '../core/store';
import {dailyCalendar} from '../saga/events';
import {art} from '../data/catalog';
import {DailyRewards} from './EventRewards';
import {ShopBundles} from './ShopBundles';
import './treasureChest.css';

const DAY=86_400_000;
/** Real time left until 00:00 UTC, when the free daily gift and the Shop's daily offers renew. Never reset or faked. */
export const untilUtcMidnight=(now=Date.now())=>DAY-now%DAY;
export function clock(ms:number,seconds=true){
 const s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s/60)%60,sec=s%60,p=(n:number)=>String(n).padStart(2,'0');
 return seconds?`${p(h)}:${p(m)}:${p(sec)}`:`${p(h)}:${p(m)}`;
}
function useCountdown(){
 const [left,setLeft]=useState(()=>untilUtcMidnight());
 useEffect(()=>{const id=setInterval(()=>setLeft(untilUtcMidnight()),1000);return ()=>clearInterval(id)},[]);
 return left;
}

/** The treasure chest on the main screen: opens the chest showcase. */
export function TreasureChestButton(){
 // Narrow selections: the button redraws on these two flags and the one-second timer, not on every battle tick.
 const open=useGame(s=>s.open),reduced=useGame(s=>!!s.p.reducedMotion);
 const giftReady=useGame(s=>!dailyCalendar(s.p).find(d=>d.current)?.claimed);
 const left=useCountdown();
 return <button type="button" className={'treasure-chest'+(reduced?' is-static':'')} onClick={()=>open('treasure')}
  aria-label={`Сундук сокровищ · обновление через ${clock(left)}${giftReady?' · подарок дня ждёт':''}`} aria-haspopup="dialog">
  <span className="treasure-chest-glow" aria-hidden="true"/>
  <img src={art('shop/chest-treasury')} alt="" draggable={false}/>
  <span className="treasure-chest-sparks" aria-hidden="true"><i/><i/><i/></span>
  {giftReady&&<b className="treasure-chest-badge" aria-hidden="true">!</b>}
  <time className="treasure-chest-timer" aria-hidden="true">{clock(left)}</time>
 </button>;
}

/** The chest showcase: today's free gift and the Shop's current offers (the same goods, prices and purchase path). */
export function TreasureChestPanel(){
 const p=useGame(s=>s.p),open=useGame(s=>s.open);
 const left=useCountdown();
 return <div className="treasure-panel">
  <p className="treasure-renew"><span>Обновление подарка и даров дня</span><b>через {clock(left)}</b><small>в 00:00 UTC</small></p>
  <DailyRewards p={p}/>
  <section className="stars-store treasure-offers" aria-label="Telegram Stars">
   <h3 className="treasure-offers-title">Выгодные предложения Лавки</h3>
   <ShopBundles tab="special"/>
  </section>
  <button type="button" className="action secondary" onClick={()=>open('shop')}>Вся Лавка</button>
 </div>;
}
