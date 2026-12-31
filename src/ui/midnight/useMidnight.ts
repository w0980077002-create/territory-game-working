import {useEffect,useState} from 'react';
import {midnightPhase} from '../../saga/midnight';
import {midnightEnabled,midnightNow} from '../../saga/midnightClock';

/** The phase of the event, refreshed twice a minute: it opens and closes without a restart. */
export function useMidnightClock(every=30_000){
 const [now,setNow]=useState(()=>midnightNow());
 useEffect(()=>{
  if(!midnightEnabled)return;
  const timer=setInterval(()=>setNow(midnightNow()),every);
  return()=>clearInterval(timer);
 },[every]);
 return {now,phase:midnightPhase(now)};
}
