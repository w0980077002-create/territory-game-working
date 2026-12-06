import {useEffect,useState} from 'react';
import {tg} from '../core/telegram';
import {dailyGiftClockPending,dailyGiftNow,syncDailyGiftClock} from '../core/dailyGiftClock';
import {dayOf} from '../saga/quests';

export function useUtcDay() {
  const [clock,setClock]=useState(()=>({day:dayOf(dailyGiftNow()),checking:!!tg()?.initData}));

  useEffect(()=>{
    let timer: ReturnType<typeof setTimeout>;
    let active=true;
    const refresh=()=>{
      if(!active)return;
      clearTimeout(timer);
      const now=dailyGiftNow();
      const current=dayOf(now);
      const checking=dailyGiftClockPending();
      setClock(previous=>previous.day===current&&previous.checking===checking ? previous : {day:current,checking});
      timer=setTimeout(refresh,Date.parse(current)+86_400_000-now);
    };
    const bridge=tg();
    const resume=()=>{
      if(bridge?.initData&&!document.hidden)void syncDailyGiftClock().then(refresh);
      refresh();
    };
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('focus',resume);
    window.addEventListener('pageshow',resume);
    if(bridge?.offEvent)bridge.onEvent?.('activated',resume);
    resume();

    return ()=>{
      active=false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('focus',resume);
      window.removeEventListener('pageshow',resume);
      bridge?.offEvent?.('activated',resume);
    };
  },[]);

  return clock;
}
