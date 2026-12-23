import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {AdminShell,Empty,Panel,Stat,Switch,type Confirm,type Tab} from './admin/AdminShell';
import {materials} from '../saga/gear';
import {bossState,type BossState} from '../worldBoss/client';
import {BossAdmin} from './WorldBossPanel';
import {BrotherhoodAdmin} from './Brotherhood';
import {community,CommunityError,requestRedLedger} from '../community/client';
import {redText} from '../core/redLedger';
import {acquisitionChannels,acquisitionLink} from '../core/analyticsBus';
import {FoundersAdmin} from './admin/FoundersAdmin';

const flags={
 stars_shop:'Покупки за Telegram Stars',arena_ranked:'Рейтинговая Арена',arena_team:'Командная Арена',auction_trade:'Аукцион и обмен',
 chat:'Чат',world_boss:'Мировой босс',faction_week:'Еженедельная битва сторон',premium_shop:'Покупки за платные самоцветы',
};
const sanctions={chat_mute:'Запрет чата',trade_ban:'Запрет торговли',network_ban:'Запрет сетевых функций'};
const resultText:Record<string,string>={
 ok:'Готово.',resource_spent:'Нельзя подтвердить, что выданные заряды Рога остались нетронутыми.',
 already_refunded:'Покупка уже отменена.',unknown_purchase:'Покупка не найдена.',
 sanction_role_mismatch:'Ограничение может изменить роль, которая его установила.',
 premium_requires_b5:'Покупки останутся закрыты до B5.',
};
type Feature=keyof typeof flags;
type Sanction=keyof typeof sanctions;
type Entry={id:number;occurred_at:string;actor_role:string;actor_telegram:string;kind:string;reason:string};
type Status={role:string;flags:Record<Feature,boolean>;history:Entry[]};
type Player={id:string;name:string;paidGems:number;
 orders:{operation_id:string;sku:string;price:number;amount:number;created_at:string;refunded_at:string|null}[];
 sanctions:{kind:Sanction;reason:string;expires_at:string|null;assigned_role:string}[]};

const TAPS=5,TAP_WINDOW_MS=3000;

/** Hidden entrance: five taps on the «Меню» title, then login and password checked by W066. */
export function AdminGate(){
 const [open,setOpen]=useState(false);
 const [unlocked,setUnlocked]=useState(false);
 const [login,setLogin]=useState('');
 const [password,setPassword]=useState('');
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 const taps=useRef<number[]>([]);
 useEffect(()=>{
  const tap=(event:Event)=>{
   if((event as CustomEvent).detail!=='menu')return;
   const now=Date.now();
   taps.current=[...taps.current.filter(at=>now-at<TAP_WINDOW_MS),now];
   if(taps.current.length>=TAPS){taps.current=[];setOpen(true);}
  };
  window.addEventListener('vvr:title-tap',tap);
  return ()=>window.removeEventListener('vvr:title-tap',tap);
 },[]);
 const exit=useCallback(()=>{setUnlocked(false);setOpen(false);},[]);
 if(!open)return null;
 if(unlocked)return <NetworkAdmin onExit={exit}/>;
 async function submit(event:FormEvent){
  event.preventDefault();
  setBusy(true);
  setNotice('');
  try{
   const result=await community<{status:string;until?:string}>('admin_unlock',{login,password});
   setPassword('');
   if(result.status==='ok'){setLogin('');setUnlocked(true);}
   else setNotice(result.status==='locked'?'Слишком много попыток. Повторите позже.':'Неверный логин или пароль.');
  }catch{setNotice('Вход временно недоступен.');}
  finally{setBusy(false);}
 }
 return <form className="wb-admin admin-login" onSubmit={event=>void submit(event)}>
  <label>Логин<input autoComplete="username" autoCapitalize="none" maxLength={32} required value={login} onChange={event=>setLogin(event.target.value)}/></label>
  <label>Пароль<input type="password" autoComplete="current-password" maxLength={72} required value={password} onChange={event=>setPassword(event.target.value)}/></label>
  <button className="action secondary" disabled={busy}>Войти</button>
  <button type="button" className="action secondary" onClick={()=>{setOpen(false);setNotice('');setPassword('');}}>Отмена</button>
  {notice&&<p role="status">{notice}</p>}
 </form>;
}

type Report={days:number;newPlayers:number;activePlayers:number;funnel:{m5:number;m15:number;m30:number};
 d1:{eligible:number;returned:number};d7:{eligible:number;returned:number};
 battles:Record<string,{count:number;wins:number}>;purchases:{sku:string;currency:string;count:number;total:number}[];
 errors:{code:string;count:number;players:number;example?:string}[];ads?:{started:number;confirmed:number;players:number};
 sources?:{source:string;players:number;m5:number;d1Eligible:number;d1:number}[];
 // New accounts from the server's own records (#81 C2): calendar D1 by UTC days and a return within 24 hours.
 accounts?:{coverageFrom:string|null;created:number;entered:number;firstEntry:number};
 d1Calendar?:{eligible:number;returned:number};return24h?:{eligible:number;returned:number}};
const share=(part:number,whole:number)=>whole?`${part} из ${whole} · ${Math.round(part/whole*100)} %`:'нет данных';

/** Launch metrics from W066: first-session funnel, D1/D7, battles, purchases and client errors. */
type Bot={status:string;bot:string|null;webhook:{ours:boolean;url:string;pending:number;lastError:string|null};stars:{amount?:number}|number|null;current?:string;error?:string};
type Finance={sales:number;support:number;refunds:number;test:number;testCount:number;earned:number;withdrawable:number;payers:number;pending:number;
 orders:{id:string;sku:string;stars:number;gems:number;status:string;created_at:string;telegram:string}[]};
/** Estimated owner revenue per Star in USD; Telegram's withdrawal rate is shown by Fragment and may change. */
const STAR_USD=0.013;
const orderStatus:Record<string,string>={paid:'оплачен',refunded:'возвращён',refunding:'возврат…'};
const refundText:Record<string,string>={refunded:'Stars возвращены игроку.',restored:'Telegram не выполнил возврат · самоцветы возвращены игроку.',
 gems_spent:'Самоцветы уже потрачены · возврат невозможен.',not_paid:'Заказ уже не в статусе «оплачен».',
 refund_pending:'Telegram не ответил · заказ ждёт квитанции, самоцветы удержаны. Повторите возврат позже.',
 not_refunding:'Возврат уже завершён.',gift_claimed:'Подарок из заказа уже получен · возврат невозможен.'};

/** Owner finance: bot payment webhook, Stars income, refunds and the net result. */
type RedAdmin={enabled:boolean;requestsOpen:boolean;rewardsOpen:boolean;fund:string;dailyBudget:string;minimum:string;liabilities:string;
 deposits:string;paid:string;reportsToday:number;days:{day:string;factor:number;awarded:string;players:number}[];
 queue:{id:string;units:string;status:string;created_at:string;destination:string}[]};
