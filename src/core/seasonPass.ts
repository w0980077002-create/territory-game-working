/** Season pass tiers by server-recorded participation (Arena wins and world boss hits in the season).
 * Free track for everyone; the pass track (500 Stars on the server) adds gems and seals. Each tier is claimed once. */
import type {Player} from './types';
import {grant,type Reward} from '../saga/rewards';

export const PASS_TIERS:readonly {need:number;free:Reward;pass:Reward}[]=[
 {need:1,free:{gold:300},pass:{gems:200}},
 {need:3,free:{res:{seal:1}},pass:{res:{seal:2}}},
 {need:7,free:{horn:2},pass:{gems:300}},
 {need:12,free:{res:{seal:1}},pass:{res:{seal:3}}},
 {need:20,free:{gold:800},pass:{gems:1000}},
];
const key=(season:string,tier:number,track:'free'|'pass')=>`season:${season}:${tier}:${track}`;
export type SeasonView={id?:string;participation?:number;pass?:boolean}|null|undefined;

export function passClaims(p:Player,season:SeasonView){
 if(!season?.id)return [] as {tier:number;track:'free'|'pass';reward:Reward}[];
 const done=season.participation??0;
 return PASS_TIERS.flatMap((tier,i)=>done<tier.need?[]:(['free',...(season.pass?['pass' as const]:[])] as const)
  .filter(track=>!p.claimed.includes(key(season.id!,i,track))).map(track=>({tier:i,track,reward:tier[track]})));
}
/** Gives every reached and unclaimed tier; returns the rewards given. */
export function claimPass(p:Player,season:SeasonView,now=Date.now()){
 const ready=passClaims(p,season);
 for(const c of ready){grant(p,c.reward,now);p.claimed.push(key(season!.id!,c.tier,c.track));}
 return ready.map(c=>c.reward);
}
