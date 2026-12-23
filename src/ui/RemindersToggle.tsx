import {useState} from 'react';
import {remindersOn,setReminders} from '../community/reminders';
import {useGame} from '../core/store';
import {platform} from '../platform';
import {Action} from './SagaUI';

/** Settings switch for Telegram reminders; shown only inside Telegram. */
export function RemindersToggle(){
 const [on,setOn]=useState(remindersOn),[busy,setBusy]=useState(false);
 if(!platform().auth.signed())return null;
 return <Action kind="secondary" disabled={busy} onClick={()=>{setBusy(true);void setReminders(!on).then(ok=>{
  if(ok)setOn(!on);else useGame.getState().notice(on?'Не удалось выключить напоминания':'Напоминания не включены: разрешите боту писать вам');
  setBusy(false);})}}>Напоминания в Telegram: {on?'ВКЛ':'ВЫКЛ'}</Action>;
}
