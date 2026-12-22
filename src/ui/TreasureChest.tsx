import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useGame} from '../core/store';
import {actualReward,dailyCalendar} from '../saga/events';
import {combineRewards,type Reward} from '../saga/rewards';
import {giftReward} from '../saga/gift';
import {art} from '../data/catalog';
import {Icon} from './Icon';
import {useUtcDay} from './useUtcDay';
import {rewardParts} from './RewardArt';
import {bundleArt,bundleFmt,bundleItems,bundleStatus,useBundleShop,type BundleItem,type BundleOffer} from './ShopBundles';
import {openShopOn} from './TreasureShop';
import {AdOffer} from './AdOffer';
import {description} from './AssortmentPanel';
import {CardDialog} from './SagaUI';
import {claimVipGift,vipGiftReady,VIP_GIFT} from '../core/vip';
import {offerSeen,shopOpened} from './shopMeasure';
import './treasureChest.css';

const DAY=86_400_000;
/** Real time left until 00:00 UTC, when the free daily gift and the Shop's daily offers renew. Never reset or faked. */
export const untilUtcMidnight=(now=Date.now())=>DAY-now%DAY;
export function clock(ms:number,seconds=true){
 const s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s/60)%60,sec=s%60,p=(n:number)=>String(n).padStart(2,'0');
 return seconds?`${p(h)}:${p(m)}:${p(sec)}`:`${p(h)}:${p(m)}`;
}
function useCountdown(){
 const [left,setLeft]=useState(()=>untilUtcMidnight());
 useEffect(()=>{const id=setInterval(()=>setLeft(untilUtcMidnight()),1000);return ()=>clearInterval(id)},[]);
 return left;
}

/** The treasure chest on the main screen: opens the chest showcase. */
export function TreasureChestButton(){
 // Narrow selections: the button redraws on these two flags and the one-second timer, not on every battle tick.
 const open=useGame(s=>s.open),reduced=useGame(s=>!!s.p.reducedMotion);
 const giftReady=useGame(s=>!dailyCalendar(s.p).find(d=>d.current)?.claimed);
 const left=useCountdown();
 return <button type="button" className={'treasure-chest'+(reduced?' is-static':'')} onClick={()=>open('treasure')}
  aria-label={`Сундук сокровищ · обновление через ${clock(left)}${giftReady?' · подарок дня ждёт':''}`} aria-haspopup="dialog">
  <span className="treasure-chest-glow" aria-hidden="true"/>
  <img src={art('shop/chest-treasury')} alt="" draggable={false}/>
  <span className="treasure-chest-sparks" aria-hidden="true"><i/><i/><i/></span>
  {giftReady&&<b className="treasure-chest-badge" aria-hidden="true">!</b>}
  <time className="treasure-chest-timer" aria-hidden="true">{clock(left)}</time>
 </button>;
}

const k=(n:number)=>n>=10_000?(n/1000).toLocaleString('ru',{maximumFractionDigits:1})+'K':bundleFmt(n);
/** The three most telling parts of a reward: rare resources first, gold last. */
const priority=['gems','seal','shard','awake','jackpot','soul','ess','chaosite','wing','awakeShard','scroll','horn','gold'];
function topParts(reward:Reward,n=3){
 const rank=(key:string)=>{const i=priority.indexOf(key);return i<0?priority.length-1:i};
 return rewardParts(reward).sort((a,b)=>rank(a.key)-rank(b.key)).slice(0,n);
}
function Parts({reward,n=3}:{reward:Reward;n?:number}){
 return <span className="chest-parts">{topParts(reward,n).map(part=><span key={part.key} className="chest-part" role="img" aria-label={`${part.name} × ${part.count}`}>
  <Icon name={part.icon}/><b>{k(part.count)}</b></span>)}</span>;
}

/** Offers of the current Shop, one per price tier: today's gift, a chest of the week (or carnival), and the monthly card.
 * The premium sets are in the Shop («Наборы»); one takes the third place only when the server lists no monthly card. */