const redCheck:Record<string,string>={ok:'подтверждено',pending:'транзакция ещё не найдена · проверьте позже',
 invalid_hash:'неверный TXID',not_a_treasury_usdt_transfer:'это не перевод USDT казны',aborted:'перевод отменён сетью',
 wrong_asset:'не USDT',wrong_sender:'отправитель не казна',wrong_destination:'получатель не совпадает с заявкой',
 wrong_amount:'сумма не совпадает',before_approval:'перевод раньше одобрения',wrong_memo:'комментарий не vvr-w-<номер заявки>',
 duplicate:'этот TXID уже учтён',too_small:'сумма меньше 0,0001'};
/** Backed red (owner only): fund by verified deposit TXID, daily close, review queue, payout by verified TXID. */
function AdminRed(){
 const [data,setData]=useState<RedAdmin>(),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[tx,setTx]=useState('');
 const load=()=>requestRedLedger<RedAdmin>({kind:'admin'}).then(setData).catch(()=>setNotice('Реестр недоступен · войдите как владелец'));
 async function run(body:object,done?:(r:Record<string,unknown>)=>string){
  setBusy(true);setNotice('');
  try{const r=await requestRedLedger<Record<string,unknown>>(body);setNotice(done?done(r):String(r.status));await load();}
  catch{setNotice('Команда отклонена')}finally{setBusy(false)}
 }
 const explain=(r:Record<string,unknown>)=>{
  const reason=String(r.reason??r.status);
  const settled=r.settled&&typeof r.settled==='object'?String((r.settled as {status?:string}).status):'';
  return (redCheck[reason]??reason)+(settled&&settled!=='ok'?' · закрытие: '+settled:'');
 };
 const yesterday=new Date(Date.now()-86_400_000).toISOString().slice(0,10);
 useEffect(()=>{void load()// eslint-disable-line react-hooks/exhaustive-deps
 },[]);
 return <Panel title="Обеспеченные красные алмазы · USDT">
  <p className="hint">Только владелец. Пополнение фонда и выплаты подтверждаются по TXID; заявки проверяются вручную.</p>
  {data&&<div className="adm-report">
   <p>Реестр {data.enabled?'включён':'выключен'} · раздача {data.rewardsOpen?'открыта':'закрыта'} · заявки {data.requestsOpen?'открыты':'закрыты'}</p>
   <p>Фонд {redText(data.fund)} · лимит в сутки {redText(data.dailyBudget)} · обязательства {redText(data.liabilities)}</p>
   <p>Пополнено {redText(data.deposits)} · выплачено {redText(data.paid)} · отчётов флота сегодня {data.reportsToday}</p>
   {data.days.slice(0,3).map(d=><p key={d.day}>{d.day} · ×{Number(d.factor).toFixed(2)} · {redText(d.awarded)} · игроков {d.players}</p>)}
   <input aria-label="TXID" placeholder="TXID перевода USDT" value={tx} onChange={event=>setTx(event.target.value.trim())}/>
   <button type="button" className="adm-btn" disabled={busy||!tx} onClick={()=>void run({kind:'deposit',tx},explain)}>Пополнить фонд по TXID</button>
   <button type="button" className="adm-btn" disabled={busy} onClick={()=>void run({kind:'close_day',day:yesterday},
    r=>r.status==='ok'?`Закрыто ${yesterday}: ${redText(String(r.awarded??0))} · ×${Number(r.factor??0).toFixed(2)}`:String(r.status))}>Закрыть {yesterday}</button>
   {data.queue.map(q=><div key={q.id} className="admin-analytics">
    <p>{redText(q.units)} USDT · {q.status==='reviewed'?'одобрена':'на проверке'} · {q.created_at.slice(0,10)} · комментарий: vvr-w-{q.id}</p>
    {q.status==='requested'?<>
     <button type="button" className="adm-btn" disabled={busy} onClick={()=>void run({kind:'approve',operation:crypto.randomUUID(),request:q.id})}>Одобрить</button>
     <button type="button" className="adm-btn" disabled={busy} onClick={()=>void run({kind:'reject',operation:crypto.randomUUID(),request:q.id})}>Отклонить</button>
    </>:<button type="button" className="adm-btn" disabled={busy||!tx} onClick={()=>void run({kind:'payout',request:q.id,tx},explain)}>Проверить выплату по TXID</button>}
   </div>)}
  </div>}
  {notice&&<p role="status">{notice}</p>}
 </Panel>;
}

function AdminFinance({owner}:{owner:boolean}){
 const [bot,setBot]=useState<Bot>();
 const [finance,setFinance]=useState<Finance>();
 const [treasury,setTreasury]=useState<{ton:string;linkedWallets:number;verifiedWallets?:number;cryptoTon?:number}>();
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 async function load(connect=false){
  setBusy(true);setNotice('');
  try{
   const [b,f,t]=await Promise.all([community<Bot>('admin_bot',connect?{connect:true}:{}),community<Finance>('admin_finance',{days:3650}),
    community<{ton:string;linkedWallets:number;verifiedWallets?:number;cryptoTon?:number}>('admin_treasury').catch(()=>undefined)]);
   setBot(b);setFinance(f);setTreasury(t);
   if(b.status==='webhook_in_use')setNotice('У бота уже есть другой обработчик · подключение отменено, чтобы его не сломать.');
   else if(b.status==='failed')setNotice('Telegram отклонил подключение: '+(b.error??''));
  }catch{setNotice('Финансы временно недоступны. Войдите в администрирование снова.');}
  finally{setBusy(false);}
 }
 async function syncCrypto(){
  setBusy(true);
  try{const r=await community<{added:number;total:number}>('admin_crypto_sync');setNotice(`Новых поступлений · ${r.added} · всего ${r.total} TON`);}
  catch{setNotice('Сеть TON временно недоступна · попробуйте позже.');}
  finally{setBusy(false);void load();}
 }
 async function refund(order:string){
  if(busy||!window.confirm('Вернуть Stars игроку и списать начисленные самоцветы?'))return; // second confirm on purpose: real money
  setBusy(true);
  try{const r=await community<{status:string}>('admin_stars_refund',{order});setNotice(refundText[r.status]??'Возврат отклонён.');}
  catch{setNotice('Возврат не выполнен · попробуйте ещё раз.');}
  finally{setBusy(false);void load();}
 }
 const balance=typeof bot?.stars==='number'?bot.stars:bot?.stars?.amount;
 useEffect(()=>{void load()// eslint-disable-line react-hooks/exhaustive-deps
 },[]);
 return <Panel title="Покупки, возвраты и доход (Telegram Stars)">
  <div className="adm-report">
   {bot&&<>
    <p>@{bot.bot??'?'} · платежи {bot.webhook.ours?'✓':'не подключены'}{balance!==undefined?` · баланс бота ⭐ ${balance}`:''}{bot.webhook.pending?` · в очереди ${bot.webhook.pending}`:''}</p>
    {bot.webhook.lastError&&<p>Ошибка Telegram · {bot.webhook.lastError}</p>}
    {owner&&!bot.webhook.ours&&<button type="button" className="adm-btn" disabled={busy} onClick={()=>void load(true)}>Подключить приём платежей</button>}
   </>}
   {finance&&<>
    <p>Заработано ⭐ {finance.earned} · к выводу ⭐ {finance.withdrawable} ≈ ${(finance.withdrawable*STAR_USD).toFixed(2)}</p>
    <p>Продажи ⭐ {finance.sales} · поддержка ⭐ {finance.support} · возвраты ⭐ {finance.refunds} · платящих {finance.payers}</p>
    <p className="hint">К выводу — Stars старше 21 дня (правило Telegram), вывод через Fragment от 1000 ⭐; $ — оценка.{finance.testCount?` Тестовых покупок: ${finance.testCount}, в итоги не входят.`:''}</p>
    {treasury&&<p>Казна TON · <code>{treasury.ton.slice(0,6)}…{treasury.ton.slice(-6)}</code> · поступило {treasury.cryptoTon??0} TON · кошельков {treasury.verifiedWallets??0}/{treasury.linkedWallets} подтв.
     {' '}<button type="button" className="adm-btn" disabled={busy} onClick={()=>void syncCrypto()}>Проверить поступления</button></p>}
    <details className="saga-disclosure"><summary>Заказы · {finance.orders.length}</summary>
    {finance.orders.map(o=><div key={o.id}>
     <p>{new Date(o.created_at).toLocaleString()} · {o.sku} · ⭐ {o.stars} · {o.gems} самоц. · {orderStatus[o.status]??o.status} · игрок {o.telegram}</p>
     {owner&&(o.status==='paid'||o.status==='refunding')&&<button type="button" className="adm-btn" disabled={busy} onClick={()=>void refund(o.id)}>{o.status==='paid'?'Вернуть Stars':'Повторить возврат'}</button>}
    </div>)}
    </details>
   </>}
   <button type="button" className="adm-btn" disabled={busy} onClick={()=>void load()}>Обновить</button>
   {notice&&<p role="status">{notice}</p>}
  </div>
 </Panel>;
}

