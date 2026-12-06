import {useState} from 'react';
import {applyNaval, buyNavalOffer, emptyNaval, navalBuildReady, navalSalvage, voyageLeft, voyageReward, type NavalAction} from '../core/naval';
import {HULLS, NAVAL, NAVAL_SHOP, RIGS, ROUTES, type Hull, type NavalOffer, type Rig} from '../core/navalBalance';
import type {Ship, ShipyardState} from '../core/shipyard';
import {useGame} from '../core/store';
import {Action} from './SagaUI';
import {PaidNavalPanel} from './PaidNavalPanel';

export function NavalPanel({fleet, ship, now}: {fleet: ShipyardState; ship: Ship; now: number}) {
  const stage = useGame(state => state.p.stage);
  const gold = useGame(state => state.p.gold);
  const [hull, setHull] = useState<Hull>('merchant');
  const [rig, setRig] = useState<Rig>('sails');
  const [route, setRoute] = useState<(typeof ROUTES)[number]['hours']>(4);
  const [paidReserved, setPaidReserved] = useState(false);
  const [confirmShip, setConfirmShip] = useState<string>();
  const naval = fleet.naval ?? emptyNaval;
  const day = Math.floor(now / 86_400_000);
  const canContract = naval.qualifiedDay === day && (naval.lastContractDay ?? -1) < day;
  const upgrade = NAVAL.upgrades[ship.level - 1];
  const refund = navalSalvage(ship);
  const berthCount = fleet.ships.length + Number(paidReserved);
  const ready = navalBuildReady(stage, fleet.ships.length, naval.contracts) && berthCount < NAVAL.maxShips;
  const equipped = ship.rig ? RIGS[ship.rig] : undefined;
  const reward = voyageReward(ship, route);

  function perform(action: NavalAction, message: string) {
    const {mutate, notice} = useGame.getState();
    const ok = mutate(draft => applyNaval(draft, action, Date.now()), true);
    notice(ok ? message : 'Действие недоступно или сохранение не записано');
    if (ok) setConfirmShip(undefined);
  }

  const left = ship.voyage ? voyageLeft(ship.voyage.endsAt - now) : '';
  return <section className="naval-panel" aria-label="Морские экспедиции">
    <div className="naval-card naval-ship">
      <h3>{`${HULLS[ship.hull ?? 'scout'].name} · уровень ${ship.level}/5`}</h3>
      <span className="naval-stock" aria-label={`${naval.materials} материалов, ${naval.seals} морских печатей`}>⚒ {naval.materials} · ⚓ {naval.seals}</span>
      <p className="hint">{HULLS[ship.hull ?? 'scout'].specialty + (equipped ? ' · ' + equipped.name : '')}</p>
    </div>
    {ship.voyage ? <div className="naval-card">
      <p>{`Рейс на ${ship.voyage.hours} ч`} · <b>{left || 'прибыл'}</b></p>
      <Action disabled={now < ship.voyage.endsAt} onClick={() => perform({type: 'claim', id: ship.id}, 'Добыча доставлена в гавань')}>Забрать добычу рейса</Action>
    </div> : ship.repair ? <div className="naval-card"><Action disabled={gold < ship.repair}
        onClick={() => perform({type: 'repair', id: ship.id}, 'Корабль отремонтирован')}>{`Ремонт · ${ship.repair} золота`}</Action></div>
      : <div className="naval-card">
        <div className="naval-routes" role="group" aria-label="Длительность рейса">
          {ROUTES.map(option => <button key={option.hours} type="button" aria-pressed={route === option.hours}
            onClick={() => setRoute(option.hours)}>{`${option.hours} ч`}</button>)}
        </div>
        <p className="naval-reward">{`+${reward.gold} золота · ${reward.materials} мат. · ${reward.seals} печ. · ремонт ${reward.repair}`}</p>
        <div className="naval-row">
          <Action onClick={() => perform({type: 'launch', id: ship.id, hours: route}, 'Корабль вышел в море')}>Отправить экспедицию</Action>
          <Action disabled={!upgrade || gold < upgrade.gold || naval.materials < upgrade.materials}
            onClick={() => perform({type: 'upgrade', id: ship.id, level: ship.level}, 'Корабль улучшен')}>
            {upgrade ? `Улучшить · ${upgrade.gold} золота, ${upgrade.materials} материалов` : 'Макс. уровень'}
          </Action>
        </div>
        <details className="saga-disclosure">
          <summary>Оснащение и разбор</summary>
          <label>Оснащение <select value={rig} onChange={event => setRig(event.target.value as Rig)}>
            {(Object.keys(RIGS) as Rig[]).map(key => <option key={key} value={key}>{`${RIGS[key].name} · ${RIGS[key].specialty}`}</option>)}
          </select></label>
          <Action disabled={ship.rig === rig || naval.materials < RIGS[rig].materials || naval.seals < RIGS[rig].seals}
            onClick={() => perform({type: 'outfit', id: ship.id, rig}, 'Оснащение установлено')}>
            {`Оснастить · ${RIGS[rig].materials} материалов, ${RIGS[rig].seals} печати`}
          </Action>
          <p className="hint">Одно оснащение на корабль: новое заменяет прежнее.</p>
          {refund ? confirmShip === ship.id ? <div>
            <p>{`Возврат · ${refund.gold} золота и ${refund.materials} материалов.`}</p>
            <Action onClick={() => perform({type: 'salvage', id: ship.id, level: ship.level}, 'Корабль разобран')}>Подтвердить разбор</Action>
            <Action onClick={() => setConfirmShip(undefined)}>Отмена</Action>
          </div> : <Action onClick={() => setConfirmShip(ship.id)}>Разобрать корабль</Action>
            : <p className="hint">Этот корабль сохраняет место в наследном флоте.</p>}
        </details>
      </div>}
    <div className="naval-card">
      <h4>{`Морской контракт · выполнено ${naval.contracts}`}</h4>
      <Action disabled={!canContract} onClick={() => perform({type: 'contract'}, 'Морской контракт выполнен')}>
        {`Получить · ${NAVAL.contract.gold} золота, 1 материал и 1 печать`}
      </Action>
      <p className="hint">{`После рейса от ${NAVAL.contract.minimumHours} ч · раз в сутки (UTC)`}</p>
    </div>
    <details className="saga-disclosure">
      <summary>{`Морская лавка · ${naval.seals} печатей`}</summary>
      {(Object.keys(NAVAL_SHOP) as NavalOffer[]).map(id => {
        const offer = NAVAL_SHOP[id];
        return <Action key={id} disabled={naval.seals < offer.seals} onClick={() => {
          const {mutate, notice} = useGame.getState();
          const ok = mutate(draft => buyNavalOffer(draft, id), true);
          notice(ok ? 'Получено · ' + offer.name : 'Покупка недоступна');
        }}>{`${offer.name} · ${offer.seals} морских печатей`}</Action>;
      })}
    </details>
    <div className="naval-card">
      <h4>{`Причалы · ${Math.min(NAVAL.maxShips, berthCount)}/${NAVAL.maxShips}`}</h4>
      {fleet.ships.length < NAVAL.maxShips && <>
        <label>{'Корпус'} <select value={hull} onChange={event => setHull(event.target.value as Hull)}>
          {(Object.keys(HULLS) as Hull[]).map(key => <option key={key} value={key}>{HULLS[key].name}</option>)}
        </select></label>
        <p className="hint">{`${HULLS[hull].specialty} · нужны этап ${NAVAL.buildStage} и контрактов: ${NAVAL.berthContracts[fleet.ships.length]}`}</p>
        <Action disabled={!ready || gold < NAVAL.build.gold || naval.materials < NAVAL.build.materials}
          onClick={() => perform({type: 'build', hull}, 'Корабль построен')}>
          {`Построить корабль · ${NAVAL.build.gold} золота, ${NAVAL.build.materials} материалов`}
        </Action>
      </>}
    </div>
    <PaidNavalPanel hull={hull} now={now} localFleetSize={fleet.ships.length} onReserved={setPaidReserved}/>
  </section>;
}
