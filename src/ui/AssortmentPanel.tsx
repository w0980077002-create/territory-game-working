import {useCallback,useEffect,useState} from 'react';
import {community} from '../community/client';
import {claimAdRewards,loadAdSdk} from '../community/ads';
import {claimVipGift,vipGiftReady,VIP_GIFT} from '../core/vip';
import {claimPass,passClaims,PASS_TIERS} from '../core/seasonPass';
import {rewardText} from '../saga/rewards';
import {useGame} from '../core/store';
import {tg} from '../core/telegram';
import {Icon} from './Icon';
import './assortment.css';

type Offer = {sku:string;title:string;stars:number};
type State = {open:boolean;adsReady:boolean;adTokens:number;owned:string[];vipUntil:string|null;
  season:null|{id?:string;participation?:number;title:string;endsAt:string;freeGoal:boolean;pass:boolean};offers:Offer[]};
const description:Record<string,string> = {
  'edition-north':'Ледяная тема: рамка героя, знамя силы, окна и гавань в северных цветах',
  'edition-rome':'Имперская тема: пурпур и золото на рамке героя, знамени силы, окнах и гавани',
  'edition-vip':'30 дней: каждый день печать призыва, 2 заряда Рога и 300 золота, планировщик рейсов. Без боевых бонусов',
  'edition-pass':'Платная линия сезона: до 1500 самоцветов и 5 печатей призыва за участие, сезонная рамка',
  'edition-flag':'Морской флаг для гавани',
};