const passwordText:Record<string,string>={
 ok:'Логин и пароль изменены.',invalid:'Текущий пароль неверен.',
 weak_password:'Новый пароль: от 8 до 72 символов и не совпадает со старым.',
 bad_login:'Логин: 3–32 символа, латиница в нижнем регистре, цифры, «_», «.», «-».',
};

function AdminPassword(){
 const [oldPassword,setOld]=useState('');
 const [login,setLogin]=useState('');
 const [password,setPassword]=useState('');
 const [repeat,setRepeat]=useState('');
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 async function submit(event:FormEvent){
  event.preventDefault();
  if(password!==repeat){setNotice('Пароли не совпадают.');return;}
  setBusy(true);
  setNotice('');
  try{
   const result=await community<{status:string}>('admin_password',{oldPassword,login,password});
   setNotice(passwordText[result.status]??'Изменение отклонено.');
   if(result.status==='ok'){setOld('');setPassword('');setRepeat('');}
  }catch{setNotice('Изменение временно недоступно. Войдите снова.');}
  finally{setBusy(false);}
 }
 return <Panel title="Логин и пароль входа">
  <form className="adm-form" onSubmit={event=>void submit(event)}>
   <label>Текущий пароль<input type="password" autoComplete="current-password" maxLength={72} required value={oldPassword} onChange={event=>setOld(event.target.value)}/></label>
   <label>Новый логин<input autoComplete="username" autoCapitalize="none" maxLength={32} required value={login} onChange={event=>setLogin(event.target.value)}/></label>
   <label>Новый пароль<input type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={password} onChange={event=>setPassword(event.target.value)}/></label>
   <label>Повторите пароль<input type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={repeat} onChange={event=>setRepeat(event.target.value)}/></label>
   <button className="adm-btn" disabled={busy}>Сохранить</button>
   {notice&&<p role="status">{notice}</p>}
  </form>
 </Panel>;
}

type StarsStep={sku:string;views:number;invoices:number;clientPaid:number;clientCancelled:number;clientFailed:number;paid:number;mailed:number;claimed:number;refunded:number;stars:number};
type MeasureReport={shop:{opens:{shop:number;chest:number;sessions:number;players:number};stars:StarsStep[];game:{currency:string;count:number;total:number}[]};
 realm:{opens:Record<string,{players:number;first:number}>;starts:number;startsFirst:number;finishes:number;wins:number};
 chapter:{claims:number;first:number;repeat:number;gems:number;players:number}};
const bands=['0-4','5-24','25-99','100-999','1000+'];
/** #81 measurements: the Stars funnel per SKU linked by order (the client callback is shown apart and is not a payment),
 * in-game purchases by currency, Царство тьмы and chapter rewards. Read-only. */
function Measures({days,scope}:{days:number;scope:'real'|'test'|'all'}){
 const [m,setM]=useState<MeasureReport|null>();
 useEffect(()=>{setM(undefined);void community<MeasureReport>('admin_measures',{days,scope}).then(setM).catch(()=>setM(null))},[days,scope]);
 if(m===undefined)return <p>Замеры загружаются…</p>;
 if(m===null)return <p>Замеры временно недоступны.</p>;
 return <>
  <h3>Воронка Лавки · Stars</h3>
  <p>Открытий · Лавка {m.shop.opens.shop} · сундук {m.shop.opens.chest} · сессий {m.shop.opens.sessions} · игроков {m.shop.opens.players}</p>
  {m.shop.stars.length?m.shop.stars.map(s=><p key={s.sku}>{s.sku} · показ {s.views} → счёт {s.invoices} → клиент: оплачено {s.clientPaid}, отказ {s.clientCancelled}, ошибка {s.clientFailed} → сервер: оплачено {s.paid} → письмо {s.mailed} → забрано {s.claimed} · возврат {s.refunded} · {s.stars} ⭐</p>)
   :<p>Показов и счетов пока нет.</p>}
  <p><small>«Клиент: оплачено» — ответ окна Telegram, не оплата. Оплата — только подтверждение сервера.</small></p>
  <h3>Покупки за игровую валюту</h3>
  {m.shop.game.length?m.shop.game.map(g=><p key={g.currency}>{g.currency==='gold'?'золото':g.currency==='paid_gems'?'самоцветы аккаунта':g.currency==='gems'?'самоцветы':g.currency} · {g.count} шт. · {g.total}</p>):<p>Нет покупок.</p>}
  <h3>Царство тьмы</h3>
  <p>Открыли экран (игроков по запасу Хаосита) · {bands.map(b=>`${b}: ${m.realm.opens[b]?.players??0}`).join(' · ')}</p>
  <p>Начато походов · {m.realm.starts} (первых проходов {m.realm.startsFirst}) · завершено · {m.realm.finishes} · побед {m.realm.wins}</p>
  <h3>Награды главы</h3>
  <p>Получено · {m.chapter.claims} (первых {m.chapter.first}, повторных {m.chapter.repeat}) · самоцветов {m.chapter.gems} · игроков {m.chapter.players}</p>
 </>;
}

type AdPeriod={attempts:number;postbacks:number;valued:number;nonValued:number;gameDone:number;rewarded:number;viewers:number;players:number;
 priced:number;revenue:number|null;confirmedNotRewarded:number;
 outcomes:{done:number;notShown:number;stalled:number;lateDone:number;sdkError:number;unknown:number}};
