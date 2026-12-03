import {useGame} from './store';
import {track} from './analyticsBus';
import {realmEvents,realmMoment} from './measures';

let started=false;
/** Царство тьмы: reports a run that really started (it is in the saved state) and a run that ended with a result. */
export function startRealmWatch(){
 if(started)return;
 started=true;
 let realm=realmMoment(useGame.getState().p);
 useGame.subscribe(state=>{
  const next=realmMoment(state.p);
  for(const [kind,data] of realmEvents(realm,next))track(kind,data);
  realm=next;
 });
}
