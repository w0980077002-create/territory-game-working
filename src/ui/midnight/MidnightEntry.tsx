import {useEffect,useRef,useState} from 'react';
import {useGame} from '../../core/store';
import {art} from '../../data/catalog';
import {hudShown} from '../../core/newcomer';
import {midnightTitles,stepsDone,chestReady,midnightGoal,midnightState,midnightTitle,midnightVisible} from '../../saga/midnight';
import {syncMidnightClock} from '../../saga/midnightClock';
import {lang} from '../../i18n';
import copy from '../../i18n/midnight-2027.json';
import {FireworksCanvas} from './FireworksCanvas';
import {useMidnightClock} from './useMidnight';
import './midnight.css';

const w=copy[lang];
export const midnightName=w.window;
/** The holiday card on the main screen, in the empty place between the treasure chest and the Arena. */
export function MidnightEntry(){
 const p=useGame(s=>s.p),open=useGame(s=>s.open),notice=useGame(s=>s.notice),{phase}=useMidnightClock(),chase=useGame(s=>s.battle.mode==='yule');
 const state=midnightState(p),total=[...Object.values(state.done),...Object.values(state.steps)].reduce((sum,n)=>sum+n,0),won=!!state.steps[7];
 const ready=!!chestReady(p),seen=useRef(total),waited=useRef(ready),[shot,setShot]=useState(0);
 useEffect(()=>{void syncMidnightClock()},[]);
 useEffect(()=>{
  const before=seen.current,news=ready&&!waited.current;seen.current=total;waited.current=ready;
  if(total<=before||phase!=='live')return;
  if(!p.reducedMotion)setShot(n=>n+1);
  // Ordinary steps are shown by the counter and the sky: the loot message of the same victory must stay readable.
  if(news)notice(w.chestReady);
 },[total,phase,ready,p.reducedMotion,notice]);
 // The first fights of a newcomer stay free of extra buttons (see core/newcomer).
 if(!midnightVisible(p,phase)||!hudShown(p,'treasure'))return null;
 const path=state.path;
 return <>
  <FireworksCanvas shot={shot} count={won&&chase?14:ready?8:4} width={576} height={320} className="midnight-sky"/>
  {/* The Troll himself is on the stage: his card steps aside. */}
  {!chase&&<button type="button" className={'midnight-entry'+(p.reducedMotion?' is-static':'')} onClick={()=>open('midnight')} aria-haspopup="dialog"
   aria-label={w.card+(ready?' · '+w.chestReady:path?` · ${state.done[path]??0}/${midnightGoal(path)}`:'')}>
   <span className="midnight-glow" aria-hidden="true"/>
   <img src={art('snow_troll')} alt="" draggable={false}/>
   {(ready||!path)&&<b className="midnight-badge" aria-hidden="true">!</b>}
   <span className="midnight-label" aria-hidden="true">{w.card}</span>
   {path&&<span className="midnight-count" key={total} aria-hidden="true">{state.done[path]??0}/{midnightGoal(path)}</span>}
  </button>}
 </>;
}
/** The worn keepsake title: its own line under the name, so a Founder's title keeps its place. */
export function MidnightTitle(){
 const wear=useGame(s=>midnightTitle(s.p));
 return wear?<span className="midnight-title">❄ {w[`t_${wear}`]}</span>:null;
}
/** After the holiday the results stay in the Collection of those who took part. */
export function MidnightArchive(){
 const p=useGame(s=>s.p),open=useGame(s=>s.open),fires=stepsDone(p),titles=midnightTitles(p).length;
 if(!fires&&!titles)return null;
 return <button type="button" className="midnight-archive-link" onClick={()=>open('midnight')}><img src={art('snow_troll')} alt="" draggable={false}/><span><b>{w.window}</b><small>{w.fires}: {fires}/7 · {w.titlesCount}: {titles}/4</small></span></button>;
}
