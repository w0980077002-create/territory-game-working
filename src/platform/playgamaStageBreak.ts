/**
 * Playgama interstitial between campaign stages. Bridge owns the first delay, the interval and the "too early" refusal,
 * so there is no game timer here. No reward is tied to an ad: a refused or failed one simply lets the battle go on.
 */
export type InterstitialAds={isInterstitialSupported?:boolean;showInterstitial?():unknown};

/** Asks once. False when there is nothing to ask or the SDK refused at once; never throws into the game. */
export function requestInterstitial(ads:InterstitialAds|undefined):boolean{
 try{
  if(!ads?.isInterstitialSupported||typeof ads.showInterstitial!=='function')return false;
  Promise.resolve(ads.showInterstitial()).catch(()=>{/* no ad available */});
  return true;
 }catch{return false}
}

/** One call per newly finished stage; the loaded stage and repeated store updates are not a finish. */
export function createStageBreak(onFinished:()=>void){
 let furthest:number|undefined;
 return (stage:number)=>{
  const finished=furthest!==undefined&&stage>furthest;
  furthest=Math.max(furthest??stage,stage);
  if(finished)onFinished();
 };
}
