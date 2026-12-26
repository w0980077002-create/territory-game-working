/** Playgama interstitial between campaign stages: never at the start, never inside a fight, never tied to a reward. */
export const STAGE_BREAK={firstAfterMs:180_000,everyMs:180_000};
export function createStageBreak(show:()=>boolean,now:()=>number=Date.now){
 const opened=now();let last=-Infinity,stage:number|undefined;
 return (current:number)=>{
  const previous=stage;stage=current;
  if(previous===undefined||current<=previous)return false;
  const at=now();if(at-opened<STAGE_BREAK.firstAfterMs||at-last<STAGE_BREAK.everyMs)return false;
  if(!show())return false;
  last=at;return true;
 };
}
