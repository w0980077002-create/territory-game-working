import type {Player} from './types';
/** The first three stages show the battle screen step by step. Only buttons are hidden: every section keeps working,
 * deep links open it as before, nothing is stored, and a hero past stage 3 always sees the whole screen.
 * Quests, rewards, invitations, mail and the menu are there from the first second. */
export const hudFrom={companions:2,treasure:2,events:3,collection:3,challenge:3,shipyard:4,arena:4} as const;
export type HudPart=keyof typeof hudFrom;
/** A hero with an unusual save (many levels, a counted boss of a later stage) is not a newcomer whatever the stage says. */
const reached=(p:Pick<Player,'stage'|'level'|'bosses'>)=>p.level>=12?Infinity:Math.max(p.stage,p.bosses+1);
/** Stages 1–3: the hints for the very first steps are shown only here. */
export const newcomer=(p:Pick<Player,'stage'|'level'|'bosses'>)=>reached(p)<=3;
/** The first ten stages: a paused campaign shows the large «Продолжить бой» action. */
export const earlyHero=(p:Pick<Player,'stage'|'level'|'bosses'>)=>p.level<30&&Math.max(p.stage,p.bosses+1)<=10;
export const hudShown=(p:Pick<Player,'stage'|'level'|'bosses'>,part:HudPart)=>reached(p)>=hudFrom[part];
/** Glows during the whole stage at which it appeared. */
export const hudNew=(p:Pick<Player,'stage'|'level'|'bosses'>,part:HudPart)=>reached(p)===hudFrom[part];