export function AssortmentPanel() {
  const [state,setState] = useState<State>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [style,setStyle] = useState('');
  const [shipOpen,setShipOpen] = useState(false);
  const fleet = useGame(s=>s.p.shipyard?.ships);
  const vipReady = useGame(s=>vipGiftReady(s.p,state?.vipUntil));
  const passReady = useGame(s=>passClaims(s.p,state?.season).length);
  const load = useCallback(async (signal?:AbortSignal) => {
    const next=await community<State>('assortment',{},signal??AbortSignal.timeout(8000));
    setState(next);
    void community<{open?:boolean}>('shipyard_paid',{kind:'state'},signal??AbortSignal.timeout(8000)).then(ship=>setShipOpen(ship.open===true)).catch(()=>undefined);
    // A provider confirmation can arrive after the dialog closed: give it on the next look at the shop.
    if(next.adTokens>0)void claimAdRewards().then(given=>{if(given.length)setMessage('Получено за просмотр: '+given.join(' · '))}).catch(()=>undefined);
  },[]);
  useEffect(()=>{
    if(!tg()?.initData)return;
    const controller=new AbortController();
    void load(controller.signal).catch(()=>undefined);
    const refresh=()=>{if(!document.hidden)void load(controller.signal).catch(()=>undefined)};
    document.addEventListener('visibilitychange',refresh);
    return ()=>{controller.abort();document.removeEventListener('visibilitychange',refresh)};
  },[load]);
  const choices = new Set(state?.owned??[]);
  if (state?.season?.freeGoal) choices.add('season-free');
  if (state?.season?.pass&&state.season.freeGoal) choices.add('edition-pass');
  if (state?.adTokens) choices.add('rewarded-ad');
  function appearance(next:string) {
    if (next) document.documentElement.dataset.vvrStyle=next;
    else delete document.documentElement.dataset.vvrStyle;
    setStyle(next);
  }
  const proof=JSON.stringify(Array.from(choices));
  useEffect(()=>{
    const active=document.documentElement.dataset.vvrStyle;
    if (state && active && !(JSON.parse(proof) as string[]).includes(active)) delete document.documentElement.dataset.vvrStyle;
  },[proof,state]);
  if (!state || !(state.open||shipOpen||state.adsReady||state.vipUntil||state.season||choices.size)) return null;

  async function buy(offer:Offer) {
    const app=tg();
    if(busy||!app?.openInvoice)return;
    setBusy(true);setMessage('');
    try{
      const invoice=await community<{status:string;link?:string}>('assortment_invoice',{sku:offer.sku},AbortSignal.timeout(8000));
      if(invoice.status!=='ok'||!invoice.link){setMessage('Предложение недоступно');setBusy(false);return}
      app.openInvoice(invoice.link,status=>{
        setBusy(false);
        setMessage(status==='paid'||status==='pending'?'Ожидается подтверждение Telegram. Можно обновить витрину.':'Оплата не завершена');
        void load().catch(()=>undefined);
      });
    }catch{setMessage('Не удалось открыть счёт');setBusy(false)}
  }
  async function watch() {
    if(busy)return;
    setBusy(true);setMessage('');
    try{
      const ad=await community<{status:string;attempt?:string;zone?:string;sdk?:string}>('rewarded_ad',{},AbortSignal.timeout(8000));
      if(ad.status!=='ok'||!ad.attempt||!ad.zone||!ad.sdk){setMessage('Просмотр пока недоступен или дневной лимит исчерпан.');return}
      const show=await loadAdSdk(ad.sdk,ad.zone);
      await show({ymid:ad.attempt}).catch(()=>undefined);
      setMessage('Проверяем просмотр…');
      for(let i=0;i<6;i++){
        await new Promise(done=>setTimeout(done,2500));
        const given=await claimAdRewards().catch(()=>[] as string[]);
        if(given.length){setMessage('Получено: '+given.join(' · '));void load().catch(()=>undefined);return}
      }
      setMessage('Подтверждение ещё не пришло. Награда появится при следующем открытии витрины.');
    }catch{setMessage('Реклама сейчас недоступна')}
    finally{setBusy(false)}
  }

  const icons:Record<string,string>={'edition-north':'rune','edition-rome':'chest','edition-vip':'crown','edition-pass':'scroll','edition-flag':'ship'};
  const short:Record<string,string>={'edition-north':'Северный','edition-rome':'Римский','edition-vip':'VIP · 30 дн.','edition-pass':'Пропуск','edition-flag':'Флаг'};
  const offers=state.open?state.offers.filter(offer=>offer.sku!=='edition-pass'||state.season):[];
  return <section className="assortment" aria-label="Оформление и VIP">
    {(!!offers.length||shipOpen)&&<div className="shop-grid">{shipOpen&&<article className="shop-offer stars-offer" data-offer="ship" title="Корабль на аккаунт · разбор через 21 день">
      <div className="shop-item"><span className="shop-item-picture"><Icon name="ship"/></span><strong>Корабль</strong></div>
      <button type="button" className="shop-buy" aria-label="Корабль за 250 Stars · открыть Верфь" onClick={()=>useGame.getState().open('shipyard')}><b>⭐ 250</b></button>
    </article>}{offers.map(offer=>{
      const owned=choices.has(offer.sku)||offer.sku==='edition-vip'&&!!state.vipUntil||offer.sku==='edition-pass'&&!!state.season?.pass;
      return <article className="shop-offer stars-offer" key={offer.sku} data-offer={offer.sku} title={description[offer.sku]}>
        <div className="shop-item"><span className="shop-item-picture"><Icon name={icons[offer.sku]??'gift'}/></span><strong>{short[offer.sku]??offer.title}</strong></div>
        <button type="button" className="shop-buy" disabled={busy||owned} aria-label={`Купить · ${offer.title} · ${offer.stars} Stars`}
          onClick={()=>void buy(offer)}><b>{owned?'✓ есть':'⭐ '+offer.stars}</b></button>
      </article>;
    })}</div>}
    {!!choices.size&&<label className="assortment-row"><span>Оформление</span><select value={choices.has(style)?style:''} onChange={e=>appearance(e.target.value)}>
      <option value="">Обычное</option>
      {Array.from(choices, id=><option key={id} value={id}>
        {state.offers.find(offer=>offer.sku===id)?.title??(id==='season-free'?'Знак сезона':'Бронзовая рамка')}
      </option>)}
    </select></label>}
    {state.vipUntil&&<p className="assortment-row"><span>VIP до {new Date(state.vipUntil).toLocaleDateString('ru')} · {fleet?.filter(ship=>ship.voyage).length??0} в рейсе</span>
      {vipReady?<button type="button" className="shop-buy" onClick={()=>{if(useGame.getState().mutate(p=>{claimVipGift(p,state.vipUntil)}))setMessage('VIP-дар: '+rewardText(VIP_GIFT))}}>Дар</button>
        :<button type="button" className="shop-buy" onClick={()=>useGame.getState().open('shipyard')}>Верфь</button>}</p>}
    {state.season&&<p className="assortment-row"><span>{state.season.title} · до {new Date(state.season.endsAt).toLocaleDateString('ru')} · участие {state.season.participation??0}/{PASS_TIERS[PASS_TIERS.length-1].need}{state.season.pass?' · пропуск':''}</span>
      {passReady>0&&<button type="button" className="shop-buy" onClick={()=>{let n=0;useGame.getState().mutate(p=>{n=claimPass(p,state.season).length});setMessage(`Сезон: получено наград · ${n}`)}}>Забрать · {passReady}</button>}</p>}
    {state.adsReady&&<p className="assortment-row"><span>Реклама по желанию · до 3 в сутки</span>
      <button type="button" className="shop-buy" disabled={busy} onClick={()=>void watch()}>▶ Смотреть</button></p>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
