import {useCallback,useEffect,useState} from 'react';
import {useGame} from '../core/store';
import type {Player} from '../core/types';
import {platform} from '../platform';
import {rewardText} from '../saga/rewards';
import {adminInbox,adminLetterApplied,applyAdminLetter,claimAdminLetter,giftReward,hasGift,hornRoomShort,promoInputValid,promoText,redeemPromo,type AdminLetter} from '../community/adminMail';
import {CommunityError} from '../community/client';
import {Icon} from './Icon';
import {MiniReward} from './MiniReward';

const date=new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit'});

/** Letters and gifts from the administration (Telegram only). Claiming is confirmed by the server, then applied once to the save.
 * A gift promo code is entered here too: the server checks it and sends an ordinary letter with the gift. */
export function AdminMail({p,onLetters}:{p:Player;onLetters?:(count:number)=>void}){
 const notice=useGame(s=>s.notice),mutate=useGame(s=>s.mutate);
 const [letters,setLetters]=useState<AdminLetter[]>([]);
 const [open,setOpen]=useState<string>();
 const [busy,setBusy]=useState('');
 const [code,setCode]=useState('');
 const [promo,setPromo]=useState<{ok:boolean;text:string}>();
 const telegram=platform().auth.signed();
 const load=useCallback((signal?:AbortSignal)=>adminInbox(signal).then(setLetters).catch(()=>undefined),[]);
 useEffect(()=>{if(!telegram)return;const c=new AbortController();void load(c.signal);return ()=>c.abort()},[load,telegram]);
 useEffect(()=>{onLetters?.(letters.length)},[letters.length,onLetters]);
 if(!telegram)return null;
 async function enter(event:React.FormEvent){
  event.preventDefault();
  if(busy)return;
  if(!promoInputValid(code)){setPromo({ok:false,text:'Промокод — латинские буквы, цифры и дефис, от 4 символов'});return}
  setBusy('promo');setPromo(undefined);
  try{
   const r=await redeemPromo(code.trim());
   setPromo({ok:r.status==='ok'||r.status==='already',text:promoText[r.status]??'Промокод не принят'});
   if(r.mail){setCode('');await load();setOpen(r.mail)}
  }catch(e){setPromo({ok:false,text:e instanceof CommunityError&&e.status===400?promoText.unknown:'Почта временно недоступна · попробуйте позже'})}
  finally{setBusy('')}
 }
 const promoForm=<form className="promo-entry" onSubmit={e=>void enter(e)}>
  <label htmlFor="promo-code">Промокод</label>
  <input id="promo-code" value={code} maxLength={31} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Например, VIKING2026"
   onChange={e=>{setCode(e.target.value.toUpperCase());setPromo(undefined)}}/>
  <button type="submit" className="action" disabled={!!busy||!code.trim()}>{busy==='promo'?'Проверяем…':'Ввести'}</button>
  {promo&&<p className={promo.ok?'promo-ok':'promo-error'} role="status">{promo.text}</p>}
 </form>;
 if(!letters.length)return <section className="world-boss wb-mail admin-mail" aria-label="Подарочный промокод">{promoForm}</section>;
 async function claim(l:AdminLetter){
  if(busy)return;
  const room=hasGift(l.payload)&&!l.claimed?hornRoomShort(p,l.payload):undefined;
  if(room!==undefined){notice(`Освободите место в Роге: в письме ${l.payload.horn} зарядов, свободно ${room}`);return}
  setBusy(l.id);
  try{
   const r=await claimAdminLetter(l.id);
   if(r.status==='expired'){notice('Срок письма истёк');return}
   if((r.status==='ok'||r.status==='already')&&r.payload){
    let applied=false;mutate(draft=>{applied=applyAdminLetter(draft,l.id,r.payload!)});
    notice(applied&&hasGift(r.payload)?'Подарок: '+rewardText(giftReward(r.payload,p)):'Подарок уже получен',applied?giftReward(r.payload,p):undefined);
   }
   await load();
  }catch{notice('Почта временно недоступна · попробуйте позже')}
  finally{setBusy('')}
 }
 return <section className="world-boss wb-mail admin-mail" aria-label="Письма администрации">{promoForm}<h3><Icon name="mail"/>От администрации</h3>
  <ul className="wb-letters">{letters.map(l=>{
   const gift=hasGift(l.payload),done=gift?adminLetterApplied(p,l.id):l.claimed;
   return <li key={l.id} className={open===l.id?'is-open':''}>
    <button type="button" className="admin-mail-head" onClick={()=>setOpen(open===l.id?undefined:l.id)} aria-expanded={open===l.id}>
     <strong>{l.subject}</strong><small>{date.format(new Date(l.createdAt))} · до {date.format(new Date(l.expiresAt))}</small>
    </button>
    {gift&&<MiniReward reward={giftReward(l.payload,p)}/>}
    {done?<em>✓ Получено</em>:<button type="button" className="action" disabled={!!busy} onClick={()=>void claim(l)}>{gift?'Забрать':'Прочитано'}</button>}
    {open===l.id&&<p className="admin-mail-body">{l.body}</p>}
   </li>;})}</ul>
 </section>;
}
