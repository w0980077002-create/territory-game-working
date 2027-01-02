/** CrazyGames refuses text below 11 px on its smallest frame (docs.crazygames.com/requirements/gameplay). */
const SMALLEST=11;

/** Raises the first size of every `font` and `font-size`; line heights, larger sizes and hidden text (0) stay. */
export function readableText(css:string){
 return css.replace(/([{;\s]font(?:-size)?\s*:)([^;}]*)/g,(_,name:string,value:string)=>
  name+value.replace(/(^|[\s(,])(\d*\.?\d+)px/,(size,before:string,px:string)=>+px>0&&+px<SMALLEST?before+SMALLEST+'px':size));
}