const tiers=(dow:number):string[][]=>[
 [`bundle-d${dow}-m`,`bundle-d${dow}-s`,`bundle-d${dow}-l`,'bundle-c-cup'],
 ['bundle-c-feast','bundle-c-treasury','bundle-starter','bundle-w-summon','bundle-w-relic','bundle-w-forge','bundle-c-skald'],
 ['bundle-c-valhalla','bundle-p-odin','bundle-p-konung','bundle-p-ladya','bundle-m-jarl','bundle-w-treasury'],
];
function pick(offers:Map<string,BundleOffer>,used:Set<string>,list:string[]){
 const listed=list.filter(sku=>offers.has(sku)&&bundleItems.has(sku)&&!used.has(sku));
 const sku=listed.find(s=>offers.get(s)!.available)??listed[0];
 if(sku)used.add(sku);
 return sku;
}

function GiftCard(){
 const p=useGame(s=>s.p),claim=useGame(s=>s.claim);
 const start=Date.parse(useUtcDay());
 const today=dailyCalendar(p,start).find(d=>d.current)!;
 const reward=combineRewards([today.claimed?today.base:actualReward(p,today.base),today.extra]);
 return <section className="chest-gift" aria-label="Подарок дня">
  <img className="chest-gift-art" src={art('shop/gift-set')} alt="" draggable={false}/>
  <div className="chest-gift-text"><h3>Подарок дня</h3><p>Бесплатная награда каждый день</p></div>
  <div className="chest-gift-side">
   <Parts reward={reward} n={4}/>
   {today.claimed
    ?<span className="chest-gift-done" role="status">✓ Получено</span>
    :<button type="button" className="chest-claim" onClick={()=>claim('daily',start)}><Icon name="gift"/>Забрать</button>}
  </div>
 </section>;
}

function OfferCard({item,offer,busy,open,buy}:{item:BundleItem;offer:BundleOffer;busy:boolean;open:boolean;buy:(item:BundleItem)=>void}){
 const p=useGame(s=>s.p);
 const title=item.cadence==='day'?item.title.split(' · ')[0]:item.title;
 return <article ref={offerSeen(item.sku,'chest')} className={'chest-offer'+(offer.available?'':' is-off')} data-sku={item.sku} data-tier={item.tab}>
  <h4>{title}</h4>
  <img src={bundleArt(item.art)} alt="" draggable={false}/>
  <Parts reward={giftReward(item.gift,p)}/>
  <button type="button" className="chest-buy" disabled={busy||!open||!offer.available}
   aria-label={`Купить · ${item.title} · ${offer.stars} Stars`} onClick={()=>buy(item)}>
   {offer.available?<><span aria-hidden="true">⭐</span>{bundleFmt(offer.stars)}</>:<small>{bundleStatus(offer)}</small>}
  </button>
 </article>;
}

const MONTHLY='edition-vip',CARD_DAYS=30;
/** Everything the card gives when the daily gift is claimed on all thirty days. */
const cardTotal:Reward={gems:500+VIP_GIFT.gems!*CARD_DAYS,res:{seal:VIP_GIFT.res!.seal!*CARD_DAYS},horn:VIP_GIFT.horn!*CARD_DAYS};
/** The monthly card (22.12.2026, owner): its full contents are shown before the invoice, and while it is active the same
 * place gives today's gift, which would otherwise be easy to miss in «Привилегии». */
