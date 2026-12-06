import {useEffect,useState} from 'react';
import {tg} from '../core/telegram';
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
    const bridge=tg();
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('focus',refresh);
    window.addEventListener('pageshow',refresh);
    if(bridge?.offEvent)bridge.onEvent?.('activated',refresh);
    refresh();

    return ()=>{
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('focus',refresh);
      window.removeEventListener('pageshow',refresh);
      bridge?.offEvent?.('activated',refresh);
    };
  },[]);

  return day;
}
