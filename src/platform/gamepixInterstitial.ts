/** GamePix v3 optional interstitial at a campaign boundary. SDK pause/resume owns gameplay and sound. */
export type GamePixAds={interstitial?():Promise<unknown>|unknown};
/** `gap` keeps quick stages of a strong hero from asking in a row; the ad itself still comes only at a finished stage. */
export function createGamePixInterstitial(ads:GamePixAds|undefined,gap=0,now:()=>number=()=>performance.now()){
 let inFlight=false,next=-Infinity;
 return async ():Promise<boolean>=>{
  if(inFlight||now()<next||typeof ads?.interstitial!=='function')return false;
  inFlight=true;
  try{const result=await ads.interstitial();return !!result&&typeof result==='object'&&(result as {success?:boolean}).success===true}
  catch{return false}
  finally{inFlight=false;next=now()+gap}
 };
}
