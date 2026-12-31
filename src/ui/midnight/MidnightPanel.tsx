import {useState} from 'react';
import type {Player} from '../../core/types';
import {useGame} from '../../core/store';
import {art} from '../../data/catalog';
import {FINALE,LEGEND,chestReady,gooseHat,gooseHatEarned,midnightDay,midnightSteps,midnightTitles,stepDone,stepGoal,stepsDone,toggleGooseHat,type MidnightStep,chooseMidnight,midnightDone,midnightGoal,midnightOpen,midnightPaths,midnightState,midnightWindow,openMidnightChest,wearMidnight,type MidnightPath} from '../../saga/midnight';
import {lang} from '../../i18n';
import copy from '../../i18n/midnight-2027.json';
import {platform} from '../../platform';
import {Icon} from '../Icon';
import {FireworksCanvas} from './FireworksCanvas';
import {useMidnightClock} from './useMidnight';
import './midnight.css';

const w=copy[lang],icons:Record<MidnightPath,string>={defender:'shield',seeker:'map',hero:'axes'};
function timeLeft(ms:number){
 const minutes=Math.max(0,Math.ceil(ms/60_000)),days=Math.floor(minutes/1440),hours=Math.floor(minutes/60)%24;
 return days?`${days} ${w.d} ${hours} ${w.h}`:hours?`${hours} ${w.h} ${minutes%60} ${w.m}`:`${minutes} ${w.m}`;
}
/** Lamps along a hanging wire: one per victory or find. */
function Garland({done,goal}:{done:number;goal:number}){
 const at=(i:number)=>{const t=(i+.5)/goal;return {x:t*100,y:16+22*(1-(2*t-1)**2)}};
 return <div className="midnight-garland" role="img" aria-label={`${done}/${goal}`}>
  <svg viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 14Q50 62 100 14" fill="none" stroke="#2f6b45" strokeWidth="2.4" vectorEffect="non-scaling-stroke"/></svg>
  {Array.from({length:goal},(_,i)=><i key={i} data-lit={i<done||undefined} style={{left:at(i).x+'%',top:at(i).y,'--lamp':['#ffd84d','#ff5d4d','#62e6ff','#ff83e2','#86f57f'][i%5]} as React.CSSProperties}/>)}
 </div>;
}
export type MidnightGo=MidnightPath|'finale';
/** Seven fires on one road: a tap on a fire shows its stage. A stage that is not open yet says when it opens. */
function Road({p,now,onGo}:{p:Player;now:number;onGo:(go:MidnightGo)=>void}){
 const day=midnightDay(now),state=midnightState(p),first=midnightSteps.find(step=>step<=day&&!stepDone(p,step))??Math.max(1,day) as MidnightStep;
 const [picked,setPicked]=useState<MidnightStep>(),step=picked??first,open=step<=day,finished=stepDone(p,step),done=state.steps[step]??0,goal=stepGoal(step);
 const go=():[MidnightGo,string]|undefined=>step===3?undefined:step===FINALE?['finale',w.stepFinale]:step===2?['seeker',w.stepRoad]:step===5?['seeker',w.stepFight]:['defender',w.stepFight];
 const action=go();
 return <section className="midnight-road"><h3>{w.road}</h3><p>{w.roadHint}</p>
  <div className="midnight-fires">{midnightSteps.map(n=><button key={n} type="button" data-lit={stepDone(p,n)||undefined} data-closed={n>day&&!stepDone(p,n)||undefined} aria-pressed={n===step}
   aria-label={`${n}. ${w[`s${n}`]}`} onClick={()=>setPicked(n)}><i aria-hidden="true"/><b aria-hidden="true">{n}</b></button>)}</div>
  <article data-done={finished||undefined}><h4>{step}. {w[`s${step}`]}</h4><p>{w[`s${step}t`]}</p>
   {finished?<b className="midnight-ok">✓ {w.doneMark}</b>
    :!open?<strong className="midnight-wait">{w.opensIn} {timeLeft(midnightWindow.start+(step-1)*86_400_000-now)}</strong>
    :action?<button type="button" className="action" onClick={()=>onGo(action[0])}>{action[1]}{goal>1&&` · ${done}/${goal}`}</button>:null}
   {finished&&step===FINALE&&open&&<button type="button" className="action secondary" onClick={()=>onGo('finale')}>{w.again}</button>}
  </article>
 </section>;
}
export function MidnightPanel({p,onGo,onShare}:{p:Player;onGo:(go:MidnightGo)=>void;onShare?:(text:string)=>void}){
 const {now,phase}=useMidnightClock(1000),mutate=useGame(s=>s.mutate),notice=useGame(s=>s.notice);
 const [shot,setShot]=useState(0),[opened,setOpened]=useState<MidnightPath|null>(null);
 const state=midnightState(p),chest=chestReady(p),live=phase==='live',titles=midnightTitles(p),legend=titles.includes(LEGEND),hat=gooseHatEarned(p);
 const save=(change:(draft:Player)=>boolean)=>{
  if(mutate(change,true)){platform().lifecycle.haptic(true);return true}
  if(useGame.getState().storageError)notice(w.saveFailed);
  return false;
 };
 const openChest=(path:MidnightPath)=>{if(save(draft=>openMidnightChest(draft,path))){setOpened(path);if(!p.reducedMotion)setShot(n=>n+1)}};
 return <div className="midnight-panel" data-motion={p.reducedMotion?'reduced':undefined}>
  <section className="midnight-hero">
   <span className="midnight-snow" aria-hidden="true"/>
   <img src={art('snow_troll')} alt="" draggable={false}/>
   <div><h3>{w.title}</h3><strong>{live?`${w.left}: ${timeLeft(midnightWindow.end-now)}`:phase==='over'?chest?w.over:w.archive:w.soon}</strong></div>
   <FireworksCanvas shot={shot} count={9} className="midnight-sky"/>
  </section>
  {legend?<section className="midnight-epilogue"><h3>{w.epilogue}</h3><p>{w.epilogueText}</p><b className="midnight-plate">❄ {w.t_legend} ❄</b>
    {onShare&&<button type="button" className="action" onClick={()=>onShare(w.shareText)}>{w.share}</button>}</section>
   :<p className="midnight-story">{w.story}</p>}
  {phase==='over'&&<section className="midnight-archive"><h3>{w.archive}</h3><p>{w.fires}: <b>{stepsDone(p)}/7</b></p><p>{w.titlesCount}: <b>{titles.length}/4</b></p></section>}
  {opened?<section className="midnight-chest is-open" role="status"><h3>{w.got}</h3><b className="midnight-plate">❄ {w[`t_${opened}`]} ❄</b><p>{w.gotText}</p></section>
   :chest&&<section className="midnight-chest"><img src={art('shop/chest-treasury')} alt="" draggable={false}/><div><h3>{w.chestReady}</h3><p>{w.chestInside}</p></div>
    <button type="button" className="action" onClick={()=>openChest(chest)}>{w.open}</button></section>}
  {live&&<Road p={p} now={now} onGo={onGo}/>}
  {live&&<><header className="midnight-choose"><h3>{w.choose}</h3><small>{w.chooseHint}</small></header>
  <div className="midnight-paths">{midnightPaths.map(path=>{
   const open=midnightOpen(path),done=state.done[path]??0,goal=midnightGoal(path),finished=midnightDone(p,path),active=state.path===path;
   return <article key={path} data-active={active&&!finished||undefined} data-done={finished||undefined} data-locked={!open||undefined}>
    <Icon name={icons[path]}/>
    <div><h4>{w[path]}</h4><p>{w[`${path}Task`]}</p>
     {open?(active||done>0)&&<>{goal>1&&<Garland done={done} goal={goal}/>}{active&&!finished&&<small>{w[`${path}Now`]}</small>}</>:<small>{w.locked}</small>}
     <span className="midnight-prize"><Icon name="medal"/>{w[`t_${path}`]}</span></div>
    {open&&(finished?<><b className="midnight-ok">✓ {w.doneMark}</b>{path==='hero'&&active&&<button type="button" className="action secondary" onClick={()=>onGo(path)}>{w.again}</button>}</>
     :active?<button type="button" className="action" onClick={()=>onGo(path)}>{path==='hero'?w.heroGo:`${path==='seeker'?w.goSeeker:w.go} · ${done}/${goal}`}</button>
     :<button type="button" className="action secondary" onClick={()=>save(draft=>chooseMidnight(draft,path))}>{w.take}</button>)}
   </article>;
  })}</div></>}
  {(live||hat)&&<section className="midnight-hat" data-closed={!hat||undefined}><img src={art('goose_new_year')} alt="" draggable={false}/><div><h4>{hat?w.hat:w.hatWait}</h4><p>{w.hatHint}</p>
   {hat&&<button type="button" className="action secondary" aria-pressed={gooseHat(p)} onClick={()=>save(toggleGooseHat)}>{gooseHat(p)?w.hatOff:w.hatOn}</button>}</div></section>}
  {titles.length>0&&<section className="midnight-titles"><h3>{w.titles}</h3>
   {titles.map(path=><div key={path}><b>❄ {w[`t_${path}`]}</b><button type="button" className="action secondary" aria-pressed={state.wear===path}
    onClick={()=>save(draft=>wearMidnight(draft,state.wear===path?undefined:path))}>{state.wear===path?w.worn:w.wear}</button></div>)}
   <small>{w.wearHint}</small></section>}
 </div>;
}
