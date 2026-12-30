import {useUtcDay} from './useUtcDay';
import {lairRules} from '../saga/lair';
import {useEffect,useState} from 'react';
import type {Player} from '../core/types';
import {useGame} from '../core/store';
import {SAVE_KEY,isolatedProfile} from '../core/profile';
import {count} from '../saga/save';
import {lang} from '../i18n';
import copy from '../i18n/expedition-preview.json';
import {restartLeg,needsRestart,canStartExpedition,chooseExpeditionEnding,expeditionProgress,finishExpedition,parseExpedition,startExpedition,type Expedition,type Choice,type Route} from '../saga/expeditionPreview';
import {CardDialog} from './SagaUI';
import {Icon} from './Icon';

const daily=import.meta.env.VITE_VVR_EXPEDITIONS==='1'&&!import.meta.env.VITE_PLATFORM&&!isolatedProfile;
export const expeditionPreviewEnabled=daily||import.meta.env.DEV&&typeof window!=='undefined'&&
 ['localhost','127.0.0.1','[::1]'].includes(window.location.hostname)&&new URLSearchParams(window.location.search).get('testProfile')==='expedition'&&
 !new URLSearchParams(window.location.search).has('hero');
const key=SAVE_KEY+(daily?':expedition-v1':':expedition-preview-v1');
const read=()=>{try{return localStorage.getItem(key)}catch{return undefined}};
export function ExpeditionPreview({p,onClose}:{p:Player;onClose:()=>void}){
 const [snapshot,setSnapshot]=useState(read),[error,setError]=useState(false),w=copy[lang],day=useUtcDay();
 const s=parseExpedition(snapshot??null),broken=snapshot!==null&&!s;
 useEffect(()=>{
  const refresh=(event:StorageEvent)=>{if(event.key===key||event.key===null)setSnapshot(read())};
  window.addEventListener('storage',refresh);
  return ()=>window.removeEventListener('storage',refresh);
 },[]);
 const counters={campaign:count(p,'win:campaign'),bosses:p.bosses,dungeon:count(p,'win:dungeon')};
 const locks=(()=>{try{return navigator.locks}catch{return undefined}})();
 if(typeof locks?.request!=='function')return <CardDialog className="game-detail" title={w.title} onClose={onClose}>
  <p role="alert" data-expedition-unavailable>{w.unsupported}</p>
  <button className="action" data-expedition-campaign onClick={()=>useGame.getState().open('adventure')}>{w.campaign}</button>
 </CardDialog>;
 const next=(state:Expedition|null,clear=false)=>{
  if(!state&&!clear)return;
  const write=()=>{
   const raw=localStorage.getItem(key);
   if(raw!==snapshot||useGame.getState().p!==p){
    setSnapshot(raw);setError(true);return;
   }
   if(clear)localStorage.removeItem(key);
   else localStorage.setItem(key,JSON.stringify(state));
   setSnapshot(clear?null:JSON.stringify(state));setError(false);
  };
  // Serialize choices across same-origin tabs. Refuse an unsafe write when unsupported.
  try{void locks.request(key,write).catch(()=>setError(true))}catch{setError(true)}
 };
 const start=(route:Route)=>next(startExpedition(s,route,counters,day));
 const choice=(path:Choice)=>{if(s)next(chooseExpeditionEnding(s,path,counters))};
 const goal=s&&expeditionProgress(s,counters);
 const newRoute=canStartExpedition(s,day);
 const leg=goal&&'lairLeft' in goal?goal:null;
 const needsLair=leg?.lairLeft===1&&leg.campaignLeft===0;
 const pending=p.rewardOffer&&!p.rewardOffer.resolved?p.rewardOffer.itemId:null;
 const goBattle=()=>{
  const g=useGame.getState();
  if(pending)g.select(pending);
  else g.open(needsLair?'lair':'adventure');
 };
 const cost=w.cost+' '+lairRules.entry;
 return <CardDialog className="game-detail" title={w.title} onClose={onClose}>
  <div className="bonus-card"><b>{w.preview}</b><small>{w.noSave}</small></div>
  {snapshot===undefined?<button className="action" onClick={()=>setSnapshot(read())}>{w.retry}</button>
  :broken?<><p>{w.broken}</p><button className="action" data-expedition-clear onClick={()=>next(null,true)}>{w.clear}</button></>
  :s&&needsRestart(s,counters)?<><p>{w.restored}</p><button className="action" data-expedition-restart onClick={()=>next(restartLeg(s,counters,day))}>{w.restart}</button></>
  :newRoute?<><p>{s?w.newDay:w.intro}</p><div className="game-actions">
   <button type="button" className="action" data-expedition-route="forest" onClick={()=>start('forest')}>{w.forest}</button>
   <button type="button" className="action secondary" data-expedition-route="bridge" onClick={()=>start('bridge')}>{w.bridge}</button>
  </div><p><Icon name="map"/> {w.forestDetail}</p><p><Icon name="shield"/> {w.bridgeDetail} {cost}</p></>
  :s?.finished?<><div data-expedition-phase="done" className="bonus-card"><b>{s.choice==='escort'?w.doneEscort:w.doneScout}</b><small>{w.returnTomorrow}</small></div></>
  :s&&goal&&<div data-expedition-phase={s.choice?'return':'outbound'}>
   <div className="bonus-card"><b>{s.route==='forest'?w.forest:w.bridge}{s.choice?' · '+(s.choice==='escort'?w.escort:w.scout):''}</b>
    <span>{leg?w.progress:goal.key==='campaign'?w.campaign:w.bosses} · {goal.value}/{goal.target}</span>
    <progress className="game-progress" value={goal.value} max={goal.target}/><small>{w.resume}</small>
    {leg&&!goal.ready&&<><small>{w.left} · {w.campaign} {leg.campaignLeft} · {w.lair} {leg.lairLeft}</small>
     {leg.lairLeft===1&&<small>{w.trophy} {p.lairAttempt?w.paid:cost}</small>}</>}</div>
   {goal.ready&&!s.choice?<><p>{s.route==='forest'?w.forestScene:w.bridgeScene}</p><p>{w.next}</p><div className="game-actions">
    <button type="button" className="action" data-expedition-choice="escort" onClick={()=>choice('escort')}>{w.escort}</button>
    <button type="button" className="action secondary" data-expedition-choice="scout" onClick={()=>choice('scout')}>{w.scout}</button>
   </div><p>{w.escortDetail}</p><p>{w.scoutDetail} {cost}</p></>
   :goal.ready?<button type="button" className="action" data-expedition-finish onClick={()=>next(finishExpedition(s,counters,day))}>{w.finish}</button>
   :<button type="button" className="action" data-expedition-battle onClick={goBattle}>{pending?w.resolve:needsLair?w.lair:w.battle}</button>}
  </div>}
  {s&&!s.finished&&day>s.day&&<button className="action secondary" data-expedition-new onClick={()=>next(null,true)}>{w.replace}</button>}
  {s&&day<s.day&&<p role="alert">{w.clock}</p>}
  {error&&<p role="alert">{w.error}</p>}
 </CardDialog>
}