function MonthlyCard({stars,vipUntil,busy,open,buy}:{stars?:number;vipUntil?:string|null;busy:boolean;open:boolean;buy:()=>void}){
 const [detail,setDetail]=useState(false),title='Месячная карта';
 const ready=useGame(s=>vipGiftReady(s.p,vipUntil));
 return <article ref={vipUntil?undefined:offerSeen(MONTHLY,'chest')} className="chest-offer" data-sku={MONTHLY} data-tier="monthly">
  <h4>Месячная карта</h4>
  <span className="chest-card-art" aria-hidden="true"><Icon name="crown"/></span>
  <Parts reward={vipUntil?VIP_GIFT:cardTotal}/>
  {!vipUntil?<button type="button" className="chest-buy" disabled={busy||!open} aria-label={`Купить · ${title} · ${stars} Stars`}
    onClick={()=>setDetail(true)}><span aria-hidden="true">⭐</span>{bundleFmt(stars!)}</button>
   :ready?<button type="button" className="chest-buy" aria-label="Забрать дар месячной карты"
    onClick={()=>useGame.getState().mutate(p=>{claimVipGift(p,vipUntil)})}>Забрать</button>
   :<span className="chest-gift-done" role="status">✓ Получено</span>}
  {detail&&<CardDialog title="Месячная карта" onClose={()=>setDetail(false)} actions={
   <button type="button" className="action" disabled={busy||!open} onClick={()=>{setDetail(false);buy()}}>Купить · ⭐ {bundleFmt(stars!)}</button>}>
   <p>{description[MONTHLY]}</p>
   <p>Всего за 30 дней:</p>
   <Parts reward={cardTotal}/>
   <p className="hint">Дар нужно забирать каждый день: пропущенный день не возвращается.</p>
  </CardDialog>}
 </article>;
}

/** The chest showcase: a compact premium window with the free daily gift and three offers of the current Shop. */
export function TreasureShowcase(){
 const open=useGame(s=>s.open);
 const left=useCountdown();
 const {state,busy,message,buy,offers}=useBundleShop();
 const ref=useRef<HTMLDialogElement>(null);
 const close=()=>open(null);
 useLayoutEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close()},[]);
 useEffect(()=>shopOpened('chest'),[]);
 const dow=((new Date().getUTCDay()+6)%7)+1,used=new Set<string>();
 const monthly=state?.offers?.find(o=>o.sku===MONTHLY),card=!!state&&(!!monthly||!!state.vipUntil);
 const picks=state?tiers(dow).slice(0,card?2:3).map(list=>pick(offers,used,list)).filter((sku):sku is string=>!!sku):[];
 return createPortal(<dialog ref={ref} className="chest-showcase" aria-labelledby="chest-title" data-panel="treasure"
  onCancel={e=>{e.preventDefault();close()}}>
  <div className="chest-frame">
   <img className="chest-crown" src={art('shop/chest-treasury')} alt="" draggable={false}/>
   <button type="button" className="chest-close" aria-label="Закрыть" onClick={close}>×</button>
   <h2 id="chest-title" className="chest-ribbon"><span>Сундук сокровищ</span></h2>
   <p className="chest-timer"><svg className="chest-clock" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8.5" fill="none" stroke="currentColor" strokeWidth="2.4"/><path d="M12 8.5V13l3 2M9.5 2.5h5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/></svg>Обновление через<time>{clock(left)}</time></p>
   <GiftCard/>
   <AdOffer place="privileges" leave={close}/>
   <h3 className="chest-divider"><span>Выгодные предложения</span></h3>
   {!state&&<p className="chest-note">{message||'Загрузка предложений…'}</p>}
   {state&&<div className="chest-offers">{picks.map(sku=><OfferCard key={sku} item={bundleItems.get(sku)!} offer={offers.get(sku)!}
    busy={busy} open={state.open} buy={buy}/>)}
    {card&&<MonthlyCard stars={monthly?.stars} vipUntil={state.vipUntil} busy={busy} open={state.open}
     buy={()=>void buy({sku:MONTHLY,title:monthly!.title,stars:monthly!.stars,fund:null})}/>}</div>}
   {state&&!state.open&&<p className="chest-note">Продажи наборов скоро откроются</p>}
   {state&&message&&<p className="chest-note" role="status">{message}</p>}
   <button type="button" className="chest-shop" onClick={()=>{openShopOn('donate');open('shop')}}><Icon name="chest"/>Вся Лавка</button>
  </div>
 </dialog>,document.body);
}
