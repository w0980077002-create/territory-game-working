import {useEffect,useState,type FormEvent} from 'react';
import {community} from '../../community/client';
import {Empty,Panel,Stat,Switch,type Confirm} from './AdminShell';
import '../founders.css';

type Row={player:string;name:string;telegram:string;username?:string|null;photo?:string|null;red:string;usdt?:string;access:boolean};
type Journal={id:number;kind:'manual'|'reversal'|'correction';red:string;debit:boolean;usdt:string;currency:string|null;amount:string|null;
 ref:string|null;reverses:number|null;reason:string;at:string;name:string;telegram:string;username?:string|null;reversed:boolean};
type State={enabled:boolean;totalRed:string;totalUsdt:string;founders:number;players:Row[];journal:Journal[]};
type Reply={status:string;red?:string;players?:Row[]}&Partial<State>;
const kindText={manual:'Начисление',reversal:'Отмена',correction:'Исправление'};
const currencyText:Record<string,string>={USDT:'USDT',TON:'TON',XTR:'Stars'};
const statusText:Record<string,string>={ok:'Готово.',repeated:'Это начисление уже выполнено.',duplicate_payment:'Этот платёж уже учтён · повторное начисление заблокировано.',
 insufficient:'Недостаточно красных алмазов на балансе игрока.',already_reversed:'Эта запись уже отменена.',unknown_entry:'Запись не найдена.'};
const send=(body:object)=>community<Reply>('admin_founders',body);
const number=(text:string)=>Number(text.trim().replace(',','.'));
const who=(r:{username?:string|null;telegram:string})=>(r.username?'@'+r.username+' · ':'')+'ID '+r.telegram;

/** Telegram avatar when the player has opened the game since it is kept, otherwise the first letter of the name. */
function Avatar({row,big}:{row:Pick<Row,'name'|'photo'>;big?:boolean}){
 const [broken,setBroken]=useState(false);
 const letter=Array.from(row.name.trim())[0]?.toUpperCase()??'?';
 return <span className={'founders-avatar'+(big?' big':'')} aria-hidden="true">
  {row.photo&&!broken?<img src={row.photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setBroken(true)}/>:letter}
 </span>;
}

