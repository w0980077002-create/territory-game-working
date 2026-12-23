import {useCallback,useEffect,useRef,useState} from 'react';
import {community,CommunityError} from '../community/client';
import {giftReward,type AdminGift} from '../saga/gift';
import {useGame} from '../core/store';
import {platform} from '../platform';
import {checkoutOutcome,invoiceGate,offerSeen,type ShopFrom} from './shopMeasure';
import {FUNDS,claimFund,fundClaims,fundClaimed,type Fund} from '../core/heroFund';
import {rewardText} from '../saga/rewards';
import catalog from '../data/shop-bundles.json';
import {MiniReward} from './MiniReward';
import {RewardArt} from './RewardArt';
import {CardDialog} from './SagaUI';
import './shopBundles.css';

type Cadence='day'|'week'|'days14'|'days30'|'account'|'carnival';
interface Item {sku:string;title:string;stars:number;tab:string;cadence:Cadence;weekday:number|null;art:string;value:number;
 cosmetics:string[];fund:number|null;vip_days:number;min_stage:number|null;max_stage:number|null;gift:AdminGift}
interface Offer {sku:string;stars:number;available:boolean;reason?:string;availableAt?:string;stage?:number;cap?:'seals'|'shards'|'both'}
export interface ShopState {open:boolean;vipUntil?:string|null;offers?:{sku:string;title:string;stars:number}[];stage?:number;funds?:number[];bundles?:Offer[];caps?:{seals:number;shards:number;maxSeals:number;maxShards:number}}

const items=new Map((catalog as Item[]).map(item=>[item.sku,item]));
const art=(name:string)=>`${import.meta.env.BASE_URL}art/shop/${name}.webp`;
const fmt=(n:number)=>n.toLocaleString('ru');
const day=(iso?:string)=>iso?new Date(iso).toLocaleDateString('ru',{day:'2-digit',month:'2-digit'}):'';
const limitText:Record<Cadence,string>={day:'Раз в сутки',week:'Раз в неделю',days14:'Раз в 14 дней',days30:'Раз в 30 дней',account:'Один раз',carnival:'Раз за карнавал'};
const cosmeticName:Record<string,string>={'edition-konung':'облик «Золото конунга»','edition-odin':'легендарный облик «Наследие Одина»',
 'edition-north':'Северный облик','edition-rome':'Римский облик','edition-carnival':'карнавальная рамка героя'};
/** What a premium tier adds that the lower ones do not: shown on the card so the price is clear at a glance. */
const onlyHere:Record<string,string[]>={
 'bundle-p-ladya':['Все системы развития сразу: кузница, спутники, реликвии, тьма, руны, крылья, походы'],
 'bundle-p-konung':['Камни пробуждения','Билеты Монополии и СчастТайны','Облик «Золото конунга»'],
 'bundle-p-odin':['Жетоны джекпота','30 дней месячной карты','Легендарный облик и оба обычных'],
};
/** Which 30-day paid limit holds the offer: summon seals, relic shards or both. */
const capName={seals:'Предел печатей',shards:'Предел осколков',both:'Предел печатей и осколков'};
function status(o:Offer){
 switch(o.reason){
  case 'limit':return `Куплено · снова ${day(o.availableAt)}`;
  case 'conflict':return 'Сегодня уже взят дар';
  case 'cap':return `${capName[o.cap??'seals']} · с ${day(o.availableAt)}`;
  case 'owned':return 'Куплено';
  case 'stage':return `С этапа ${o.stage}`;
  default:return 'Недоступно';
 }
}

