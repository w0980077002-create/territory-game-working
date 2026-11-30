/** Hero funds (Shop 2.0, approved version 3): rewards for campaign stages actually reached. The free track is for
 * every player while the Shop is open; the paid track needs the fund bought on the server. Each step is claimed once
 * (receipt in p.claimed). Totals per fund: paid I 3 500 gems/20 seals/30 relic shards; II 3 600/30/50 + 200 essence;
 * III 3 600/30/60 + 300 essence; free 300 gems and 3 seals each. */
import type {Player} from './types';
import {grant,type Reward} from '../saga/rewards';

export interface FundStep {stage:number;free:Reward;paid:Reward}
export interface Fund {id:1|2|3;title:string;sku:string;steps:FundStep[]}

const FREE_GEMS=[0,50,0,50,0,100,0,100],FREE_SEALS=[1,0,0,1,0,0,0,1];
function steps(stages:number[],gems:number[],seals:number[],shards:number[],ess:number[]):FundStep[]{
 return stages.map((stage,i)=>({stage,
  free:{...(FREE_GEMS[i]?{gems:FREE_GEMS[i]}:{}),...(FREE_SEALS[i]?{res:{seal:FREE_SEALS[i]}}:{})},
  paid:{gems:gems[i],...(seals[i]||shards[i]||ess[i]?{res:{...(seals[i]?{seal:seals[i]}:{}),...(shards[i]?{shard:shards[i]}:{}),...(ess[i]?{ess:ess[i]}:{})}}:{})}}));
}
export const FUNDS:readonly Fund[]=[
 {id:1,title:'Фонд I «Путь дружинника»',sku:'bundle-fund-1',steps:steps([20,30,40,60,80,100,120,150],
  [200,250,300,350,450,550,650,750],[0,2,0,3,0,5,0,10],[0,0,5,0,10,0,5,10],[0,0,0,0,0,0,0,0])},
 {id:2,title:'Фонд II «Путь ярла»',sku:'bundle-fund-2',steps:steps([150,180,210,240,270,300,340,400],
  [300,350,400,400,450,500,550,650],[3,0,5,0,7,0,5,10],[5,5,5,5,5,5,10,10],[0,40,0,40,0,40,0,80])},
 {id:3,title:'Фонд III «Путь конунга»',sku:'bundle-fund-3',steps:steps([400,440,480,520,560,600,650,700],
  [300,350,400,400,450,500,550,650],[3,0,5,0,7,0,5,10],[5,5,5,5,10,10,10,10],[0,60,0,60,0,60,0,120])},
];
type Track='free'|'paid';
const key=(fund:number,step:number,track:Track)=>`fund:${fund}:${step}:${track}`;
export const fundClaimed=(p:Pick<Player,'claimed'>,fund:number,step:number,track:Track)=>p.claimed.includes(key(fund,step,track));

/** Steps that can be claimed now: reached stage, not yet claimed; paid ones only for owned funds. */
export function fundClaims(p:Pick<Player,'stage'|'claimed'>,fund:Fund,owned:readonly number[]){
 return fund.steps.flatMap((step,i)=>p.stage<step.stage?[]:(['free',...(owned.includes(fund.id)?['paid' as const]:[])] as Track[])
  .filter(track=>Object.keys(step[track]).length>0&&!fundClaimed(p,fund.id,i,track)).map(track=>({step:i,track,reward:step[track]})));
}
/** Gives every ready step of a fund once; returns the rewards given. */
export function claimFund(p:Player,fund:Fund,owned:readonly number[],now=Date.now()){
 const ready=fundClaims(p,fund,owned);
 for(const c of ready){grant(p,c.reward,now);p.claimed.push(key(fund.id,c.step,c.track));}
 return ready.map(c=>c.reward);
}