/** S$s FOUNDERS (owner only): one search box, the chosen player's card, a short credit form, switches and history. */
export function FoundersAdmin({confirm}:{confirm:Confirm}){
 const [state,setState]=useState<State>(),[error,setError]=useState('');
 const [query,setQuery]=useState(''),[found,setFound]=useState<Row[]>(),[searching,setSearching]=useState(false);
 const [picked,setPicked]=useState<Row>();
 const [red,setRed]=useState(''),[reason,setReason]=useState(''),[notice,setNotice]=useState('');
 const [currency,setCurrency]=useState(''),[amount,setAmount]=useState(''),[ref,setRef]=useState('');
 // One operation per filled form: a second tap or a retry is answered «already done», never credited twice.
 const [operation,setOperation]=useState(()=>crypto.randomUUID());
 const load=()=>send({kind:'state'}).then(s=>{setState(s as State);return s as State},()=>{setError('Раздел доступен только владельцу после входа.');return undefined});
 useEffect(()=>{void load()},[]);
 // After any change the chosen player's balance and switch are read back from the server.
 const refresh=async()=>{
  const s=await load();
  if(!picked)return;
  const listed=s?.players.find(r=>r.player===picked.player);
  const fresh=listed??(await send({kind:'find',query:picked.telegram}).catch(()=>undefined))?.players?.find(r=>r.player===picked.player);
  if(fresh)setPicked(fresh);
 };
 const run=(question:string,body:object,after?:(r:Reply)=>void)=>confirm(question,async()=>{
  const r=await send(body);await refresh();after?.(r);
  return statusText[r.status]??r.status;
 });
 async function search(event:FormEvent){
  event.preventDefault();
  const q=query.trim();
  if(!q)return;
  setSearching(true);
  const r=await send({kind:'find',query:q}).catch(()=>undefined);
  setSearching(false);setFound(r?.players??[]);
 }
 function choose(row:Row){setPicked(row);setFound(undefined);setNotice('');setOperation(crypto.randomUUID())}
 function credit(event:FormEvent){
  event.preventDefault();setNotice('');
  if(!picked)return;
  const n=Math.round(number(red)*100)/100,a=amount.trim()?number(amount):undefined,why=reason.trim();
  if(!(n>=0.01&&n<=1_000_000))return setNotice('Укажите, сколько красных алмазов начислить.');
  if(why.length<3)return setNotice('Укажите основание (не короче 3 символов).');
  if(a!==undefined&&(!(a>0)||!currency))return setNotice('Для суммы платежа выберите валюту.');
  const body={kind:'credit',operation,player:picked.player,red:n,reason:why,
   ...(currency?{currency}:{}),...(a!==undefined?{amount:a}:{}),...(ref.trim()?{paymentRef:ref.trim()}:{})};
  run(`Начислить ${n} красных алмазов игроку ${picked.name} (${who(picked)})?\nОснование: ${why}`,body,r=>{
   if(r.status==='ok'||r.status==='repeated'){setRed('');setReason('');setCurrency('');setAmount('');setRef('');setOperation(crypto.randomUUID())}
  });
 }
 function reverse(j:Journal){
  const why=window.prompt('Основание отмены (возврат, ошибка):','');
  if(!why||why.trim().length<3)return;
  run(`Отменить начисление №${j.id} (${j.red} красных) у ${j.name}? История сохранится.`,{kind:'reverse',operation:crypto.randomUUID(),entry:j.id,reason:why.trim()});
 }
 if(error)return <Panel title="S$s FOUNDERS"><Empty text={error}/></Panel>;
 if(!state)return <Panel title="S$s FOUNDERS"><Empty text="Загрузка…"/></Panel>;
 const toggleAccess=(row:Row)=>run(`${row.access?'Закрыть':'Открыть'} новую поддержку для ${row.name}? Начисленные красные алмазы останутся видны.`,
  {kind:'access',player:row.player,enabled:!row.access});
 const playerRow=(row:Row)=><><Avatar row={row}/><span className="founders-who"><b>{row.name}</b><small>{who(row)}</small></span>
  <span className="founders-red" aria-label={`Красных алмазов: ${row.red}`}>{row.red}</span></>;
 const founders=state.players.filter(r=>Number(r.red)>0),opened=state.players.filter(r=>r.access);
 return <Panel title="S$s FOUNDERS · красные алмазы">
  <div className="adm-grid">
   <Stat label="Красных алмазов у игроков" value={state.totalRed}/><Stat label="Подтверждённая поддержка" value={`${state.totalUsdt} USDT`}/>
   <Stat label="Основателей" value={state.founders}/>
  </div>
  <Switch label="Система S$s FOUNDERS" hint="Общий выключатель новой поддержки · действует вместе с личным" on={state.enabled}
   onToggle={()=>run(`${state.enabled?'Выключить':'Включить'} систему S$s FOUNDERS?`,{kind:'global',enabled:!state.enabled})}/>
  <p className="hint">1 красный алмаз = 1 USDT подтверждённой поддержки. Начисляете только вы, вручную. Начисленное игрок видит всегда; выключатели лишь открывают новую поддержку.</p>

  <form className="adm-row founders-search" role="search" onSubmit={e=>void search(e)}>
   <input aria-label="Найти игрока" placeholder="Имя, @username или ID" maxLength={64} value={query} onChange={e=>setQuery(e.target.value)}/>
   <button type="submit" className="adm-btn" disabled={searching||!query.trim()}>Найти</button>
  </form>
  {found&&(found.length?<div className="founders-results" aria-label="Найденные игроки">{found.map(row=>
   <button type="button" key={row.player} className="founders-player" onClick={()=>choose(row)}>{playerRow(row)}</button>)}</div>
   :<Empty text="Никого не нашли. @username появляется, когда игрок заходит в игру."/>)}

  {picked&&<section className="founders-picked" aria-label="Выбранный игрок">
   <header className="founders-player"><Avatar row={picked} big/><span className="founders-who"><b>{picked.name}</b>{picked.username&&<small>@{picked.username}</small>}<small>ID {picked.telegram}</small></span>
    <button type="button" className="adm-btn" onClick={()=>{setPicked(undefined);setNotice('')}}>Сменить</button></header>
   <p className="founders-balance">Красные алмазы: <b>{picked.red}</b></p>
   <Switch label="Новая поддержка для игрока" hint={picked.access?'Открыта (при включённой системе)':'Закрыта'} on={picked.access} onToggle={()=>toggleAccess(picked)}/>
   <form className="adm-form" onSubmit={credit} onInput={()=>setNotice('')} onChange={()=>setNotice('')}>
    <label>Сколько красных алмазов<input inputMode="decimal" placeholder="Например, 25" value={red} onChange={e=>setRed(e.target.value)}/></label>
    <label>Основание<input maxLength={280} placeholder="Например: перевод 25 USDT, 10 декабря" value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <details className="saga-disclosure"><summary>Платёжные данные (необязательно)</summary>
     <p className="hint">ID платежа учитывается один раз: повторно по нему начислить нельзя.</p>
     <label>Валюта<select value={currency} onChange={e=>setCurrency(e.target.value)}>
      <option value="">—</option><option value="USDT">USDT</option><option value="TON">TON</option><option value="XTR">Telegram Stars</option></select></label>
     <label>Сумма платежа<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
     <label>ID платежа (TXID / charge id)<input maxLength={200} value={ref} onChange={e=>setRef(e.target.value)}/></label>
    </details>
    <button type="submit" className="adm-primary">Начислить</button>
    {notice&&<p role="status">{notice}</p>}
   </form>
  </section>}

  {opened.length>0&&<details className="saga-disclosure"><summary>Новая поддержка открыта · {opened.length}</summary>
   <div className="founders-results">{opened.map(row=><button type="button" key={row.player} className="founders-player" onClick={()=>choose(row)}>{playerRow(row)}</button>)}</div>
  </details>}
  <details className="saga-disclosure"><summary>Основатели · {founders.length}</summary>
   <div className="founders-results">{founders.map(row=><button type="button" key={row.player} className="founders-player" onClick={()=>choose(row)}>{playerRow(row)}</button>)}</div>
  </details>
  <details className="saga-disclosure"><summary>История начислений · {state.journal.length}</summary>
   <ul className="adm-list">{state.journal.map(j=><li key={j.id}>
    <b>№{j.id} · {kindText[j.kind]} · {j.debit?'−':'+'}{j.red}</b><span className="hint">{new Date(j.at).toLocaleString('ru')}</span>
    <small>{j.name} · {who(j)}{j.amount?` · ${j.amount} ${currencyText[j.currency??'']??j.currency}`:''}{j.ref?` · ${j.ref}`:''} · {j.reason}{j.reversed?' · отменено':''}</small>
    {j.kind==='manual'&&!j.reversed&&<button type="button" className="adm-btn" onClick={()=>reverse(j)}>Отменить</button>}
   </li>)}</ul>
  </details>
 </Panel>;
}
