import type {SavedArena} from '../arena/local';
import type {JourneyState} from '../game/Journey';
import type {WorldSave} from './world';
import type {SagaSave} from '../saga/save';
import type {Progression} from './progression';
import type {Reward} from '../saga/rewards';
import type {CarnivalSave} from '../saga/carnival';
export type Slot='weapon'|'armor'|'helmet'|'shield'|'boots'|'belt'|'ring1'|'ring2'|'amulet'|'cloak'|'extra1'|'extra2'|'wings';
export type HeroClass='berserker'|'ranger'|'runologist';
export type UniqueId='ice_silk'|'oath_shield'|'pack_sigil'|'storm_ring';
export type GearEffectId='frost'|'bulwark'|'pack'|'tempo';
export interface GearProc {itemId:string;effect:GearEffectId;cooldown:number;remaining:number;pool:number;targetRole:number}
export interface Item {enhancementBase?:{attack:number;hp:number;defense:number};masterwork?:true;masterworkBonus?:27|30;salvageGoldCap?:number;uniqueId?:UniqueId;set?:string;perk?:string;engrave?:string;id:string;slot:Slot;name:string;level:number;rarity:number;attack:number;hp:number;defense:number;upgrade:number;/** Ignored legacy lock flag. */ locked?:boolean;origin?:string;percent?:{hp:number;attack:number;defense:number}}
export interface Stats {hp:number;attack:number;defense:number;aspd:number;crit:number;critDamage:number;lifesteal:number;dodge:number;skillDamage:number;reduction:number;cp:number}
import type {ShipyardState} from './shipyard';
export interface Player {version:1;localArena?:SavedArena;arenaPotions?:number;arenaConsumables?:Partial<Record<string,number>>;arenaBelt?:(string|null)[];progression?:Progression;carnival?:CarnivalSave;redDiamonds?:number;redResets?:import('./gameRed').RedResetMemory;shipyard?:ShipyardState;world?:WorldSave;saga?:SagaSave;volume?:1|2|3;reducedMotion?:boolean;preferences?:{auto:boolean;speed:1|2;stopOnDeath?:boolean;continueOnVictory?:boolean;autoSalvageWeaker?:boolean};rewardOffer?:{encounterId:string;itemId:string;resolved:boolean;bossReward?:Reward;hammerGold?:number};level:number;xp:number;gold:number;gems:number;chaosite:number;tokens:number;horn:number;hornAt:number;stage:number;wave:number;kills:number;bosses:number;heroClass:HeroClass;inventory:Item[];equipment:Partial<Record<Slot,Item>>;skills:number[];runes:number[];companions:number[];talents:number[];forge:number;blessing:number;daily:string;mission:number;claimed:string[];bought:string[];savedAt:number;playedAt?:number;wingVisible:boolean;sound:boolean;arenaWins:number;darkFloor:number;mineAt:number;relic:number;seasonClaims:number[];lairAttempt?:EncounterSnapshot;encounter?:EncounterSnapshot;lastBattleReward?:string;pendingLoot?:Item[]}
export interface BattleView {realmKilled?:number;hp:number;maxHp:number;enemyHp:number;enemyMax:number;phase:'walk'|'fight'|'victory'|'defeat'|'waiting';boss:boolean;timer:number;cooldowns:number[];enemyName:string;mode:string;running:boolean;bossPhase:number;ability:string;distance?:number;district?:string;intro?:number;encounterTitle?:string;encounterHint?:string;counterReady?:boolean;pendingMode?:string;entryCost?:number;combatTime?:number;travelRemaining?:number;region?:string;hazard?:string;potionCost?:number;potionCd?:number;curse?:number;encounterRole?:string}

export interface Fighter {id:string;affix?:string;title?:string;fury?:number;chill?:number;frozen?:number;dusk?:number;tactic?:string;tacticT?:number;tacticCd?:number;cover?:number;quick?:number;worldX?:number;worldY?:number;travelSpeed?:number;reveal?:number;exposed?:number;strikes?:number;castTotal?:number;reaction?:number;reactionStrength?:number;blockedHit?:boolean;x:number;y:number;hp:number;max:number;atk:number;def:number;cd:number;attack:number;hurt:number;dead:number;size:number;role:number;windup:number;ability:string;bossPhase:number;specialCd:number;actionTime:number;guard:number}
export interface FollowerImpact {instanceId:string;species:string;primary:boolean;hidden:boolean}
export interface FollowerEncounter {
 formation:[string,string,string|null];
 thirdCooldown:number;
 /** The number of attacks toward the next awakening burst per instance. */
 charges:Record<string,number>;
}
export interface Projectile {follower?:FollowerImpact;stun?:boolean;encounterId?:string;targetId?:string;targetRole?:number;originCameraX?:number;launchDelay?:number;lifesteal?:number;strikeRune?:number;x0:number;y0:number;x1:number;y1:number;t:number;duration:number;damage:number;target:number;kind:string;crit:boolean;source:'hero'|'enemy'|'goose'}
export interface WorldEventSnapshot {leg:number;state:string;t:number;choice?:string;ambush?:'ready'|'sprung';kind?:string;variant?:string}
export interface TeamSnapshot {dive:number;guard:number;rescued:boolean}
export interface EncounterSnapshot {hammerKills?:number;potionCd?:number;lairRevives?:number;followers?:FollowerEncounter;balanceRevision?:number;gearProcs?:GearProc[];version:1;worldEvent?:WorldEventSnapshot;team?:TeamSnapshot;pendingMode?:string;entryPaid?:boolean;intro?:number;combatTime?:number;impactStop?:number;autoDecision?:number;hazard?:{remaining:number;tick:number;damage:number};journey?:JourneyState;id:string;stage:number;wave:number;mode:string;hp:number;maxHp:number;heroX:number;phase:BattleView['phase'];units:Fighter[];cooldowns:number[];timer:number;delay:number;clock:number;autoCd:number;compCd:number[];buff:number;shield:number;burn:number;burnTick:number;stun:number;boss:boolean;heroAttack:number;heroHurt:number;heroPending:number;projectiles:Projectile[];pressure:number;defensePressure:number;poison:number;poisonTick:number;slow:number;rewarded:boolean;curse?:number;perk?:Record<string,number>}