type AdReport={periods:{day:AdPeriod;week:AdPeriod;month:AdPeriod};places:{place:string;attempts:number;rewarded:number;priced:number;revenue:number|null}[]};
/** Revenue as the network reports it; without a price from the network this is «нет данных», never a zero. */
export const adRevenueText=(p:{priced:number;revenue:number|null})=>p.priced>0&&p.revenue!==null?
 `$${Number(p.revenue).toFixed(Number(p.revenue)<1?4:2)} (цена в ${p.priced} показах)`:'нет данных';
/** Monetag income and how shows ended: day, 7 and 30 days (ТЗ14). */
function AdRevenue({scope}:{scope:'real'|'test'|'all'}){
 const [r,setR]=useState<AdReport|null>();
 useEffect(()=>{setR(undefined);void community<AdReport>('admin_ads',{scope}).then(setR).catch(()=>setR(null))},[scope]);
 if(r===undefined)return <p>Реклама · загрузка…</p>;
 if(r===null)return <p>Доход рекламы временно недоступен.</p>;
 const cols=[['Сутки',r.periods.day],['7 дней',r.periods.week],['30 дней',r.periods.month]] as const;
 const row=(name:string,get:(p:AdPeriod)=>string|number)=><tr key={name}><th scope="row">{name}</th>{cols.map(([c,p])=><td key={c}>{get(p)}</td>)}</tr>;
 return <div className="adm-ads">
  <table className="adm-table"><caption>Доход и показы рекламы</caption>
   <thead><tr><th/>{cols.map(([c])=><th key={c} scope="col">{c}</th>)}</tr></thead>
   <tbody>
    {row('Доход',p=>adRevenueText(p))}
    {row('Начато',p=>p.attempts)}
    {row('Подтверждено сетью',p=>p.postbacks)}
    {row('Платных (valued)',p=>p.valued)}
    {row('Награждено',p=>p.rewarded)}
    {row('Зрителей',p=>p.viewers)}
    {row('Сеть подтвердила, награды нет',p=>p.confirmedNotRewarded)}
    {row('Досмотрено (устройство)',p=>p.outcomes.done+p.outcomes.lateDone)}
    {row('Закрыто / не показано',p=>p.outcomes.notShown)}
    {row('Нет ответа SDK',p=>p.outcomes.stalled)}
    {row('Ошибка SDK',p=>p.outcomes.sdkError)}
    {row('Без отчёта устройства',p=>p.outcomes.unknown)}
   </tbody></table>
  {r.places.length>0&&<p>За 30 дней по местам · {r.places.map(x=>`${x.place} ${x.rewarded}/${x.attempts} · ${adRevenueText(x)}`).join(' · ')}</p>}
  {r.periods.month.attempts>0&&r.periods.month.priced===0&&<p><small>Monetag не передаёт цену показа: допишите в конец адреса postback
   {' '}<code>{'&price={estimated_price}'}</code>.</small></p>}
 </div>;
}

function AcquisitionLinks(){
 const [channel,setChannel]=useState<string>('threads');
 const [copyStatus,setCopyStatus]=useState('');
 const link=acquisitionLink(channel);
 async function copy(){
  try{await navigator.clipboard.writeText(link);setCopyStatus('Ссылка скопирована.');}
  catch{setCopyStatus('Выделите и скопируйте ссылку вручную.');}
 }
 return <details>
  <summary>Ссылки для продвижения</summary>
  <p><small>Учитывается источник первого входа в игру, а не все клики по ссылке.</small></p>
  <label>Площадка <select value={channel} onChange={event=>{setChannel(event.target.value);setCopyStatus('');}}>
   {acquisitionChannels.map(item=><option value={item.id} key={item.id}>{item.label}</option>)}
  </select></label>
  <label>Ссылка <input readOnly value={link} onFocus={event=>event.currentTarget.select()}/></label>
  <button type="button" className="action secondary" onClick={()=>void copy()}>Копировать ссылку</button>
  {copyStatus&&<p role="status">{copyStatus}</p>}
 </details>;
}

function AdminAnalytics(){
 const [days,setDays]=useState(14);
 const [scope,setScope]=useState<'real'|'test'|'all'>('real');
 const [report,setReport]=useState<Report>();
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 async function load(range:number,which=scope){
  setDays(range);setScope(which);setBusy(true);setNotice('');
  try{setReport(await community<Report>('admin_analytics',{days:range,scope:which}));}
  catch{setNotice('Отчёт временно недоступен. Войдите в администрирование снова.');}
  finally{setBusy(false);}
 }
 useEffect(()=>{void load(14,'real')// eslint-disable-line react-hooks/exhaustive-deps
 },[]);
 return <Panel title="Аналитика">
  <div className="adm-chips">{([['real','Реальные игроки'],['test','Тестовые'],['all','Все']] as const).map(([id,name])=>
   <button type="button" key={id} disabled={busy} aria-pressed={scope===id} onClick={()=>void load(days,id)}>{name}</button>)}</div>
  <div className="adm-chips">
   {[1,7,14,30].map(range=><button type="button" key={range} disabled={busy}
    aria-pressed={days===range} onClick={()=>void load(range)}>{range===1?'Сутки':range+' дн.'}</button>)}</div>
  <div className="adm-report">
   {report&&<>
    <p>Новых игроков · {report.newPlayers} · активных · {report.activePlayers}</p>
    <p>Первая сессия ≥5 мин · {share(report.funnel.m5,report.newPlayers)}</p>
    <p>≥15 мин · {share(report.funnel.m15,report.newPlayers)}</p>
    <p>≥30 мин · {share(report.funnel.m30,report.newPlayers)}</p>
    {report.accounts&&<p>Новых аккаунтов · {report.accounts.created} · со входом {report.accounts.entered} · первый вход подтверждён {report.accounts.firstEntry}{report.accounts.coverageFrom?` · учёт с ${report.accounts.coverageFrom.slice(0,10)}`:''}</p>}
    {report.d1Calendar&&<p>D1 календарный (UTC) · {share(report.d1Calendar.returned,report.d1Calendar.eligible)}</p>}
    {report.return24h&&<p>Повторный вход за 24 ч · {share(report.return24h.returned,report.return24h.eligible)}</p>}
    <p>Вернулись на 7-й день · {share(report.d7.returned,report.d7.eligible)}</p>
    <h3>Откуда пришли</h3>
    {report.sources?.length?report.sources.map(x=><p key={x.source}>{x.source==='direct'?'напрямую':x.source==='referral'?'приглашение Братства':x.source} · {x.players} · ≥5 мин {share(x.m5,x.players)} · 1-й день {share(x.d1,x.d1Eligible)}</p>):<p>Новых игроков пока нет.</p>}
    <AcquisitionLinks/>
    <h3>Бои</h3>
    {Object.keys(report.battles).length?Object.entries(report.battles).map(([mode,b])=><p key={mode}>{mode} · {b.count} · побед {share(b.wins,b.count)}</p>):<p>Боёв пока нет.</p>}
    <h3>Покупки</h3>
    {report.purchases.length?report.purchases.map(p=><p key={p.sku+p.currency}>{p.sku} · {p.currency} · {p.count} шт. · {p.total}</p>):<p>Покупок пока нет.</p>}
    <h3>Реклама</h3>
    {report.ads?<p>Начато просмотров · {report.ads.started} · подтверждено сетью · {report.ads.confirmed} · игроков · {report.ads.players}</p>:<p>Нет данных.</p>}
    <AdRevenue scope={scope}/>
    <Measures days={days} scope={scope}/>
    <h3>Ошибки клиента</h3>
    {report.errors.length?report.errors.map(e=><p key={e.code}>{e.code} · {e.count} раз · игроков {e.players}{e.example?' · '+e.example:''}</p>):<p>Ошибок нет.</p>}
   </>}
   {notice&&<p role="status">{notice}</p>}
  </div>
 </Panel>;
}


