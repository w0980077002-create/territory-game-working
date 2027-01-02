import {mineBufferHours,previewMine} from '../core/mine';
import type {Ship} from '../core/shipyard';
import type {Player} from '../core/types';
import {regions} from '../saga/regions';

/** What the harbor shows. Everything is read from the save and the clock: nothing here grants, counts or stores a reward. */
export type MinePhase='work'|'ready'|'full';
export interface MineLife {phase:MinePhase;gold:number;chaosite:number;waitMs:number;barrels:0|1|2}

const fullMs=mineBufferHours*3_600_000;

export function mineLife(lastAt:number,now:number):MineLife{
 const {gold,chaosite,waitMs}=previewMine(lastAt,now),filled=Math.min(1,Math.max(0,(now-lastAt)/fullMs));
 return {phase:waitMs>0?'work':filled>=1?'full':'ready',gold,chaosite,waitMs,barrels:filled>=2/3?2:filled>=1/3?1:0};
}

/** The stage of the first Senior Driller. After that victory in the march he works in the player's own mine. */
export const drillerStage=regions.flatMap(r=>r.bosses).findIndex(([id])=>id==='senior_driller')+1;
export const drillerJoined=(p:Pick<Player,'stage'>)=>p.stage>drillerStage;

/** A collection that really happened: the mine clock moved and the wallet grew by exactly that haul. */
export function collectedHaul(before:Pick<Player,'mineAt'|'gold'|'chaosite'>,after:Pick<Player,'mineAt'|'gold'|'chaosite'>):{gold:number;chaosite:number}|undefined{
 if(after.mineAt<=before.mineAt)return undefined;
 const haul=previewMine(before.mineAt,after.mineAt);
 if(haul.waitMs>0||after.gold-before.gold!==haul.gold||after.chaosite-before.chaosite!==haul.chaosite)return undefined;
 return {gold:haul.gold,chaosite:haul.chaosite};
}

export type ShipLife='moored'|'sea'|'back'|'repair';
export const shipLife=(ship:Ship,now:number):ShipLife=>ship.voyage?ship.voyage.endsAt>now?'sea':'back':ship.repair?'repair':'moored';
