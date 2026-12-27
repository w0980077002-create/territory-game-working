import {regions,STAGES_PER_REGION} from './regions';

const total=regions.length*STAGES_PER_REGION;
/** The campaign opens a stage only after the boss of the previous one has fallen, so the stage alone tells who was beaten
 * and how many times the six lands were crossed. Nothing is stored and nothing is guessed. */
export function hallOfFame(stage:number){
 const victories=Math.max(0,Math.floor(Number.isFinite(stage)?stage:1)-1),next=victories%total;
 const halls=regions.map((region,r)=>{
  const bosses=region.bosses.map(([id,title],n)=>{
   const place=r*STAGES_PER_REGION+n,wins=Math.floor(victories/total)+(place<next?1:0);
   return {id,title,wins,next:place===next,finale:n===STAGES_PER_REGION-1};
  });
  return {id:region.id,name:region.name,bosses,beaten:bosses.filter(b=>b.wins>0).length,current:bosses.some(b=>b.next)};
 });
 return {victories,total,beaten:Math.min(total,victories),halls};
}
