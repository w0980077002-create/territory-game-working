import {useState} from 'react';
import {communityEnabled,readReferrals} from '../community/client';
import {bossTitle,challengeText,challengeUrl,useRival} from '../community/bossChallenge';
import {personalInviteUrl} from '../community/growthShare';
import {telegramProfile} from '../core/profile';
import {openTelegramShare} from '../platform/adapters';
import {lang,tr} from '../i18n';
import words from '../i18n/boss-challenge.json';
import {Icon} from './Icon';
import './bossChallenge.css';

/** `stage` is the beaten one; `seconds` is known only right after that fight. */
export function BossChallenge({stage,seconds}:{stage:number;seconds?:number}){
 const w=words[lang],rival=useRival(s=>s.name);
 const [state,setState]=useState<'idle'|'wait'|'failed'>('idle'),[manual,setManual]=useState('');
 if(!communityEnabled||!telegramProfile||stage<1)return null;
 const reply=!!rival&&stage===1;
 const send=async()=>{
  if(state==='wait')return;
  setState('wait');
  try{
   const {startParam}=await readReferrals(null);
   const text=challengeText({title:tr(bossTitle(stage)),first:tr(bossTitle(1)),stage,seconds,reply},lang);
   const url=challengeUrl(startParam,text);
   if(!url)throw Error('no personal link');
   setState('idle');
   if(!openTelegramShare(url))setManual(text+'\n'+personalInviteUrl(startParam));
  }catch{setState('failed')}
 };
 return <section className="boss-challenge">
  <button type="button" className="action secondary" disabled={state==='wait'} onClick={()=>void send()}><Icon name="axes"/><span><b>{reply?w.reply:w.call}</b><small>{state==='wait'?w.wait:reply?w.replyHint:w.hint}</small></span></button>
  {state==='failed'&&<p role="alert">{w.failed}</p>}
  {manual&&<label>{w.manual}<textarea readOnly rows={3} value={manual} onFocus={e=>e.target.select()}/></label>}
 </section>;
}
