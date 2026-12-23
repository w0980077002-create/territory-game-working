import {useEffect,useRef,useState} from 'react';
import {readFactionWeek,type Faction,type FactionWeek} from '../community/factionWeek';
import {lang} from '../i18n';
import './factionWeek.css';
const l=(ru:string,en:string)=>lang==='en'?en:ru;
const names={viking:l('Викинги','Vikings'),rome:l('Рим','Rome')};

export function FactionWeekCard({version}:{version:number}){
 const [state,setState]=useState<FactionWeek|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const [choice,setChoice]=useState<Faction|null>(null),[retry,setRetry]=useState(0);
 const running=useRef(false),alive=useRef(false),seq=useRef(0);
 useEffect(()=>{
  alive.current=true;
  const controller=new AbortController();
  const load=async()=>{
   if(running.current||document.hidden)return;
   const request=++seq.current;
   try{const next=await readFactionWeek(undefined,controller.signal);
    if(!controller.signal.aborted&&!running.current&&request===seq.current){setState(next);setError(false);setChoice(null);}}
   catch{if(!controller.signal.aborted&&request===seq.current)setError(true);}
  };
  void load();
  document.addEventListener('visibilitychange',load);
  return()=>{alive.current=false;controller.abort();document.removeEventListener('visibilitychange',load);};
 },[version,retry]);

 const join=async()=>{
  if(!state?.enabled||!state.eligible||state.faction||!choice||running.current)return;
  ++seq.current;running.current=true;setBusy(true);setError(false);
  try{const next=await readFactionWeek({faction:choice,weekStart:state.weekStart});
   if(alive.current){setState(next);setChoice(null);}}
  catch{if(alive.current)setError(true);}
  finally{running.current=false;if(alive.current)setBusy(false);}
 };
 if(!state?.enabled)return null;
 const end=new Date(state.weekEnd+'T00:00:00Z').toLocaleDateString(lang,{timeZone:'UTC',day:'numeric',month:'short'});
 return <section className="faction-week" aria-label={l('Битва сторон','Battle of factions')}>
  <header><h3>{l('Битва сторон','Battle of factions')}</h3><small>{l('До','Ends')} {end}, 00:00 UTC</small></header>
  <div className="faction-score">
   <div className="faction-viking"><span>{names.viking}</span><strong>{state.viking.toLocaleString(lang)}</strong></div>
   <div className="faction-rome"><span>{names.rome}</span><strong>{state.rome.toLocaleString(lang)}</strong></div>
  </div>
  {state.last&&<p className="faction-last">{l('Прошлая неделя:','Last week:')} <b>{state.last.viking===state.last.rome?l('ничья','a draw'):state.last.viking>state.last.rome?l('победили Викинги','Vikings won'):l('победил Рим','Rome won')}</b> · <span style={{whiteSpace:'nowrap'}}>{state.last.viking.toLocaleString(lang)} : {state.last.rome.toLocaleString(lang)}</span></p>}
  <p>{l('Один подтверждённый игрок — одно очко за неделю.','One verified player = one point per week.')}</p>
  {state.faction?<p><b>{l('Твоя сторона:','Your side:')} {names[state.faction]}</b><br/>
   {state.qualified?l('Твой вклад засчитан.','Your point is counted.'):l('Ударь мирового босса: очко придёт, когда битва с ним закончится. Новичку засчитается и первый босс кампании.','Hit the world boss: your point comes when its battle ends. For a newcomer, the first campaign boss counts too.')}</p>:
   state.eligible?<><p>{l('Выбери сторону до конца недели. Поменять её нельзя.','Choose a side for this week. Your choice is final.')}</p>
    <div className="faction-choices" role="group" aria-label={l('Выбор стороны','Choose your side')}>
     {(['viking','rome'] as const).map(f=><button key={f} type="button" className="action secondary" aria-pressed={choice===f} disabled={busy||error} onClick={()=>setChoice(f)}>{names[f]}</button>)}
    </div>
    {choice&&<button type="button" className="action" disabled={busy||error} onClick={()=>void join()}>{l('Подтвердить:','Confirm:')} {names[choice]}</button>}
   </>:<p>{l('Тестовые и административные аккаунты не участвуют.','Test and admin accounts do not participate.')}</p>}
  {state.selection==='week_changed'&&<p role="status">{l('Началась новая неделя. Выбери сторону заново.','A new week started. Choose again.')}</p>}
  {state.selection==='locked'&&<p role="status">{l('Сторона уже закреплена на эту неделю.','Your side is already locked for this week.')}</p>}
  {error&&<p role="alert">{l('Не удалось обновить.','Could not update.')} <button type="button" className="action secondary" onClick={()=>setRetry(n=>n+1)}>{l('Повторить','Try again')}</button></p>}
  <small>{l('Только соревнование: без наград и изменений силы героя.','Competition only: no rewards or power changes.')}</small>
 </section>;
}
