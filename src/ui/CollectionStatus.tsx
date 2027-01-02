import {useEffect,useRef,useState} from 'react';
import {ReturnSummary} from './ReturnSummary';
import {lang} from '../i18n';
import copy from '../i18n/return-summary.json';
import {previewMine} from '../core/mine';
import {useGame} from '../core/store';

export function useCollectionClock(active=true){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{
  if(!active)return;
  const refresh=()=>setNow(Date.now());
  refresh();
  const interval=window.setInterval(refresh,250);
  document.addEventListener('visibilitychange',refresh);
  return()=>{
   clearInterval(interval);
   document.removeEventListener('visibilitychange',refresh);
  };
 },[active]);
 return now;
}

function countdown(ms:number){
 const seconds=Math.ceil(ms/1000);
 const parts=[Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60];
 return (parts[0]?parts:parts.slice(1)).map(part=>String(part).padStart(2,'0')).join(':');
}

export function CollectionStatus({title,waitMs,progress,readyText}:{
 title:string;waitMs:number;progress:number;readyText:string;
}){
 return <span className="collection-status">
  <span>{waitMs>0?<>{title} через <strong>{countdown(waitMs)}</strong></>:readyText}</span>
  <progress aria-label={title} value={progress} max={1}/>
 </span>;
}

/** `call`: the player came from the mine on the map, so the collect button takes the focus. */
export function MineCollection({compact=false,call=false}:{compact?:boolean;call?:boolean}){
 const lastAt=useGame(s=>s.p.mineAt),claim=useGame(s=>s.claim);
 const [show,setShow]=useState(false);
 const now=useCollectionClock(),mine=previewMine(lastAt,now),collect=useRef<HTMLButtonElement>(null);
 const calling=call&&mine.waitMs<=0;
 useEffect(()=>{if(calling)collect.current?.focus({preventScroll:true})},[calling]);
 const status=<CollectionStatus title="Следующий сбор" {...mine} readyText={`К сбору · ${mine.gold} золота · ${mine.chaosite} Хаосита`}/>;
 return <div className="mine-collection" data-call={calling||undefined}>
  {compact?<div>{status}</div>:<button type="button" className="mine-overview" onClick={()=>setShow(true)}>
   <span className="mine-summary">{copy[lang].open}</span>{status}
  </button>}
  {show&&<ReturnSummary now={now} close={()=>setShow(false)}/>}
  <button ref={collect} className="action" aria-label={compact?undefined:'Собрать добычу шахтёров'} disabled={mine.waitMs>0} onClick={()=>claim('mine')}>
   {compact&&mine.waitMs>0?'Копится':'Собрать'}
  </button>
 </div>;
}