/** Loads the Shop's offers and buys through the one Telegram Stars path; shared by the Shop and the chest showcase. */
export function useBundleShop(onPaid?:()=>void){
 const [state,setState]=useState<ShopState>();
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const gate=useRef(invoiceGate());
 const load=useCallback((signal?:AbortSignal)=>community<ShopState>('assortment',{},signal??AbortSignal.timeout(8000)).then(setState),[]);
 useEffect(()=>{
  const controller=new AbortController();
  void load(controller.signal).catch(error=>setMessage(error instanceof CommunityError&&error.status===401?'Вход устарел: закройте игру и откройте её снова в Telegram':'Лавка временно недоступна'));
  return ()=>controller.abort();
 },[load]);
 async function buy(item:Pick<Item,'sku'|'title'|'stars'|'fund'>){
  const openInvoice=platform().payments.openInvoice;
  if(busy||!gate.current.enter())return;
  if(!openInvoice){gate.current.leave();setMessage('Оплата Stars доступна в приложении Telegram');return}
  setBusy(true);setMessage('');
  try{
   const invoice=await community<{status:string;link?:string;order?:string;reason?:string;availableAt?:string;cap?:Offer['cap']}>('assortment_invoice',{sku:item.sku},AbortSignal.timeout(8000));
   if(invoice.status!=='ok'||!invoice.link){
    setMessage(invoice.status==='unavailable'?'Продажи наборов скоро откроются':invoice.reason?status({sku:item.sku,stars:item.stars,available:false,reason:invoice.reason,availableAt:invoice.availableAt,cap:invoice.cap}):'Предложение недоступно');
    gate.current.leave();setBusy(false);return;
   }
   openInvoice(invoice.link,result=>{
    gate.current.leave();setBusy(false);
    // Telegram's callback is only the client's view; the server counts the payment from its webhook.
    checkoutOutcome(item.sku,invoice.order,result);
    if(result==='paid'){
     setMessage(item.fund?'Фонд открыт · награды забираются по этапам':'Оплата прошла · награды придут письмом в Почту');onPaid?.();
    }else setMessage(result==='pending'?'Ожидается подтверждение Telegram':'Оплата не завершена');
    for(const delay of [1500,5000])setTimeout(()=>void load().catch(()=>undefined),delay);
   });
  }catch{gate.current.leave();setMessage('Не удалось открыть счёт');setBusy(false)}
 }
 return {state,busy,message,setMessage,buy,offers:new Map((state?.bundles??[]).map(o=>[o.sku,o]))};
}
export {items as bundleItems,status as bundleStatus,art as bundleArt,fmt as bundleFmt,type Item as BundleItem,type Offer as BundleOffer};

