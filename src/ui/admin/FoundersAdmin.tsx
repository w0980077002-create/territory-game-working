import {useEffect,useState,type FormEvent} from 'react';
import {community} from '../../community/client';
import {Empty,Panel,Stat,Switch,type Confirm} from './AdminShell';
import '../founders.css';

type Row={player:string;name:string;telegram:string;red:string;usdt?:string;access:boolean};
type Journal={id:number;kind:'manual'|'reversal'|'correction';red:string;debit:boolean;usdt:string;currency:string|null;amount:string|null;
 ref:string|null;reverses:number|null;reason:string;at:string;name:string;telegram:string;reversed:boolean};
type State={enabled:boolean;totalRed:string;totalUsdt:string;founders:number;players:Row[];journal:Journal[]};
const kindText={manual:'Начисление',reversal:'Отмена',correction:'Исправление'};
const statusText:Record<string,string>={ok:'Готово.',repeated:'Эта операция уже выполнена.',duplicate_payment:'Этот платёж уже учтён · повторное начисление заблокировано.',
 insufficient:'Недостаточно красных алмазов на балансе игрока.',already_reversed:'Эта запись уже отменена.',unknown_entry:'Запись не найдена.'};
const send=(body:object)=>community<{status:string}&Partial<State>&{players?:Row[]}>('admin_founders',body);

