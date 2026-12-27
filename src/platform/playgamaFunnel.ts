/**
 * Three bounded events of the first minutes, so a lost player has a place in the funnel. Counts only: no names, ids or save data.
 * Session, play time and ads are already reported by Bridge and are not repeated here.
 */
type State={running:boolean;kills:number;stage:number};
type Send=(name:string,data?:Record<string,string|number|boolean>)=>unknown;

/** The state at the start is the baseline: progress loaded from a save is not an achievement of this visit. */
export function createFunnel(start:State,send:Send){
 let fought=false,killed=start.kills>0,furthest=start.stage;
 const tell:Send=(name,data)=>{try{Promise.resolve(send(name,data)).catch(()=>{/* analytics never stops the game */})}catch{/* same */}};
 return (s:State)=>{
  if(!fought&&s.running){fought=true;tell('battle_started',{new_player:!killed})}
  if(!killed&&s.kills>0){killed=true;tell('first_enemy_defeated')}
  if(s.stage>furthest){tell('stage_completed',{stage:s.stage-1});furthest=s.stage}
 };
}