const giftKeys:[string,string][]=[['gold','Золото'],['gems','Самоцветы'],['chaosite','Хаосит'],['horn','Заряды Рога Трофеев'],['tokens','Жетоны Арены'],
 ['res.seal','Печати призыва'],['res.shard','Осколки реликвий'],['res.ess','Тёмная эссенция'],
 ...Object.entries(materials).filter(([id])=>id!=='dusk'&&id!=='pearl').map(([id,m])=>['mats.'+id,m.name] as [string,string])];
const giftName=Object.fromEntries(giftKeys);
type Gift=Record<string,number|Record<string,number>>;
const giftText=(g:Gift)=>Object.entries(g).flatMap(([k,v])=>typeof v==='number'?[`${giftName[k]??k} × ${v.toLocaleString('ru')}`]:
 Object.entries(v).map(([i,n])=>`${giftName[k+'.'+i]??i} × ${n.toLocaleString('ru')}`)).join(', ')||'без подарка';
type GiftRow={key:string;qty:string};
const blankGift=():GiftRow[]=>[{key:'gold',qty:''},{key:'gems',qty:''},{key:'res.seal',qty:''}];
/** Turns the editor rows into a whitelist gift; the server checks it again (vvr.admin_gift_valid). */
function buildGift(rows:GiftRow[]):{payload:Gift}|{error:string}{
 const payload:Gift={},used=new Set<string>();
 for(const row of rows){
  if(!row.qty.trim())continue;
  const n=Number(row.qty);
  if(!Number.isSafeInteger(n)||n<1)return {error:'Количество — целое число больше нуля.'};
  if(used.has(row.key))return {error:'Выберите разные награды в строках.'};used.add(row.key);
  const [group,id]=row.key.split('.');
  if(id){const box=(payload[group]??={}) as Record<string,number>;box[id]=n}else payload[group]=n;
 }
 return {payload};
}
function GiftRows({rows,setRows}:{rows:GiftRow[];setRows:(rows:GiftRow[])=>void}){
 return <>
  {rows.map((row,i)=><div className="adm-row" key={i}>
   <label>Награда<select value={row.key} onChange={e=>setRows(rows.map((x,j)=>j===i?{...x,key:e.target.value}:x))}>
    {giftKeys.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
   <label>Количество<input inputMode="numeric" value={row.qty} placeholder="0" onChange={e=>setRows(rows.map((x,j)=>j===i?{...x,qty:e.target.value.replace(/\D/g,'')}:x))}/></label>
  </div>)}
  {rows.length<6&&<button type="button" className="adm-btn" onClick={()=>setRows([...rows,{key:'chaosite',qty:''}])}>+ Ещё награда</button>}
 </>;
}
type MailTarget='one'|'list'|'active'|'all';
const targets:[MailTarget,string][]=[['one','Одному игроку'],['list','Списку ID'],['active','Активным за 7 дней'],['all','Всем игрокам']];
type Sent={id:string;subject:string;target:MailTarget;payload:Gift;recipients:number;claimed:number;createdAt:string;expiresAt:string;by:string};
/** Hand-made letters and gifts, like the TERRITORY mail tab. The server checks the role, logs it, and the game grants each gift once. */
function AdminMailTab({confirm,owner,preset}:{confirm:Confirm;owner:boolean;preset?:string}){
 const [target,setTarget]=useState<MailTarget>(preset?'one':'active');
 const [ids,setIds]=useState(preset??'');
 const [subject,setSubject]=useState('');
 const [body,setBody]=useState('');
 const [days,setDays]=useState('14');
 const [rows,setRows]=useState(blankGift);
 const [error,setError]=useState('');
 const [history,setHistory]=useState<Sent[]>();
 const refresh=useCallback(()=>community<Sent[]>('admin_mail_history').then(setHistory).catch(()=>setHistory([])),[]);
 useEffect(()=>{void refresh()},[refresh]);
 function submit(event:FormEvent){
  event.preventDefault();setError('');
  const telegram=ids.split(/[\s,;]+/).filter(Boolean);
  if(!subject.trim()||!body.trim())return setError('Заполните тему и текст письма.');
  if((target==='one'&&telegram.length!==1)||(target==='list'&&(telegram.length<1||telegram.length>500))||
   (target==='one'||target==='list')&&telegram.some(t=>!/^[1-9][0-9]{0,15}$/.test(t)))return setError('Укажите Telegram ID цифрами (для списка — через запятую или пробел).');
  const gift=buildGift(rows);if('error' in gift)return setError(gift.error);
  const payload=gift.payload;
  const life=Number(days);if(!Number.isSafeInteger(life)||life<1||life>90)return setError('Срок письма — от 1 до 90 дней.');
  const who=target==='one'?`игроку ${telegram[0]}`:target==='list'?`${telegram.length} игрокам из списка`:target==='all'?'ВСЕМ игрокам':'всем, кто играл за 7 дней';
  const operationId=crypto.randomUUID();
  confirm(`Отправить письмо «${subject.trim()}» ${who}? Подарок: ${giftText(payload)}. Срок: ${life} дн.`,async()=>{
   const r=await community<{status:string;sent:number}>('admin_mail_send',{operationId,target,subject:subject.trim(),body:body.trim(),payload,
    ...(target==='one'||target==='list'?{telegram}:{})}).catch(()=>{throw new Error('Отправка отклонена: проверьте ID и права роли')});
   setSubject('');setBody('');setRows(rows.map(x=>({...x,qty:''})));void refresh();
   return `Письмо отправлено · получателей: ${r.sent}`;
  });
 }
 return <>
  <Panel title="Новое письмо или подарок">
   <form className="adm-form" onSubmit={submit}>
    <div className="adm-chips">{targets.map(([id,name])=><button type="button" key={id} aria-pressed={target===id}
     disabled={(id==='all'||id==='active')&&!owner} onClick={()=>setTarget(id)}>{name}</button>)}</div>
    {(target==='one'||target==='list')&&<label>{target==='one'?'Telegram ID игрока':'Telegram ID через запятую (до 500)'}
     {target==='one'?<input inputMode="numeric" value={ids} onChange={e=>setIds(e.target.value)}/>:<textarea value={ids} onChange={e=>setIds(e.target.value)}/>}</label>}
    <label>Тема<input maxLength={80} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Еженедельный подарок"/></label>
    <label>Текст<textarea maxLength={1000} value={body} onChange={e=>setBody(e.target.value)} placeholder="Спасибо, что играете в VIKING VS ROME!"/></label>
    <h3>Подарок (необязательно)</h3>
    <GiftRows rows={rows} setRows={setRows}/>
    <label>Срок хранения в почте, дней<input inputMode="numeric" value={days} onChange={e=>setDays(e.target.value.replace(/\D/g,''))}/></label>
    <p className="hint">Обеспеченные красные алмазы (USDT) почтой не отправляются. Игрок получает подарок один раз, повторное начисление невозможно.</p>
    {error&&<p className="adm-error">{error}</p>}
    <button className="adm-primary">Отправить</button>
   </form>
  </Panel>
  <Panel title="Отправленные письма" right={<button type="button" className="adm-btn" onClick={()=>void refresh()}>Обновить</button>}>
   {!history?<Empty text="Загрузка…"/>:!history.length?<Empty text="Писем пока не было."/>:<ul className="adm-list">{history.map(m=><li key={m.id}>
    <b>{m.subject}</b><span>{m.claimed}/{m.recipients}</span>
    <small>{new Date(m.createdAt).toLocaleString('ru')} · {targets.find(t=>t[0]===m.target)?.[1]} · {giftText(m.payload)} · до {new Date(m.expiresAt).toLocaleDateString('ru')}</small>
   </li>)}</ul>}
  </Panel>
 </>;
}

type Promo={id:string;code:string;subject:string;payload:Gift;maxUses:number;uses:number;testUses:number;active:boolean;
 startsAt:string;expiresAt:string;mailDays:number;createdAt:string;by:string};
const promoState=(c:Promo)=>!c.active?'отключён':Date.parse(c.expiresAt)<=Date.now()?'истёк':c.uses>=c.maxUses?'исчерпан':'действует';
/** Gift promo codes. The owner creates a code with a whitelist gift, a use limit and a validity period; a player enters it in Mail
 * and receives an ordinary administration letter with the gift (once per player). Other roles see the list only. */
function AdminPromo({confirm,owner}:{confirm:Confirm;owner:boolean}){
 const [code,setCode]=useState('');
 const [subject,setSubject]=useState('Подарок по промокоду');
 const [body,setBody]=useState('Спасибо, что играете в VIKING VS ROME!');
 const [maxUses,setMaxUses]=useState('1000');
 const [days,setDays]=useState('7');
 const [rows,setRows]=useState(blankGift);
 const [error,setError]=useState('');
 const [list,setList]=useState<Promo[]>();
 const refresh=useCallback(()=>community<Promo[]>('admin_promo_list').then(setList).catch(()=>setList([])),[]);
 useEffect(()=>{void refresh()},[refresh]);
 function submit(event:FormEvent){
  event.preventDefault();setError('');
  const name=code.trim().toUpperCase();
  if(!/^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$/.test(name))return setError('Код — 4–24 символа: латинские буквы, цифры и дефис (не в начале и не в конце).');
  if(!subject.trim()||!body.trim())return setError('Заполните тему и текст письма.');
  const gift=buildGift(rows);if('error' in gift)return setError(gift.error);
  if(!Object.keys(gift.payload).length)return setError('Добавьте подарок: промокод без подарка не создаётся.');
  const uses=Number(maxUses),life=Number(days);
  if(!Number.isSafeInteger(uses)||uses<1||uses>1_000_000)return setError('Лимит активаций — от 1 до 1 000 000.');
  if(!Number.isSafeInteger(life)||life<1||life>365)return setError('Срок действия — от 1 до 365 дней.');
  const operationId=crypto.randomUUID();
  confirm(`Создать промокод ${name}? Подарок: ${giftText(gift.payload)}. Активаций: до ${uses.toLocaleString('ru')}, по одной на игрока. Действует ${life} дн.`,async()=>{
   await community('admin_promo_create',{operationId,code:name,subject:subject.trim(),body:body.trim(),payload:gift.payload,maxUses:uses,days:life,mailDays:14})
    .catch((e:unknown)=>{throw new Error(e instanceof CommunityError&&e.status===409?'Такой код уже есть':'Создание отклонено: проверьте поля и права роли')});
   setCode('');setRows(blankGift());void refresh();
   return `Промокод ${name} создан`;
  });
 }
 const toggle=(c:Promo)=>confirm(`${c.active?'Отключить':'Включить'} промокод ${c.code}?`,async()=>{
  await community('admin_promo_toggle',{id:c.id,active:!c.active}).catch(()=>{throw new Error('Действие отклонено')});
  void refresh();return c.active?'Промокод отключён':'Промокод включён';
 });
 return <>
  {owner&&<Panel title="Новый промокод">
   <form className="adm-form" onSubmit={submit}>
    <label>Код<input value={code} maxLength={24} autoCapitalize="characters" spellCheck={false} placeholder="VIKING2026"
     onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g,''))}/></label>
    <label>Тема письма<input maxLength={80} value={subject} onChange={e=>setSubject(e.target.value)}/></label>
    <label>Текст письма<textarea maxLength={1000} value={body} onChange={e=>setBody(e.target.value)}/></label>
    <h3>Подарок</h3>
    <GiftRows rows={rows} setRows={setRows}/>
    <div className="adm-row">
     <label>Лимит активаций<input inputMode="numeric" value={maxUses} onChange={e=>setMaxUses(e.target.value.replace(/\D/g,''))}/></label>
     <label>Действует, дней<input inputMode="numeric" value={days} onChange={e=>setDays(e.target.value.replace(/\D/g,''))}/></label>
    </div>
    <p className="hint">Игрок вводит код в Почте и получает обычное письмо администрации с подарком — один раз на аккаунт. Обеспеченные красные алмазы (USDT) промокодом не выдаются.</p>
    {error&&<p className="adm-error">{error}</p>}
    <button className="adm-primary">Создать промокод</button>
   </form>
  </Panel>}
  <Panel title="Промокоды" right={<button type="button" className="adm-btn" onClick={()=>void refresh()}>Обновить</button>}>
   {!list?<Empty text="Загрузка…"/>:!list.length?<Empty text="Промокодов пока нет."/>:<ul className="adm-list">{list.map(c=><li key={c.id}>
    <b>{c.code} <span className={'adm-tag '+(promoState(c)==='действует'?'pay':'ban')}>{promoState(c)}</span></b>
    <span>{c.uses}/{c.maxUses}</span>
    <small>{giftText(c.payload)} · до {new Date(c.expiresAt).toLocaleDateString('ru')}{c.testUses?` · из них тестовых: ${c.testUses}`:''} · создал {c.by}</small>
    {owner&&<button type="button" className="adm-btn" onClick={()=>toggle(c)}>{c.active?'Отключить':'Включить'}</button>}
   </li>)}</ul>}
  </Panel>
 </>;
}

