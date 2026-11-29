/** Opt-in Telegram reminders: the bot writes when ships return, the Horn is full or a world boss appears. */
import {community} from './client';
import {SAVE_KEY,useGame} from '../core/store';
import {tg} from '../core/telegram';
import {hornFullAt,shipsReturnAt} from '../core/reminders';

const key=SAVE_KEY+':reminders';
export const remindersOn=()=>{try{return localStorage.getItem(key)==='1'}catch{return false}};

/** Asks Telegram for permission to receive bot messages, then stores the choice on the server. */
export function setReminders(on:boolean){
 const save=(value:boolean)=>{
  try{localStorage.setItem(key,value?'1':'0')}catch{/* the server keeps the choice */}
  return community<{enabled?:boolean}>('reminders',{enabled:value}).then(r=>r.enabled===value).catch(()=>false);
 };
 const app=tg();
 if(!on||!app?.requestWriteAccess)return save(on);
 return new Promise<boolean>(done=>app.requestWriteAccess!(granted=>{void (granted?save(true):Promise.resolve(false)).then(done)}));
}

/** On leaving the game: tell the server when there is something to come back for. */
export function startReminderSchedule(){
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden||!remindersOn())return;
  const p=useGame.getState().p,now=Date.now();
  const send=(kind:'ships'|'horn',at:number|undefined)=>{
   if(at&&at>now+5*60_000&&at<now+48*3_600_000)void community('remind',{kind,at:new Date(at).toISOString()}).catch(()=>undefined);
  };
  send('ships',shipsReturnAt(p,now));
  send('horn',hornFullAt(p,now));
 });
}
