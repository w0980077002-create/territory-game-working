import {useCallback,useEffect,useState} from 'react';
import {useGame} from '../core/store';
import type {Player} from '../core/types';
import {tg} from '../core/telegram';
import {rewardText} from '../saga/rewards';
import {adminInbox,adminLetterApplied,applyAdminLetter,claimAdminLetter,giftReward,hasGift,type AdminLetter} from '../community/adminMail';
import {Icon} from './Icon';
import {MiniReward} from './MiniReward';

const date=new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit'});

/** Letters and gifts from the administration (Telegram only). Claiming is confirmed by the server, then applied once to the save. */
export function AdminMail({p}:{p:Player}){
 const notice=useGame(s=>s.notice),mutate=useGame(s=>s.mutate);
 const [letters,setLetters]=useState<AdminLetter[]>([]);
 const [open,setOpen]=useState<string>();
 const [busy,setBusy]=useState('');
 const load=useCallback((signal?:AbortSignal)=>adminInbox(signal).then(setLetters).catch(()=>undefined),[]);
 useEffect(()=>{if(!tg()?.initData)return;const c=new AbortController();void load(c.signal);return ()=>c.abort()},[load]);
 if(!letters.length)return null;
 async function claim(l:AdminLetter){
  if(busy)return;setBusy(l.id);
  try{
   const r=await claimAdminLetter(l.id);
   if(r.status==='expired'){notice('Срок письма истёк');return}
   if((r.status==='ok'||r.status==='already')&&r.payload){
    let applied=false;mutate(draft=>{applied=applyAdminLetter(draft,l.id,r.payload!)});
    notice(applied&&hasGift(r.payload)?'Подарок: '+rewardText(giftReward(r.payload)):'Подарок уже получен',applied?giftReward(r.payload):undefined);
   }
   await load();
  }catch{notice('Почта временно недоступна · попробуйте позже')}
  finally{setBusy('')}
 }
 return <section className="world-boss wb-mail admin-mail" aria-label="Письма администрации"><h3><Icon name="mail"/>От администрации</h3>
  <ul className="wb-letters">{letters.map(l=>{
   const gift=hasGift(l.payload),done=gift?adminLetterApplied(p,l.id):l.claimed;
   return <li key={l.id} className={open===l.id?'is-open':''}>
    <button type="button" className="admin-mail-head" onClick={()=>setOpen(open===l.id?undefined:l.id)} aria-expanded={open===l.id}>
     <strong>{l.subject}</strong><small>{date.format(new Date(l.createdAt))} · до {date.format(new Date(l.expiresAt))}</small>
    </button>
    {gift&&<MiniReward reward={giftReward(l.payload)}/>}
    {done?<em>✓ Получено</em>:<button type="button" className="action" disabled={!!busy} onClick={()=>void claim(l)}>{gift?'Забрать':'Прочитано'}</button>}
    {open===l.id&&<p className="admin-mail-body">{l.body}</p>}
   </li>;})}</ul>
 </section>;
}
