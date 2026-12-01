import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {onAdReward} from '../community/ads';
import {combineRewards,type Reward} from '../saga/rewards';
import {RewardArt} from './RewardArt';
import {CardDialog} from './SagaUI';

/** One clear window with the pictures of what a confirmed rewarded view gave, from any place of the game. */
export function AdRewardDialog(){
 const [reward,setReward]=useState<Reward>();
 useEffect(()=>onAdReward(r=>setReward(old=>old?combineRewards([old,r]):r)),[]);
 if(!reward)return null;
 const close=()=>setReward(undefined);
 // A portal keeps the window outside the game view, which is inert while a section of the game is open.
 return createPortal(<CardDialog title="Награда за просмотр" className="ad-reward-dialog" onClose={close}
  actions={<button type="button" className="action" onClick={close}>Забрать</button>}>
  <p>Просмотр подтверждён. Награда уже у героя:</p>
  <RewardArt reward={reward} names/>
 </CardDialog>,document.body);
}
