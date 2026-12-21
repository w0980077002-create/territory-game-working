import {useEffect,useState} from 'react';
import {platform} from '../platform';
import {dayOf} from '../saga/quests';

export function useUtcDay() {
  const [day,setDay]=useState(dayOf);

  useEffect(()=>{
    let timer: ReturnType<typeof setTimeout>;
    const refresh=()=>{
      clearTimeout(timer);
      const now=Date.now();
      const current=dayOf(now);
      setDay(current);
      timer=setTimeout(refresh,Date.parse(current)+86_400_000-now);
    };
    const stop=platform().lifecycle.onResume(refresh);
    refresh();

    return ()=>{
      clearTimeout(timer);
      stop();
    };
  },[]);

  return day;
}
