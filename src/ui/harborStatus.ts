import type {Player} from '../core/types';
import {glacierUpgradeCost} from '../core/progression';
import {REALM_COST,realmLast,realmRun} from '../dark/realm';
import {squadState,FOLLOWER_MAX_LEVEL} from '../dark/rules';
import {petLevelCost} from '../dark/actions';
import {blessingCanImprove} from '../saga/gear';
import {runeRules} from '../saga/runes';
import {balanceOf} from '../saga/soloEconomy';
import type {Destination} from './HarborScene';

export function harborStatus(p:Player,localShips?:number){
 const mark=(ok:boolean)=>ok?'ready':'open';
 return {
  skills:mark(balanceOf(p,'scroll')>=runeRules.summon),
  talents:mark(p.level-1>p.talents.reduce((a,b)=>a+b,0)),
  blessing:mark(blessingCanImprove(p.blessing)&&p.gold>=150*p.blessing),
  forge:mark(p.gold>=100*p.forge),
  companions:mark(Object.values(squadState(p).instances).some(pet=>pet.lv<FOLLOWER_MAX_LEVEL&&p.gold>=petLevelCost(pet.lv))),
  realm:realmRun(p)||realmLast(p)?.ack===false?'resume':p.chaosite>=REALM_COST?'ready':'need',
  inventory:mark(!!p.pendingLoot?.length),
  darkgear:'open',
  gems:'open',
  relic:mark(p.gold>=glacierUpgradeCost(p.relic)),
  shipyard:localShips===undefined?'check':mark(localShips>0),
 } as const satisfies Record<Destination,'ready'|'need'|'open'|'resume'|'check'>;
}
