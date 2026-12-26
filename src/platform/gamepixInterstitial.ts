/** GamePix v3 optional interstitial at a campaign boundary. SDK pause/resume owns gameplay and sound. */
export type GamePixAds={interstitial?():Promise<unknown>|unknown};
export function createGamePixInterstitial(ads:GamePixAds|undefined){
 let inFlight=false;
 return async ():Promise<boolean>=>{
  if(inFlight||typeof ads?.interstitial!=='function')return false;
  inFlight=true;
  try{const result=await ads.interstitial();return !!result&&typeof result==='object'&&(result as {success?:boolean}).success===true}
  catch{return false}
  finally{inFlight=false}
 };
}
