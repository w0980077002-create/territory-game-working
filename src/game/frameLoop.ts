/** Seconds one frame may advance. Never negative: after a stall the first animation timestamp can precede the
 * clock taken on mount, and an effect with a negative age asks the canvas for a negative radius, which throws. */
export const frameStep=(seconds:number)=>Math.max(0,Math.min(.05,seconds));
/** Sends a caught error to the ordinary window handlers, so analytics still see it. */
export function reportBrokenFrame(error:unknown){
 if(typeof reportError==='function')reportError(error);
 else setTimeout(()=>{throw error});
}
