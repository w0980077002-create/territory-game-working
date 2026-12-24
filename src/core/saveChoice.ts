import {create} from 'zustand';
import type {Player} from './types';
import {acknowledgeCloud,isOwnCloud,parseSave,SAVE_KEY,useGame} from './store';
import {realmSessionWritable} from '../dark/session';

/** The Telegram copy another device wrote, shown next to this device's own until the player picks one. */
export const useSaveChoice=create<{cloud?:{raw:string;player:Player}}>(()=>({}));
let asked=false;
/** Positive: the first copy went further. Campaign first, then level, then victories. */
export const compareProgress=(a:Player,b:Player)=>a.stage-b.stage||a.level-b.level||a.kills-b.kills;
/** Asks at most once per launch and never on top of another window or in the middle of a special fight. Nothing changes until a tap. */
export function offerSaveChoice(raw:string){
 const g=useGame.getState();
 if(asked||g.panel||g.selected||g.recoveryRequired||g.battle.running&&g.battle.mode!=='campaign'||!realmSessionWritable())return false;
 if(isOwnCloud(raw))return false;
 const player=parseSave(raw,true);if(!player)return false;
 asked=true;useSaveChoice.setState({cloud:{raw,player}});g.open('save-choice');
 return true;
}
const finish=(message:string)=>{useSaveChoice.setState({cloud:undefined});useGame.getState().open(null);useGame.getState().notice(message)};
/** importSave keeps this device's progress as the previous backup before it writes anything. */
export function continueFromTelegram(){
 const cloud=useSaveChoice.getState().cloud;
 if(!cloud||!useGame.getState().importSave(cloud.player))return false;
 acknowledgeCloud(cloud.raw);
 finish('Прогресс из Telegram открыт · прогресс с устройства сохранён в резервной копии');
 return true;
}
/** The Telegram copy may be overwritten by the next backup only after it is safely kept on this device. */
export function continueOnDevice(){
 const cloud=useSaveChoice.getState().cloud;
 if(!cloud||!realmSessionWritable()||!useGame.getState().persist())return false;
 try{
  const key=SAVE_KEY+':before-import';
  localStorage.setItem(key,cloud.raw);
  if(localStorage.getItem(key)!==cloud.raw)throw Error('not stored');
 }catch{finish('Прогресс на устройстве продолжен · копия в Telegram не изменена');return true}
 acknowledgeCloud(cloud.raw);
 finish('Прогресс на устройстве продолжен · копия из Telegram сохранена в резервной копии');
 return true;
}
