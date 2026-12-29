import {useEffect,useRef,useState} from 'react';
import type {Player} from '../core/types';
import {telegramProfile} from '../core/profile';
import {openTelegramShare} from '../platform/adapters';
import {platform} from '../platform';
import {art,heroArt} from '../data/catalog';
import {connectCommunity,readReferrals} from '../community/client';
import {firstTrophy,victoryInvite} from '../community/victoryInvite';
import {lang} from '../i18n';
import copy from '../i18n/victory-card.json';
import {CardDialog} from './SagaUI';

const w=copy[lang];
const enabled=!import.meta.env.VITE_PLATFORM&&import.meta.env.VITE_VVR_VICTORY_CARD==='1'&&
 !!import.meta.env.VITE_VVR_COMMUNITY_URL;

const credential=()=>platform().auth.credential()?.initData;
const launch=enabled?credential():undefined;
const sameLaunch=()=>!!launch&&launch===credential();
function supportsPhoto(data:ShareData){
 try{return navigator.canShare?.(data)===true&&typeof navigator.share==='function'}catch{return false}
}

export function VictoryCard({p}:{p:Player}){
 const [open,setOpen]=useState(false);
 if(!enabled||!telegramProfile||platform().id!=='telegram'||!firstTrophy(p))return null;
 return <>
  <button className="action secondary" data-victory-open type="button" onClick={()=>setOpen(true)}>{w.open}</button>
  {open&&<Preview p={p} close={()=>setOpen(false)}/>}
 </>;
}

function Preview({p,close}:{p:Player;close:()=>void}){
 const [attempt,retry]=useState(0),[link,setLink]=useState<string|null>();
 const [sentPhoto,showReminder]=useState(false);
 const [manual,setManual]=useState(false),[copied,setCopied]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null),[file,setFile]=useState<File>();
 useEffect(()=>{
  let active=true;
  if(!sameLaunch()){setLink(null);return}
  void (async()=>{
   const session=await connectCommunity();
   const response=await readReferrals(null);
   if(!active)return;
   const url=sameLaunch()&&response.brotherhood?.enabled
    ?victoryInvite(session,response.startParam):null;
   setLink(url);
  })().catch(()=>{if(active)setLink(null)});
  return ()=>{active=false};
 },[attempt]);
 useEffect(()=>{
  const c=canvas.current,ctx=c?.getContext('2d');if(!c||!ctx)return;
  let active=true;
  const paint=async()=>{
   const images=await Promise.all([heroArt[p.heroClass],'spider_queen'].map(async id=>{
    const image=new Image();image.src=art(id);await image.decode();return image;
   }));
   if(!active)return;
   const gradient=ctx.createLinearGradient(0,0,600,480);
   gradient.addColorStop(0,'#235979');gradient.addColorStop(1,'#101525');
   ctx.fillStyle=gradient;ctx.fillRect(0,0,600,480);
   ctx.strokeStyle='#d7ad6a';ctx.lineWidth=3;ctx.strokeRect(12,12,576,456);
   ctx.textAlign='center';ctx.fillStyle='#ffda92';ctx.font='bold 22px serif';
   ctx.fillText('V I K I N G   V S   R O M E',300,60);
   ctx.font='bold 38px serif';ctx.fillStyle='#fff5db';ctx.fillText(w.title,300,116,548);
   images.forEach((img,i)=>{
    const scale=240/Math.max(img.width,img.height),width=img.width*scale,height=img.height*scale;
    ctx.drawImage(img,165+i*270-width/2,265-height/2,width,height);
   });
   ctx.fillStyle='#ffda92';ctx.font='bold 28px serif';ctx.fillText(w.loot,300,432,540);
   c.toBlob(blob=>{if(blob&&active)setFile(new File([blob],'VVR.png',{type:'image/png'}))});
  };
  void paint().catch(()=>{if(active)c.hidden=true});
  return ()=>{active=false};
 },[p.heroClass]);
 const data=link&&file?{files:[file],text:w.caption+'\n'+link}:null;
 const valid=()=>{if(sameLaunch())return true;setLink(null);return false};
 const chat=()=>{
  if(!link||!valid())return;
  const url='https://t.me/share/url?'+new URLSearchParams({url:link,text:w.caption});
  if(!openTelegramShare(url))setManual(true);
 };
 const copyLink=async()=>{
  if(!link||!valid())return;
  try{await navigator.clipboard.writeText(link);setCopied(true)}catch{setManual(true)}
 };
 const photo=async()=>{
  if(!data||!valid())return;
  try{await navigator.share(data);showReminder(true)}catch(e){if((e as Error)?.name!=='AbortError')setManual(true)}
 };
 return <CardDialog className="game-detail victory-preview" title={w.title} onClose={close}>
  <canvas ref={canvas} width={600} height={480} style={{width:'100%',height:'auto'}} aria-label={w.loot}/>
  <p>{w.caption}</p>
  {sentPhoto&&<p role="status" data-photo-warning>{w.warning}</p>}
  {link===undefined?<p>{w.wait}</p>:link===null?<><p>{w.failed}</p>
   <button type="button" className="action" onClick={()=>{setLink(undefined);retry(i=>i+1)}}>{w.retry}</button></>:<>
   <button type="button" className="action" data-chat onClick={chat}>{w.share}</button>
   {data&&supportsPhoto(data)&&<button type="button" className="action secondary" data-photo onClick={photo}>{w.photo}</button>}
   <button type="button" className="action secondary" data-copy onClick={copyLink}>{copied?w.copied:w.copy}</button>
   {manual&&<label>{w.manual}<input readOnly value={link} style={{width:'100%'}} onFocus={e=>e.target.select()}/></label>}
   <small>{w.note}</small>
  </>}
 </CardDialog>;
}
