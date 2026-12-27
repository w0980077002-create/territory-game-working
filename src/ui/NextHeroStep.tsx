import {useRef} from 'react';
import type {Player} from '../core/types';
import {lang} from '../i18n';
import type {NextStep} from '../saga/nextHeroStep';
import {chapterRewardFor} from '../saga/rewards';
import {RewardArt} from './RewardArt';
import './nextHeroStep.css';
import {Icon} from './Icon';
import {TAP_GUARD_MS} from './SagaUI';

const words={
 ru:{title:'Следующий шаг героя',day:'День',week:'Неделя',waiting:'Обновляются',trophy:['Выбрать трофей','Новая вещь ждёт твоего решения.','К трофею'],chapter:['Награда главы готова','Ты победил босса — забери заслуженное.','Забрать награду главы'],firstBoss:['Победи первого босса','Начни поход. За победу получишь первые трофеи.','На боевой экран'],gift:['Дар дня готов','Забери бесплатную награду и продолжай поход.','К дару дня'],daily:['Награды дня готовы','Забери выполненные задания и активность.','К заданиям дня'],weekly:['Награды недели готовы','Забери заслуженные награды недели.','К заданиям недели'],campaign:['Следующий босс','Продолжай сагу, собирай добычу и развивай героя.','На боевой экран']},
 en:{title:'Your next step',day:'Today',week:'This week',waiting:'Updating',trophy:['Choose your trophy','New gear is waiting for your decision.','View trophy'],chapter:['Chapter reward ready','You defeated a boss. Collect your earned reward.','Claim chapter reward'],firstBoss:['Defeat your first boss','Start the adventure. Victory brings your first trophies.','Return to battle screen'],gift:['Daily gift ready','Collect the free reward and continue your journey.','View daily gift'],daily:['Daily rewards ready','Collect completed quests and activity rewards.','View daily quests'],weekly:['Weekly rewards ready','Collect your earned weekly rewards.','View weekly quests'],campaign:['Next boss','Continue the saga, collect loot and grow your hero.','Return to battle screen']},
} as const;

export function NextHeroStep({p,step,onAction}:{p:Player;step:NextStep;onAction:(step:NextStep)=>void}){
 const w=words[lang],copy=w[step.kind],lastAction=useRef(-Infinity);
 const progress=(v:NextStep['daily'])=>v.total?`${v.claimed}/${v.total}`:w.waiting;
 return <section className="next-hero-step" data-next-step={step.kind} aria-label={w.title}>
  <div className="next-step-heading"><strong className="next-step-title"><Icon name="map"/><span className="next-step-label">{w.title}</span></strong>
   {!!p.bosses&&<div className="next-step-progress"><span>{w.day} · {progress(step.daily)}</span><span>{w.week} · {progress(step.weekly)}</span></div>}
  </div>
  <div className="next-step-copy"><b>{copy[0]}</b><small>{copy[1]}</small></div>
  {step.kind==='chapter'&&<RewardArt reward={chapterRewardFor(p.mission)}/>}
  <button type="button" className="action" onClick={()=>{const now=performance.now();if(now-lastAction.current<TAP_GUARD_MS)return;lastAction.current=now;onAction(step)}}>{copy[2]}</button>
 </section>;
}
