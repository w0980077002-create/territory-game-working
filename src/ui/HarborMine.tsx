import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {useGame} from '../core/store';
import atlas from '../data/harbor-mine.json';
import {collectedHaul,type MineLife} from './harborLife';
import {lang} from '../i18n';
import copy from '../i18n/harbor-life.json';
import {Icon} from './Icon';
import './harborMine.css';

type Part=keyof typeof atlas.parts;
/** harbor.webp is 1086×1448; atlas sprites are drawn at twice that scale. Places are painting pixels: centre of the base. */
const PAINTING={w:1086,h:1448,scale:2};
function place(part:Part,x:number,y:number,{frames=1,size=1}:{frames?:number;size?:number}={}):CSSProperties{
 const [left,top,width,height]=atlas.parts[part],[W,H]=atlas.size,w=width/frames;
 const at=(frame:number)=>(left+frame*w)/(W-w)*100;
 return {
  left:x/PAINTING.w*100+'%',top:y/PAINTING.h*100+'%',
  width:w/PAINTING.scale*size/PAINTING.w*100+'%',height:height/PAINTING.scale*size/PAINTING.h*100+'%',
  backgroundSize:W/w*100+'% '+H/height*100+'%',backgroundPosition:at(0)+'% '+top/(H-height)*100+'%',
  '--at':at(0)+'%','--frame':(at(1)-at(0))+'%','--end':at(frames)+'%',
 } as CSSProperties;
}
const Sprite=({part,x,y,className='',...rest}:{part:Part;x:number;y:number;className?:string;frames?:number;size?:number})=>
 <i className={'mine-sprite '+className} style={place(part,x,y,rest)}/>;

/** The mine in the harbor painting. It pictures the real mine clock; only the existing button collects. */
export function HarborMine({life,driller}:{life:MineLife;driller:boolean}){
 return <div className="harbor-mine" data-phase={life.phase} aria-hidden="true">
  <Sprite part="entrance" x={75} y={1034}/>
  <Sprite part="rails" x={211} y={1048}/>
  <i className="mine-glow"/>
  {life.barrels>0&&<Sprite part="barrel" x={404} y={1004} size={.82} className="mine-stock"/>}
  {life.barrels>1&&<Sprite part="barrel" x={352} y={996} size={.76} className="mine-stock"/>}
  {driller&&<><Sprite part="driller" x={196} y={1006} frames={4} className="mine-driller"/>
   <span className="mine-chips drill-chips" style={{left:'13.6%',top:'68%'}}><i/><i/><i/></span></>}
  <Sprite part="boulder" x={252} y={1020}/>
  <Sprite part="miner" x={287} y={1022} frames={8} className="mine-miner"/>
  <span className="mine-chips pick-chips" style={{left:'23.2%',top:'69%'}}><i/><i/><i/><i/></span>
  <div className="mine-cart-route">
   <div className="mine-cart">
    <Sprite part="cart" x={0} y={0} size={.86} className="cart-loaded"/>
    <Sprite part="cart-empty" x={0} y={0} size={.86} className="cart-empty"/>
   </div>
  </div>
  <Sprite part={life.phase==='work'?'chest':'chest-open'} x={378} y={1054} size={.86} className="mine-chest"/>
 </div>;
}

export function HarborDog(){
 return <div className="harbor-dog" aria-hidden="true"><Sprite part="dog" x={0} y={0} frames={8} size={1.06} className="dog-run"/><Sprite part="dog" x={0} y={0} frames={8} size={1.06} className="dog-wait"/></div>;
}
export function HarborShipwright({busy}:{busy:boolean}){
 return <div className="harbor-shipwright" data-busy={busy||undefined} aria-hidden="true"><Sprite part="shipwright" x={668} y={974} frames={8} size={1.7}/>
  <span className="mine-chips wood-chips" style={{left:'64.6%',top:'64.6%'}}><i/><i/><i/></span></div>;
}

/** Coins and runes rise from the chest once per accepted collection, with the amount that was really added. */
export function MineHaul(){
 const [haul,setHaul]=useState<{id:number;gold:number;chaosite:number}>(),timer=useRef(0);
 useEffect(()=>{
  const stop=useGame.subscribe((next,prev)=>{
   if(next.p===prev.p)return;
   const real=collectedHaul(prev.p,next.p);
   if(!real)return;
   setHaul({id:next.p.mineAt,...real});
   clearTimeout(timer.current);timer.current=window.setTimeout(()=>setHaul(undefined),2600);
  });
  return()=>{stop();clearTimeout(timer.current)};
 },[]);
 if(!haul)return null;
 const w=copy[lang];
 return <div key={haul.id} className="mine-haul" aria-hidden="true">
  {Array.from({length:9},(_,i)=><Icon key={i} name={haul.chaosite>0&&i%3===2?'rune':'coins'}/>)}
  <b>+{haul.gold} {w.gold}{haul.chaosite>0&&<> · +{haul.chaosite} {w.chaosite}</>}</b>
 </div>;
}

/** One dot on «Карта» when the haul can be collected. A single timer, no polling. */
export function MineBell({readyAt}:{readyAt:number}){
 const [ready,setReady]=useState(()=>Date.now()>=readyAt);
 useEffect(()=>{
  const check=()=>setReady(Date.now()>=readyAt);check();
  const timer=window.setTimeout(check,Math.max(0,Math.min(readyAt-Date.now(),2_147_000_000))+50);
  document.addEventListener('visibilitychange',check);
  return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',check)};
 },[readyAt]);
 return ready?<i className="mine-bell" aria-hidden="true"/>:null;
}