/** S$s FOUNDERS (owner only): switches, player search, manual credit with a reason, history and totals. */
export function FoundersAdmin({confirm}:{confirm:Confirm}){
 const [state,setState]=useState<State>(),[error,setError]=useState('');
 const [query,setQuery]=useState(''),[found,setFound]=useState<Row[]>(),[picked,setPicked]=useState<Row>();
 const [currency,setCurrency]=useState<'USDT'|'TON'|'XTR'>('USDT'),[amount,setAmount]=useState(''),[usdt,setUsdt]=useState('');
 const [ref,setRef]=useState(''),[reason,setReason]=useState(''),[notice,setNotice]=useState('');
 const load=()=>send({kind:'state'}).then(s=>setState(s as State),()=>setError('Раздел доступен только владельцу после входа.'));
 useEffect(()=>{void load()},[]);
 const run=(question:string,body:object)=>confirm(question,async()=>{
  const r=await send(body);await load();
  if(found)setFound(undefined);
  return statusText[r.status]??r.status;
 });
 async function search(event:FormEvent){
  event.preventDefault();
  if(!query.trim())return;
  const r=await send({kind:'find',query:query.trim()}).catch(()=>undefined);
  setFound(r?.players??[]);
 }
 function credit(event:FormEvent){
  event.preventDefault();setNotice('');
  const a=Number(amount.replace(',','.')),u=Number(usdt.replace(',','.'));
  if(!picked)return setNotice('Выберите игрока.');
  if(!(a>0)||!(u>=0.01)||!ref.trim()||reason.trim().length<3)return setNotice('Заполните сумму, эквивалент USDT, ID платежа и основание.');
  run(`Начислить ${picked.name} (${picked.telegram}) ${Math.round(u*100)/100} красных алмазов за ${a} ${currency}?`,
   {kind:'credit',operation:crypto.randomUUID(),player:picked.player,currency,amount:a,usdt:u,paymentRef:ref.trim(),reason:reason.trim()});
 }
 function reverse(j:Journal){
  const why=window.prompt('Основание отмены (возврат, ошибка):','');
  if(!why||why.trim().length<3)return;
  run(`Отменить начисление №${j.id} (${j.red} красных) у ${j.name}? История сохранится.`,{kind:'reverse',operation:crypto.randomUUID(),entry:j.id,reason:why.trim()});
 }
 if(error)return <Panel title="S$s FOUNDERS"><Empty text={error}/></Panel>;
 if(!state)return <Panel title="S$s FOUNDERS"><Empty text="Загрузка…"/></Panel>;
 const access=(row:Row)=><Switch key={row.player} label={`${row.name} · ${row.telegram}`} hint={`Красных ${row.red} · новая поддержка ${row.access?'открыта':'закрыта'}`} on={row.access}
  onToggle={()=>run(`${row.access?'Закрыть':'Открыть'} новую поддержку для ${row.name}? Начисленные красные алмазы останутся видны.`,{kind:'access',player:row.player,enabled:!row.access})}/>;
 return <Panel title="S$s FOUNDERS · красные алмазы">
  <div className="adm-grid">
   <Stat label="Красных алмазов у игроков" value={state.totalRed}/><Stat label="Подтверждённая поддержка" value={`${state.totalUsdt} USDT`}/>
   <Stat label="Основателей" value={state.founders}/>
  </div>
  <Switch label="Система S$s FOUNDERS" hint="Общий выключатель новой поддержки · действует вместе с личным" on={state.enabled}
   onToggle={()=>run(`${state.enabled?'Выключить':'Включить'} систему S$s FOUNDERS?`,{kind:'global',enabled:!state.enabled})}/>
  <p className="hint">Учёт добровольной поддержки, не товар: 1 красный = эквивалент 1 USDT. Начисляет только владелец вручную по подтверждённой поддержке. Начисленные красные алмазы и статус игрок видит всегда. Выключатели открывают новую поддержку: нужны общий и личный. Выключение ничего не удаляет.</p>
  <form className="adm-row" onSubmit={e=>void search(e)}>
   <input aria-label="Игрок" placeholder="Telegram ID или имя" maxLength={64} value={query} onChange={e=>setQuery(e.target.value)}/>
   <button type="submit" className="adm-btn">Найти</button>
  </form>
  {found&&(found.length?found.map(row=><div key={row.player} className="founders-found">
   {access(row)}<button type="button" className="adm-btn" aria-pressed={picked?.player===row.player} onClick={()=>setPicked(row)}>{picked?.player===row.player?'Выбран для начисления':'Выбрать для начисления'}</button>
  </div>):<Empty text="Никого не нашли."/>)}
  {state.players.some(r=>r.access)&&<p className="hint">Личный выключатель включён:</p>}
  {state.players.filter(r=>r.access).map(access)}
  <details className="saga-disclosure"><summary>Ручное начисление{picked?` · ${picked.name}`:''}</summary>
   <form className="adm-form" onSubmit={credit}>
    <p className="hint">Для поддержки, полученной ранее. Один платёж учитывается один раз.</p>
    <label>Валюта<select value={currency} onChange={e=>setCurrency(e.target.value as 'USDT'|'TON'|'XTR')}>
     <option value="USDT">USDT</option><option value="TON">TON</option><option value="XTR">Telegram Stars</option></select></label>
    <label>Сумма<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <label>Эквивалент USDT на момент получения<input inputMode="decimal" value={usdt} onChange={e=>setUsdt(e.target.value)}/></label>
    <label>ID платежа (TXID / charge id)<input maxLength={200} value={ref} onChange={e=>setRef(e.target.value)}/></label>
    <label>Основание<input maxLength={280} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <button type="submit" className="adm-primary" disabled={!picked}>Начислить</button>
    {notice&&<p role="status">{notice}</p>}
   </form>
  </details>
  <details className="saga-disclosure"><summary>Основатели · {state.players.filter(r=>Number(r.red)>0).length}</summary>
   <ul className="adm-list">{state.players.filter(r=>Number(r.red)>0).map(r=><li key={r.player}><b>{r.name}</b><span className="hint">{r.telegram}</span>
    <small>Красных {r.red} · поддержка {r.usdt} USDT</small></li>)}</ul>
  </details>
  <details className="saga-disclosure"><summary>История начислений · {state.journal.length}</summary>
   <ul className="adm-list">{state.journal.map(j=><li key={j.id}>
    <b>№{j.id} · {kindText[j.kind]} · {j.debit?'−':'+'}{j.red}</b><span className="hint">{new Date(j.at).toLocaleString('ru')}</span>
    <small>{j.name} · {j.telegram}{j.amount?` · ${j.amount} ${j.currency}`:''}{j.ref?` · ${j.ref}`:''} · {j.reason}{j.reversed?' · отменено':''}</small>
    {j.kind==='manual'&&!j.reversed&&<button type="button" className="adm-btn" onClick={()=>reverse(j)}>Отменить</button>}
   </li>)}</ul>
  </details>
 </Panel>;
}
