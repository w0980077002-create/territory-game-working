/** Browser-only wiring, imported by the dedicated Playgama test build. */
import {createPlaygamaProgress,PLAYGAMA_TEST_GAME_KEY,type ProgressSdk,type PlaygamaLanguage} from './playgamaProgress';
type BootWindow=Window&{bridge?:{storage?:ProgressSdk};__VVR_PLAYGAMA_STORAGE_INITIAL__?:string|null;__VVR_SDK_BOOT__?:{unsaved?:boolean}};
let session:ReturnType<typeof createPlaygamaProgress>|undefined;
/** The save could not be read: this visit lives in memory and never touches the platform copy. */
export const playgamaUnsaved=()=>(window as BootWindow).__VVR_SDK_BOOT__?.unsaved===true;
function visitMemory():ProgressSdk{let value:string|null=null;return {get:async()=>[value],set:async(_keys,data)=>{value=data[0]}}}
export function playgamaProgress(){
 if(session)return session;
 const w=window as BootWindow,sdk=w.bridge?.storage,initial=w.__VVR_PLAYGAMA_STORAGE_INITIAL__;
 if(!sdk||initial===undefined)throw Error('Bridge storage was not read before game boot');
 session=createPlaygamaProgress(playgamaUnsaved()?visitMemory():sdk,initial);
 delete w.__VVR_PLAYGAMA_STORAGE_INITIAL__;
 return session;
}
// Game store sees a synchronous RAM draft. Only the controller can confirm persistence.
// Legacy auxiliary/backup values are temporary, never written to browser storage.
const auxiliary=new Map<string,string>();
function validKey(key:string){return key===PLAYGAMA_TEST_GAME_KEY||key.startsWith(PLAYGAMA_TEST_GAME_KEY+':')}
export const playgamaGameStorage={
 getItem(key:string){if(!validKey(key))return null;return key===PLAYGAMA_TEST_GAME_KEY?playgamaProgress().getPlayer():auxiliary.get(key)??null},
 setItem(key:string,value:string){
  if(!validKey(key))throw Error('Unexpected Playgama save key');
  if(key===PLAYGAMA_TEST_GAME_KEY)playgamaProgress().stagePlayer(value);
  else auxiliary.set(key,value);
 }
};
export function getPlaygamaLanguage(){try{return playgamaProgress().getLanguage()}catch{return null}}
export async function commitPlaygamaLanguage(language:PlaygamaLanguage){
 if(playgamaUnsaved())return false; // the reload that applies it would drop both the choice and the progress
 try{const p=playgamaProgress();p.stageLanguage(language);return await p.flush()}catch{return false}
}