export function ShopBundles({tab,from='shop'}:{tab:'special'|'sets';from?:ShopFrom}){
 const p=useGame(s=>s.p);
 const [detail,setDetail]=useState<string>();
 const [fund,setFund]=useState<Fund>();
 const {state,busy,message,buy,offers}=useBundleShop(()=>setDetail(undefined));
 if(!state)return message?<p className="hint">{message}</p>:<p className="hint">Загрузка Лавки…</p>;
 const owned=state.funds??[];

 const card=(sku:string,wide=false)=>{
  const item=items.get(sku),o=offers.get(sku);
  if(!item||!o)return null;
  return <article key={sku} ref={offerSeen(sku,from)} className={'bundle-card'+(wide?' wide':'')+(o.available?'':' is-off')} data-tier={item.tab} data-sku={sku}>
   <button type="button" className="bundle-face" onClick={()=>setDetail(sku)} aria-label={`${item.title}: состав и покупка`}>
    <img src={art(item.art)} alt="" draggable={false} loading="lazy"/>
    <span className="bundle-text">
     <strong>{item.cadence==='day'&&!wide?item.title.split(' · ')[0]:item.title}</strong>
     <MiniReward reward={giftReward(item.gift,p)}/>
     {onlyHere[sku]&&<span className="bundle-only"><b>Только здесь:</b> {onlyHere[sku].join(' · ')}</span>}
     <small>≈ {fmt(item.value)} самоцветов по ценам лавки · {limitText[item.cadence]}</small>
    </span>
   </button>
   <button type="button" className="shop-buy bundle-buy" disabled={busy||!o.available||!state.open}
    aria-label={`Купить · ${item.title} · ${o.stars} Stars`} onClick={()=>void buy(item)}>
    <b>{o.available?`⭐ ${fmt(o.stars)}`:status(o)}</b></button>
  </article>;
 };
 const list=(cadence:Cadence,where:(i:Item)=>boolean=()=>true)=>(state.bundles??[]).map(o=>items.get(o.sku)!).filter(i=>i&&i.cadence===cadence&&where(i));

 const detailItem=detail?items.get(detail):undefined,detailOffer=detail?offers.get(detail):undefined;
 const daily=list('day'),theme=daily[0]?.title.split(' · ')[1];
 const funds=FUNDS.filter(f=>offers.get(f.sku)?.available||owned.includes(f.id)||(state.open&&fundClaims(p,f,owned).length>0)
  ||offers.get(f.sku)?.reason==='stage');
 return <section className="shop-bundles" aria-label={tab==='special'?'Особые предложения':'Наборы'}>
  {!state.open&&<p className="bundle-note">Витрина открыта для просмотра · продажи наборов включит владелец игры.</p>}
  {tab==='special'&&<>
   {!!daily.length&&<><h3>Дары дня · {theme}<small>обновляются в 00:00 UTC</small></h3>
    <div className="bundle-grid">{daily.filter(i=>!i.sku.endsWith('-set')).map(i=>card(i.sku))}</div>
    {daily.filter(i=>i.sku.endsWith('-set')).map(i=>card(i.sku,true))}</>}
   {offers.has('bundle-starter')&&offers.get('bundle-starter')!.reason!=='stage_passed'&&<><h3>Первая покупка</h3>{card('bundle-starter',true)}</>}
   {!!funds.length&&<><h3>Фонды героя<small>награды за пройденные этапы</small></h3>
    {funds.map(f=>{const ready=state.open?fundClaims(p,f,owned).length:0;return <div key={f.id} className="bundle-fund">
     {offers.get(f.sku)?.reason==='stage_passed'&&!owned.includes(f.id)?null:card(f.sku,true)}
     <button type="button" className="shop-buy" onClick={()=>setFund(f)}><b>Награды фонда{ready?` · ${ready}`:''}</b></button>
    </div>})}</>}
   {!!list('carnival').length&&<><h3>Карнавал · выгодные наборы<small>только 7 дней</small></h3>
    <div className="bundle-grid">{list('carnival').map(i=>card(i.sku,i.stars>=3000))}</div></>}
  </>}
  {tab==='sets'&&<>
   <h3>Недельные сундуки</h3>
   <div className="bundle-grid two">{list('week').map(i=>card(i.sku))}</div>
   <h3>Премиальные комплекты</h3>
   {['bundle-p-ladya','bundle-p-konung','bundle-p-odin','bundle-m-jarl'].filter(s=>offers.has(s)).map(s=>card(s,true))}
  </>}
  {state.caps&&<p className="hint">Предел платных ресурсов за 30 дней: печати {state.caps.seals}/{state.caps.maxSeals}, осколки реликвий {state.caps.shards}/{state.caps.maxShards}.
   Набор, который превысил бы предел, недоступен заранее — оплаченное никогда не заменяется.</p>}
  {message&&<p role="status" className="bundle-message">{message}</p>}
  {detailItem&&detailOffer&&<CardDialog title={detailItem.title} className="bundle-detail" onClose={()=>setDetail(undefined)} actions={
   <button type="button" className="action" disabled={busy||!detailOffer.available||!state.open} onClick={()=>void buy(detailItem)}>
    {!state.open?'Продажи скоро откроются':detailOffer.available?`Купить · ⭐ ${fmt(detailOffer.stars)}`:status(detailOffer)}</button>}>
   <img className="bundle-detail-art" src={art(detailItem.art)} alt="" draggable={false}/>
   <RewardArt reward={giftReward(detailItem.gift,p)} names/>
   {!!detailItem.cosmetics.length&&<p>И ещё: {detailItem.cosmetics.map(c=>cosmeticName[c]).join(', ')} — облики без характеристик, один раз на аккаунт.</p>}
   {detailItem.vip_days>0&&<p>И 30 дней месячной карты: продлевает действующую.</p>}
   {detailItem.fund&&<p>Награды выдаются по ступеням за реально пройденные этапы кампании.</p>}
   <p className="hint">По обычным ценам лавки ≈ {fmt(detailItem.value)} самоцветов · {limitText[detailItem.cadence]}.
    {detailItem.fund?'':' Награды придут письмом в Почту.'} Оплата Telegram Stars.</p>
  </CardDialog>}
  {fund&&<FundDialog fund={fund} owned={owned} open={state.open} onClose={()=>setFund(undefined)}/>}
 </section>;
}

function FundDialog({fund,owned,open,onClose}:{fund:Fund;owned:number[];open:boolean;onClose:()=>void}){
 const p=useGame(s=>s.p),notice=useGame(s=>s.notice);
 const ready=open?fundClaims(p,fund,owned):[];
 const paid=owned.includes(fund.id);
 return <CardDialog title={fund.title} className="fund-detail" onClose={onClose} actions={
  <button type="button" className="action" disabled={!ready.length} onClick={()=>{
   let given:ReturnType<typeof claimFund>=[];useGame.getState().mutate(draft=>{given=claimFund(draft,fund,owned)});
   if(given.length)notice('Фонд: '+given.map(rewardText).join(' · '));
  }}>{ready.length?`Забрать · ${ready.length}`:'Нет готовых наград'}</button>}>
  <p className="hint">Ваш этап: {p.stage}. {paid?'Платная дорожка открыта.':'Платная дорожка — после покупки фонда.'}</p>
  <ol className="fund-steps">{fund.steps.map((step,i)=><li key={step.stage} data-reached={p.stage>=step.stage}>
   <b>Этап {step.stage}</b>
   <span data-claimed={fundClaimed(p,fund.id,i,'free')}>{Object.keys(step.free).length?rewardText(step.free):'—'}</span>
   <span data-paid data-locked={!paid} data-claimed={fundClaimed(p,fund.id,i,'paid')}>{rewardText(step.paid)}</span>
  </li>)}</ol>
 </CardDialog>;
}
