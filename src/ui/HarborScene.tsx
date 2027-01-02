import {useEffect,useState} from 'react';
import {useGame} from '../core/store';
import {stageLabel} from '../core/formulas';
import {regionOf,STAGES_PER_REGION} from '../saga/regions';
import {REALM_COST} from '../dark/realm';
import {CardDialog} from './SagaUI';
import {lang} from '../i18n';
import copy from '../i18n/harbor-status.json';
import {harborStatus} from './harborStatus';
import type {CSSProperties} from 'react';
import {Icon} from './Icon';
import './harbor.css';
import {NAVAL, HULLS} from '../core/navalBalance';
import type {Ship} from '../core/shipyard';
import './harborLife.css';
import './harborNpcs.css';
import life from '../i18n/harbor-life.json';
import {drillerJoined,mineLife,shipLife} from './harborLife';
import {HarborDog,HarborMine,HarborShipwright,MineHaul} from './HarborMine';
import {squadState} from '../dark/rules';

const buildings = [
  {id:'skills',label:'Руны',icon:'rune',x:50,y:49,color:'teal'},
  {id:'blessing',label:'Благословение',icon:'crown',x:20,y:18,color:'gold'},
  {id:'talents',label:'Таланты',icon:'skill',x:50,y:31,color:'gold'},
  {id:'realm',label:'Царство тьмы',icon:'portal',x:78,y:16,color:'violet'},
  {id:'forge',label:'Кузница',icon:'hammer',x:23,y:47,color:'copper'},
  {id:'inventory',label:'Рюкзак',icon:'chest',x:77,y:44,color:'gold'},
  {id:'companions',label:'Спутники',icon:'companion',x:16,y:32,color:'gold'},
  {id:'relic',label:'Реликвии',icon:'relic-shard',x:23,y:60.5,color:'violet'},
  {id:'shipyard',label:'Верфь',icon:'ship',x:70,y:70,color:'copper'},
  {id:'darkgear',label:'Тёмная энергия',icon:'essence',x:20,y:85,color:'violet'},
  {id:'gems',label:'Камни',icon:'gem',x:85,y:56,color:'teal'},
] as const;
export type Destination = typeof buildings[number]['id'];
type Props = {
  view: 'port' | 'shipyard';
  ships: readonly Ship[];
  selectedShipId?: string;
  onNavigate?: (id: Destination) => void;
  onChooseShip?: (id: string) => void;
  /** Small counter on a building sign, e.g. red diamonds ready at the shipyard. */
  badges?: Partial<Record<Destination, string>>;
  now?: number;
  /** The close view of the mine is open: the collect button below the map takes over. */
  onMine?: (open: boolean) => void;
  onMarch?: () => void;
};

