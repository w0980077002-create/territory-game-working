/** Browser-only wiring, imported by the dedicated Playgama test build. */
import {createPlaygamaProgress,PLAYGAMA_TEST_GAME_KEY,type ProgressSdk,type PlaygamaLanguage} from './playgamaProgress';
type BootWindow=Window&{bridge?:{storage?:ProgressSdk};__VVR_PLAYGAMA_STORAGE_INITIAL__?:string|null};
let session:ReturnType<typeof createPlaygamaProgress>|undefined;
export function playgamaProgress(){
 if(session)return session;
 const w=window as BootWindow,sdk=w.bridge?.storage,initial=w.__VVR_PLAYGAMA_STORAGE_INITIAL__;
 if(!sdk||initial===undefined)throw Error('Bridge storage was not read before game boot');
 session=createPlaygamaProgress(sdk,initial);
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
 try{const p=playgamaProgress();p.stageLanguage(language);return await p.flush()}catch{return false}
}
