/** Ten minutes of active play (battle running, game visible, no window open) between reward dragons. Only active
 * seconds count, so time in the background never builds up a series of dragons; the count survives a restart. */
export const DRAGON_EVERY_S=600,DRAGON_FLIGHT_MS=14_000;
export function dragonClock(active:number,running:boolean,visible:boolean,panel:boolean){
 return running&&visible&&!panel?active+1:active;
}

/** Active seconds toward the next dragon, kept per profile so a restart continues the schedule (never more than one
 * dragon is due at once). Storage may be missing (private mode): then the count simply starts again. */
export function loadDragonActive(key:string){
 try{const n=Number(localStorage.getItem(key));return Number.isInteger(n)&&n>0&&n<DRAGON_EVERY_S?n:0}catch{return 0}
}
export function saveDragonActive(key:string,active:number){try{localStorage.setItem(key,String(active))}catch{/* private mode */}}
