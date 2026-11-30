/** Ten minutes of active play (battle running, game visible, no window open) between reward dragons. Kept in memory
 * only, so a restart or time in the background never builds up a series of dragons. */
export const DRAGON_EVERY_S=600,DRAGON_FLIGHT_MS=14_000;
export function dragonClock(active:number,running:boolean,visible:boolean,panel:boolean){
 return running&&visible&&!panel?active+1:active;
}