type Row={id:string;telegram:string;name:string;created:string;last_seen:string|null;stage:number|null;paid_gems:number;test:boolean;sanctions:number;paying:boolean};
const filters:[string,string][]=[['all','Все'],['real','Реальные'],['test','Тестовые'],['sanctioned','С ограничениями'],['paying','Платящие']];
const ago=(iso:string|null)=>{if(!iso)return 'не заходил';const m=Math.round((Date.now()-Date.parse(iso))/60000);return m<60?m+' мин назад':m<1440?Math.round(m/60)+' ч назад':Math.round(m/1440)+' дн. назад'};
/** Player list with search and filters; a row opens the profile with every management action. */
function AdminPlayers({confirm,role,onGift}:{confirm:Confirm;role:string;onGift:(telegram:string)=>void}){
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('all');
 const [rows,setRows]=useState<Row[]>();
 const [open,setOpen]=useState<Row>();
 const load=useCallback((q:string,f:string)=>{setRows(undefined);return community<Row[]>('admin_players',{...(q?{query:q}:{}),filter:f}).then(setRows).catch(()=>setRows([]))},[]);
 useEffect(()=>{void load('','all')},[load]);
 if(open)return <AdminProfile row={open} role={role} confirm={confirm} onBack={()=>{setOpen(undefined);void load(query,filter)}} onGift={onGift}/>;
 return <Panel title="Игроки">
  <form className="adm-row" onSubmit={e=>{e.preventDefault();void load(query.trim(),filter)}}>
   <label>Имя или Telegram ID<input value={query} maxLength={64} onChange={e=>setQuery(e.target.value)}/></label>
   <button className="adm-primary">Найти</button>
  </form>
  <div className="adm-chips">{filters.map(([id,name])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>{setFilter(id);void load(query.trim(),id)}}>{name}</button>)}</div>
  {!rows?<Empty text="Загрузка…"/>:!rows.length?<Empty text="Никого не найдено."/>:<div className="adm-list">{rows.map(r=><button type="button" key={r.id} onClick={()=>setOpen(r)}>
   <b>{r.name}{r.test&&<span className="adm-tag test">тест</span>}{r.sanctions>0&&<span className="adm-tag ban">огр.</span>}{r.paying&&<span className="adm-tag pay">покупки</span>}</b>
   <span>{r.stage?'этап '+r.stage:''}</span>
   <small>ID {r.telegram} · {ago(r.last_seen)} · платных самоцветов {r.paid_gems}</small>
  </button>)}</div>}
 </Panel>;
}

