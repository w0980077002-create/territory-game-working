import {create} from 'zustand';
import type {Player} from './types';
import {cloudDigest} from './cloudDigest';
import {backupBeforeChoice} from './conflictBackup';
import {acknowledgeCloud,compareProgress,exportSave,furthestKeptCopy,isOwnCloud,keepPreviousCopy,parseSave,SAVE_KEY,useGame} from './store';
import {realmSessionWritable} from '../dark/session';

type Source='telegram'|'kept';
interface Offer {source:Source;raw:string;player:Player}
/** `undecided` stays after «Решить позже»: nothing plays by itself on a copy the player has not chosen.
 * Another copy of the progress, shown next to the current one until the player picks: one that another device
 * left in Telegram, or a further one kept on this device by an earlier choice. */
export const useSaveChoice=create<{other?:Offer;undecided?:boolean}>(()=>({}));
let asked=false;
/** At most once per launch, never on top of another window or in the middle of a special fight. Nothing changes until a tap. */
function offer(other:Offer){
 const g=useGame.getState();
 if(asked||g.panel||g.selected||g.recoveryRequired||g.battle.running&&g.battle.mode!=='campaign'||!realmSessionWritable())return false;
 asked=true;useSaveChoice.setState({other,undecided:true});g.open('save-choice');
 // The further copy goes last: it is the one the server shows first.
 const current=exportSave();
 void backupBeforeChoice(compareProgress(other.player,g.p)>0?[current,other.raw]:[other.raw,current]);
 return true;
}
export function offerSaveChoice(raw:string){
 if(asked||isOwnCloud(raw))return false;
 const player=parseSave(raw,true);
 return !!player&&offer({source:'telegram',raw,player});
}
const declinedKey=SAVE_KEY+':kept-declined',mark=(raw:string)=>raw.length+':'+cloudDigest(raw);
/** Read once per launch: a choice made now is asked about again only next time. */
let kept:ReturnType<typeof furthestKeptCopy>|null=null;
/** A choice that threw the player back is offered to be undone, until the player says the current progress is right. */
export function offerKeptCopy(){
 if(asked)return false;
 try{
  if(kept===null){kept=furthestKeptCopy();if(kept&&localStorage.getItem(declinedKey)===mark(kept.raw))kept=undefined}
 }catch{kept=undefined}
 const current=useGame.getState().p;
 if(!kept||kept.player.stage<=current.stage||compareProgress(kept.player,current)<=0)return false;
 return offer({source:'kept',...kept});
}
const finish=(message:string)=>{useSaveChoice.setState({other:undefined,undecided:false});useGame.getState().open(null);useGame.getState().notice(message)};
/** importSave keeps the current progress as the previous backup before it writes anything. */
export function continueOther(){
 const other=useSaveChoice.getState().other;
 if(!other||!useGame.getState().importSave(other.player))return false;
 if(other.source==='telegram')acknowledgeCloud(other.raw);
 finish('Выбранный прогресс открыт · прежний сохранён на устройстве');
 return true;
}
/** The Telegram copy may be overwritten by the next backup only after it is safely kept on this device. */
export function continueCurrent(){
 const other=useSaveChoice.getState().other;
 if(!other||!realmSessionWritable()||!useGame.getState().persist())return false;
 if(other.source==='kept')try{localStorage.setItem(declinedKey,mark(other.raw))}catch{/* asked again next time */}
 else{
  try{keepPreviousCopy(other.raw)}catch{finish('Текущий прогресс продолжен · копия в Telegram не изменена');return true}
  acknowledgeCloud(other.raw);
 }
 finish('Текущий прогресс продолжен · другая копия сохранена на устройстве');
 return true;
}
