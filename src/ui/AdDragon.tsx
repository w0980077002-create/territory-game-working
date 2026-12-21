import {useEffect,useRef,useState} from 'react';
import {useGame} from '../core/store';
import {adReward} from '../core/adReward';
import {rewardText} from '../saga/rewards';
import {platform} from '../platform';
import {isolatedProfile} from '../core/profile';
import {adOutcomeText,adsAvailable,forgetAdsAvailability,watchRewardedAd} from '../community/ads';
import {communityEnabled} from '../community/client';
import {CardDialog} from './SagaUI';
import {DRAGON_EVERY_S,DRAGON_FLIGHT_MS,dragonClock,loadDragonActive,saveDragonActive} from '../core/dragonClock';
import {SAVE_KEY} from '../core/profile';
import dragonFrames from '../data/dragon-frames.json';
import {art} from '../data/catalog';
import './adDragon.css';


/** The reward dragon: one flight in two passes, left → right, mirrored while fully off screen, then right → left.
 * It answers a tap in both passes. With rewarded ads ready, the tap offers a voluntary view and the reward comes only from
 * Monetag's server-confirmed postback. Without them (ads switched off, not configured, outside Telegram) the tap opens a
 * short note that the gift is not available yet: nothing is granted and no ad is imitated. */
type Offer='checking'|'ready'|'closed';
const adsPossible=()=>communityEnabled&&platform().auth.signed();
const clockKey='vvr-dragon-active:'+SAVE_KEY;
export function AdDragon(){
 const [flight,setFlight]=useState(0);
 const [offer,setOffer]=useState<Offer>();
 const [ready,setReady]=useState<boolean>();
 const [busy,setBusy]=useState(false);
 const active=useRef(loadDragonActive(clockKey));
 const forceReady=useRef(false);
 const reduced=useGame(s=>!!s.p.reducedMotion)||(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
 useEffect(()=>{
  const tick=setInterval(()=>{
   const g=useGame.getState();
   const before=active.current;
   active.current=dragonClock(active.current,g.battle.running,!document.hidden,!!g.panel);
   if(active.current<DRAGON_EVERY_S){if(active.current!==before&&active.current%5===0)saveDragonActive(clockKey,active.current);return}
   active.current=0;
   saveDragonActive(clockKey,0);
   setFlight(n=>n+1);
  },1000);
  const keep=()=>{if(document.hidden)saveDragonActive(clockKey,active.current)};
  document.addEventListener('visibilitychange',keep);
  // Automated checks on isolated ?hero= profiles can call a flight at once; detail.tappable stands for "ads ready" so
  // the offer can be seen (the reward itself still needs Monetag's confirmation on the server).
  const test=(e:Event)=>{forceReady.current=!!(e as CustomEvent<{tappable?:boolean}>).detail?.tappable;setFlight(n=>n+1)};
  if(isolatedProfile)window.addEventListener('vvr:dragon-test',test);
  return ()=>{clearInterval(tick);document.removeEventListener('visibilitychange',keep);window.removeEventListener('vvr:dragon-test',test)};
 },[]);
 useEffect(()=>{
  if(!flight)return;
  let live=true;
  setReady(forceReady.current?true:adsPossible()?undefined:false);
  if(!forceReady.current&&adsPossible())void adsAvailable().then(r=>{if(live)setReady(r)});
  const end=setTimeout(()=>{if(live)setFlight(0)},DRAGON_FLIGHT_MS);
  return ()=>{live=false;clearTimeout(end)};
 },[flight]);
 function tap(){
  setFlight(0);
  if(ready!==undefined){setOffer(ready?'ready':'closed');return}
  setOffer('checking');
  void adsAvailable().then(r=>setOffer(o=>o==='checking'?(r?'ready':'closed'):o));
 }
 async function watch(){
  if(busy)return;setBusy(true);
  // Close our window first: a modal <dialog> sits in the top layer and makes the rest of the page inert, so the SDK's
  // ad layer under it could be neither watched nor closed and show() never settled — the game froze.
  setOffer(undefined);
  const notice=useGame.getState().notice;
  notice('Дракон показывает рекламу…');
  const r=await watchRewardedAd('dragon');
  forgetAdsAvailability();
  notice(r.status==='given'?'Дар дракона: '+r.given.join(' · '):adOutcomeText(r));
  setBusy(false);setOffer(undefined);
 }
 if(!dragonArtReady)return null;
 return <>
  {flight>0&&<div className="ad-dragon-lane" key={flight}>
   <button type="button" className={'ad-dragon'+(ready?' is-tappable':'')+(reduced?' is-static':'')}
    aria-label="Дракон с подарком" onClick={tap}>
    <span className="ad-dragon-face"><span className="ad-dragon-bob"><DragonArt/></span></span>
   </button>
  </div>}
  {offer==='ready'&&<CardDialog title="Дракон с подарком" onClose={()=>setOffer(undefined)} actions={<>
   <button type="button" className="action" disabled={busy} onClick={()=>void watch()}>{busy?'Проверяем просмотр…':'Смотреть рекламу'}</button>
   <button type="button" className="action secondary" onClick={()=>setOffer(undefined)}>Нет, спасибо</button></>}>
   <div className="ad-dragon-offer"><DragonArt still/><p>Посмотрите короткую рекламу по желанию — дракон оставит {rewardText(adReward(useGame.getState().p,'dragon',1))}. Без просмотра награды нет. До 2 даров дракона в сутки.</p></div>
  </CardDialog>}
  {(offer==='closed'||offer==='checking')&&<CardDialog title="Дракон с подарком" onClose={()=>setOffer(undefined)} actions={
   <button type="button" className="action secondary" onClick={()=>setOffer(undefined)}>Понятно</button>}>
   <div className="ad-dragon-offer"><DragonArt still/>
    <p>{offer==='checking'?'Дракон разворачивает свиток…':'Дракон пока бережёт подарок для героев. Дары дракона откроются позже — загляните, когда он пролетит снова.'}</p></div>
  </CardDialog>}
 </>;
}

/** Flight frames of the approved painted dragon (transparent WebP, right-facing side view), listed in
 * src/data/dragon-frames.json. The frames carry the wing beat; the flight path, bob and the off-screen mirror are
 * CSS. Every frame stays mounted, so the beat never waits for a decode. Without frames there is no dragon at all. */
const FRAMES=(dragonFrames as {fly:string[]}).fly;
export const dragonArtReady=FRAMES.length>=4;
const UNIQUE=[...new Set(FRAMES)];
function DragonArt({still=false}:{still?:boolean}){
 const [frame,setFrame]=useState(0);
 useEffect(()=>{if(still)return;const t=setInterval(()=>setFrame(f=>(f+1)%FRAMES.length),90);return ()=>clearInterval(t)},[still]);
 const shown=FRAMES[still?0:frame];
 return <span className="dragon-art">{UNIQUE.map(id=><img key={id} src={art('dragon/'+id)} alt="" draggable={false} hidden={id!==shown}/>)}</span>;
}