function AdminProfile({row,role,confirm,onBack,onGift}:{row:Row;role:string;confirm:Confirm;onBack:()=>void;onGift:(telegram:string)=>void}){
 const [player,setPlayer]=useState<Player|null>();
 const [test,setTest]=useState(row.test);
 const [amount,setAmount]=useState('');
 const [reason,setReason]=useState('');
 const [sanction,setSanction]=useState<Sanction>('chat_mute');
 const [expires,setExpires]=useState('');
 const reload=useCallback(()=>community<Player|null>('admin_find_player',{telegramId:row.telegram}).then(setPlayer).catch(()=>setPlayer(null)),[row.telegram]);
 useEffect(()=>{void reload()},[reload]);
 const apply=(kind:string,payload:object,question:string)=>{
  if(reason.trim().length<3)return void confirm('Сначала укажите причину (от 3 символов) — она попадёт в журнал.',async()=>'Укажите причину');
  const operationId=crypto.randomUUID();
  confirm(question,async()=>{const r=await community<{status:string}>('admin_apply',{kind,payload,reason:reason.trim(),operationId});
   await reload();if(r.status!=='ok')throw new Error(resultText[r.status]??'Операция отклонена');setReason('');return resultText.ok});
 };
 return <>
  <button type="button" className="adm-btn" onClick={onBack}>← Все игроки</button>
  <Panel title={row.name} right={<span className="hint">ID {row.telegram}</span>}>
   <div className="adm-grid">
    <Stat label="Последний вход" value={ago(row.last_seen)}/><Stat label="Этап" value={row.stage??'—'}/>
    <Stat label="Платные самоцветы" value={player?.paidGems??row.paid_gems}/><Stat label="В игре с" value={new Date(row.created).toLocaleDateString('ru')}/>
   </div>
   <Switch label="Тестовый аккаунт" hint="Не учитывается в обычной аналитике прогрессии" on={test} onToggle={()=>confirm(
    `${test?'Вернуть':'Отметить'} ${row.name} ${test?'в реальные игроки':'как тестовый аккаунт'}?`,async()=>{
     const r=await community<{test:boolean}>('admin_mark_test',{player:row.id,test:!test});setTest(r.test);return r.test?'Отмечен как тестовый':'Учитывается как реальный игрок'})}/>
   <button type="button" className="adm-primary" onClick={()=>onGift(row.telegram)}>✉️ Отправить письмо или подарок</button>
  </Panel>
  <Panel title="Управление">
   <label>Причина действия (обязательно, попадёт в журнал)<input maxLength={280} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   <div className="adm-row">
    <label>Компенсация платными самоцветами<input inputMode="numeric" value={amount} onChange={e=>setAmount(e.target.value.replace(/\D/g,''))}/></label>
    <button type="button" className="adm-btn" disabled={!Number(amount)} onClick={()=>apply('credit',{player:row.id,amount:Number(amount)},
     `Начислить ${row.name} ${amount} платных самоцветов как компенсацию?`)}>Начислить</button>
   </div>
   <h3>Ограничения</h3>
   {player?.sanctions.length?player.sanctions.map(s=><div className="adm-row" key={s.kind}>
    <p>{sanctions[s.kind]} · {s.expires_at?'до '+new Date(s.expires_at).toLocaleString('ru'):'бессрочно'} · {s.reason}</p>
    <button type="button" className="adm-btn" disabled={s.assigned_role!==role} onClick={()=>apply('lift',{player:row.id,kind:s.kind},`Снять «${sanctions[s.kind]}» с ${row.name}?`)}>Снять</button>
   </div>):<p className="hint">Ограничений нет.</p>}
   <div className="adm-row">
    <label>Ограничение<select value={sanction} onChange={e=>setSanction(e.target.value as Sanction)}>
     {Object.entries(sanctions).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
    <label>До (пусто — бессрочно)<input type="datetime-local" value={expires} onChange={e=>setExpires(e.target.value)}/></label>
    <button type="button" className="adm-btn danger" onClick={()=>{
     const at=expires?new Date(expires):null;
     if(at&&!(at.getTime()>Date.now()))return confirm('Дата окончания должна быть в будущем.',async()=>'Исправьте дату');
     apply('sanction',{player:row.id,kind:sanction,expiresAt:at?.toISOString()??null},`Установить «${sanctions[sanction]}» для ${row.name} ${at?'до '+at.toLocaleString('ru'):'бессрочно'}?`);
    }}>Установить</button>
   </div>
   {!!player?.orders.length&&<><h3>Покупки</h3><ul className="adm-list">{player.orders.map(o=><li key={o.operation_id}>
    <b>{o.sku} · {o.price}</b>{o.refunded_at?<span className="hint">отменена</span>:<button type="button" className="adm-btn"
     onClick={()=>apply('cancel_purchase',{player:row.id,purchase:o.operation_id},`Отменить покупку ${o.sku} и вернуть ${o.price} самоцветов?`)}>Отменить</button>}
    <small>{new Date(o.created_at).toLocaleString('ru')}</small></li>)}</ul></>}
  </Panel>
 </>;
}

function AdminMain({status,confirm,onStatus,go}:{status:Status;confirm:Confirm;onStatus:(s:Status)=>void;go:(t:Tab)=>void}){
 const [today,setToday]=useState<Report>();const [week,setWeek]=useState<Report>();
 useEffect(()=>{void community<Report>('admin_analytics',{days:1,scope:'real'}).then(setToday).catch(()=>undefined);
  void community<Report>('admin_analytics',{days:7,scope:'real'}).then(setWeek).catch(()=>undefined)},[]);
 const toggle=(name:Feature)=>confirm(`${status.flags[name]?'Выключить':'Включить'} «${flags[name]}» для всех игроков?`,async()=>{
  const r=await community<{status:string}>('admin_apply',{kind:'flag',operationId:crypto.randomUUID(),reason:'Переключено в админ-панели',
   payload:{name,enabled:!status.flags[name]}});
  onStatus(await community<Status>('admin_status'));
  if(r.status!=='ok')throw new Error(resultText[r.status]??'Отклонено');return resultText.ok;
 });
 const purchases=(r?:Report)=>r?r.purchases.reduce((n,p)=>n+p.count,0):'…';
 return <>
  <Panel title="Сегодня · реальные игроки">
   <div className="adm-grid">
    <Stat label="Активных" value={today?.activePlayers??'…'}/><Stat label="Новых" value={today?.newPlayers??'…'}/>
    <Stat label="Покупок" value={purchases(today)}/><Stat label="Рекламы досмотрено" value={today?.ads?.confirmed??'…'}/>
   </div>
  </Panel>
  <Panel title="За 7 дней" right={<button type="button" className="adm-btn" onClick={()=>go('stats')}>Подробно</button>}>
   <div className="adm-grid">
    <Stat label="Активных" value={week?.activePlayers??'…'}/><Stat label="Новых" value={week?.newPlayers??'…'}/>
    <Stat label="D1 календарный (UTC)" value={week?.d1Calendar?share(week.d1Calendar.returned,week.d1Calendar.eligible):'…'}/>
    <Stat label="Повторный вход за 24 ч" value={week?.return24h?share(week.return24h.returned,week.return24h.eligible):'…'}/><Stat label="Покупок" value={purchases(week)}/>
   </div>
  </Panel>
  <Panel title="Быстрые действия">
   <div className="adm-row">
    <button type="button" className="adm-primary" onClick={()=>go('mail')}>✉️ Подарок игрокам</button>
    <button type="button" className="adm-btn" onClick={()=>go('players')}>👥 Найти игрока</button>
    <button type="button" className="adm-btn" onClick={()=>go('events')}>⚔️ Мировой босс</button>
   </div>
  </Panel>
  <Panel title="Игровые функции">
   {(Object.keys(flags) as Feature[]).filter(name=>name!=='faction_week'||Object.hasOwn(status.flags,name)).map(name=><Switch key={name} label={flags[name]} on={!!status.flags[name]}
    disabled={name==='premium_shop'&&!status.flags[name]} onToggle={()=>toggle(name)}/>)}
   <p className="hint">Продажи за Stars и платные самоцветы открываются только с решения владельца.</p>
  </Panel>
 </>;
}

/** Events: today's world boss (start, stop, settings) and the Brotherhood switch. */
function AdminEvents(){
 const [state,setState]=useState<BossState|null>();
 useEffect(()=>{void bossState().then(setState).catch(()=>setState(null))},[]);
 return <>
  <Panel title="Мировой босс">
   <p className="hint">Новый босс запускается сам раз в сутки; здоровье считается по числу активных игроков. Здесь можно запустить своего или завершить текущего.</p>
   {state===undefined?<Empty text="Загрузка…"/>:!state?<Empty text="Сервер мирового босса недоступен."/>:!state.isAdmin?<Empty text="Ваш Telegram ID не в списке администраторов босса."/>
    :<div className="wb-admin"><BossAdmin state={state} onState={setState} brotherhood={false}/></div>}
  </Panel>
  <Panel title="Братство (приглашения)"><BrotherhoodAdmin/></Panel>
 </>;
}

function AdminLog({status}:{status:Status}){
 const [more,setMore]=useState<Entry[]>([]);
 const [end,setEnd]=useState(false);
 async function older(){
  const before=[...status.history,...more].at(-1)?.id;if(!before)return;
  const page=await community<Status>('admin_status',{before}).catch(()=>undefined);
  if(page?.history.length)setMore(m=>[...m,...page.history]);else setEnd(true);
 }
 return <>
  <Panel title="Журнал действий администрации">
   <ul className="adm-list">{[...status.history,...more].map(e=><li key={e.id}>
    <b>{kindName[e.kind]??e.kind}</b><span className="hint">{new Date(e.occurred_at).toLocaleString('ru')}</span>
    <small>{e.actor_role} · {e.actor_telegram} · {e.reason}</small></li>)}</ul>
   {!end&&status.history.length>=30&&<button type="button" className="adm-btn" onClick={()=>void older()}>Предыдущие записи</button>}
  </Panel>
  <AdminPassword/>
 </>;
}
const kindName:Record<string,string>={mail:'Письмо / подарок',credit:'Компенсация',sanction:'Ограничение',lift:'Снятие ограничения',flag:'Функция игры',
 cancel_purchase:'Отмена покупки',search:'Поиск игрока',login:'Вход',password_changed:'Смена пароля',stars_refund:'Возврат Stars',test_account:'Тестовый аккаунт',
 founders_global:'S$s FOUNDERS · выключатель',founders_access:'S$s FOUNDERS · личный выключатель'};

export function NetworkAdmin({onExit}:{onExit:()=>void}){
 const [status,setStatus]=useState<Status>();
 const [giftTo,setGiftTo]=useState<string>();
 useEffect(()=>{
  const abort=new AbortController();
  void community<Status>('admin_status',{},abort.signal).then(setStatus,()=>{if(!abort.signal.aborted)onExit();});
  return ()=>abort.abort();
 },[onExit]);
 if(!status)return null;
 const owner=status.role==='owner'||status.role==='project_lead';
 return <AdminShell role={status.role} onExit={onExit}>{(tab,confirm,go)=>{
  switch(tab){
   case 'main':return <AdminMain status={status} confirm={confirm} onStatus={setStatus} go={go}/>;
   case 'players':return <AdminPlayers confirm={confirm} role={status.role} onGift={t=>{setGiftTo(t);go('mail')}}/>;
   case 'mail':return <><AdminMailTab key={giftTo??'mail'} confirm={confirm} owner={owner} preset={giftTo}/><AdminPromo confirm={confirm} owner={owner}/></>;
   case 'events':return <AdminEvents/>;
   case 'stats':return <AdminAnalytics/>;
   case 'finance':return <>{status.role==='owner'?<><FoundersAdmin confirm={confirm}/>
    <details className="saga-disclosure"><summary>Старый реестр выплат USDT (заморожен)</summary><AdminRed/></details></>
    :<Panel title="S$s FOUNDERS"><Empty text="Раздел доступен только владельцу."/></Panel>}<AdminFinance owner={status.role==='owner'}/></>;
   case 'log':return <AdminLog status={status}/>;
  }
 }}</AdminShell>;
}
