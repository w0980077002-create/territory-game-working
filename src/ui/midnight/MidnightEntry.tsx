import {useEffect,useRef,useState} from 'react';
import {useGame} from '../../core/store';
import {art} from '../../data/catalog';
import {hudShown} from '../../core/newcomer';
import {chestReady,midnightGoal,midnightPaths,midnightState,midnightTitle,midnightVisible} from '../../saga/midnight';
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
 const state=midnightState(p),total=midnightPaths.reduce((sum,path)=>sum+(state.done[path]??0),0);
 const seen=useRef(total),[shot,setShot]=useState(0);
 useEffect(()=>{void syncMidnightClock()},[]);
 useEffect(()=>{
  const before=seen.current;seen.current=total;
  if(total<=before||phase!=='live'||!state.path)return;
  const done=state.done[state.path]??0,goal=midnightGoal(state.path);
  if(!p.reducedMotion)setShot(n=>n+1);
  // Ordinary steps are shown by the counter and the sky: the loot message of the same victory must stay readable.
  if(done>=goal)notice(w.chestReady);
 },[total,phase,state.path,state.done,p.reducedMotion,notice]);
 // The first fights of a newcomer stay free of extra buttons (see core/newcomer).
 if(!midnightVisible(p,phase)||!hudShown(p,'treasure'))return null;
 const ready=!!chestReady(p),path=state.path;
 return <>
  <FireworksCanvas shot={shot} count={ready?8:4} width={576} height={320} className="midnight-sky"/>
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