export function HarborScene({view,ships,selectedShipId,onNavigate,onChooseShip,badges,now=Date.now(),onMine,onMarch}: Props) {
  const yard = view === 'shipyard';
  const p=useGame(state=>state.p);
  const [guide,setGuide]=useState(false);
  const w=copy[lang],states=yard?null:harborStatus(p,badges?.shipyard===undefined?undefined:Number(badges.shipyard));
  const l=life[lang],mine=mineLife(p.mineAt,now),driller=drillerJoined(p);
  // The Lair, the Realm and the Arena continue where they stopped: the button must not promise the march.
  const marching=useGame(state=>state.battle.mode==='campaign'||state.battle.mode==='farm');
  const [near,setNear]=useState(false);
  const look=(open:boolean)=>{setNear(open);onMine?.(open)};
  const dog=!yard&&squadState(p).act.includes('brown_white_dog');
  // After a collection the way back to the march stands out until the window closes.
  const [collectedAt]=useState(p.mineAt),collected=p.mineAt>collectedAt;
  useEffect(()=>()=>onMine?.(false),[]); // eslint-disable-line react-hooks/exhaustive-deps
  const next=(Math.floor((p.stage-1)/STAGES_PER_REGION)+1)*STAGES_PER_REGION+1;
  const status=(id:Destination)=>states?.[id]??'open';
  const hint=(id:Destination)=>status(id)==='need'?w.need+' · '+REALM_COST:w[status(id)];

  return <section className={'harbor-scene harbor-' + view} aria-label={yard ? 'Верфь драккаров' : 'Карта Северной гавани'}
    data-view={near?'mine':undefined} data-forge={states?.forge}>
    {yard && <div className="harbor-reflections" aria-hidden="true"/>}
    {yard && <div className="harbor-glints" aria-hidden="true"/>}
    {yard ? <div className="harbor-berths">
      {Array.from({length:NAVAL.maxShips}, (_,index) => {
        const ship = ships[index];
        return ship ? <button key={ship.id} className="harbor-boat-pick" type="button"
          aria-pressed={selectedShipId === ship.id}
          aria-label={`Причал ${index + 1} · ${HULLS[ship.hull ?? 'scout'].name}, уровень ${ship.level}`}
          onClick={() => onChooseShip?.(ship.id)}>
          <Icon name="ship" className="harbor-bob"/>
          <span>{`Судно ${index + 1}`}<b>{`ур. ${ship.level}`}</b></span>
        </button> : <div key={index} className="harbor-empty"><span>{`Причал ${index + 1}`}</span></div>;
      })}
    </div> : <>
      <div className="harbor-world">
      <div className="harbor-reflections" aria-hidden="true"/>
      <div className="harbor-aurora" aria-hidden="true"/>
      <div className="harbor-forge-light" aria-hidden="true"/>
      <div className="harbor-smoke" aria-hidden="true"><i/><i/></div>
      <div className="harbor-mist" aria-hidden="true"/>
      <div className="harbor-glints" aria-hidden="true"/>
      <div className="harbor-gulls" aria-hidden="true"><i/><i/><i/></div>
      <div className="harbor-live-fleet" aria-hidden="true">
        {ships.slice(0,3).map((ship,index) => <span key={ship.id} className={'harbor-vessel vessel-'+index+' is-'+shipLife(ship,now)}>
          <Icon name="ship" className="harbor-bob"/><i className="harbor-mast-light"/>
          {shipLife(ship,now)==='back'&&<Icon name="chest" className="vessel-cargo harbor-bob"/>}
        </span>)}
      </div>
      <div className="harbor-npcs" aria-hidden="true">
        <div className="harbor-traveler">
          <div className="harbor-traveler-walk"/>
          <div className="harbor-traveler-idle"/>
        </div>
        <div className="harbor-smith"/>
      </div>
      <span className="harbor-sparks" aria-hidden="true"><i/><i/><i/><i/></span>
      <HarborShipwright busy={ships.some(ship=>!!ship.repair)}/>
      <HarborMine life={mine} driller={driller}/>
      {dog&&<HarborDog/>}
      <div className="harbor-snow" aria-hidden="true"/>
      </div>
      <nav className="harbor-links" aria-label="Постройки гавани">
        {buildings.map(({id,label,icon,x,y,color}) => <button key={id} type="button"
          className={'harbor-building sign-' + color} style={{left:x+'%',top:y+'%'} as CSSProperties}
          data-place={id} data-status={status(id)} aria-description={hint(id)}
          aria-label={badges?.[id] ? label + ' · ' + badges[id] : undefined}
          onClick={() => onNavigate?.(id)}>
          <span><Icon name={icon}/>{label}{badges?.[id] && <b className="harbor-badge">{badges[id]}</b>}</span>
        </button>)}
      </nav>
      <button className="harbor-mine-pick" type="button" data-phase={mine.phase} aria-label={l.look} aria-description={l[mine.phase]} onClick={()=>look(true)}>
        <span><Icon name="coins"/>{l.mine}</span>
      </button>
      {onMarch&&<button className="harbor-march" type="button" data-call={collected||undefined} onClick={onMarch}>
        <span><Icon name="axes"/>{marching?<>{l.march}<em> · {stageLabel(p.stage)}</em></>:l.fight}</span>
      </button>}
      {near&&<div className="harbor-near">
        <button className="harbor-near-back" type="button" onClick={()=>look(false)}><span>‹ {l.back}</span></button>
        <div className="harbor-near-state"><b>{l[mine.phase]}</b>
          <small>{l.stock}: {mine.gold} {l.gold} · {mine.chaosite} {l.chaosite}</small>
          {driller&&<small>{l.driller}</small>}</div>
      </div>}
      <MineHaul/>
      <button className="harbor-routes" type="button" onClick={()=>setGuide(true)}>{w.guide}</button>
      {guide&&<CardDialog className="port-routes" title={w.title} onClose={()=>setGuide(false)}>
       <strong>{w.region} · {regionOf(next).name}</strong>
       <div>{w.from} {stageLabel(next)} · {w.material} · {regionOf(next).material}</div>
       {buildings.map(({id,label})=><button key={id} type="button" onClick={()=>{setGuide(false);onNavigate?.(id)}}>
        <span>{label}<small>{w[id]}</small></span><b>{hint(id)}</b>
       </button>)}
      </CardDialog>}
    </>}
  </section>;
}
