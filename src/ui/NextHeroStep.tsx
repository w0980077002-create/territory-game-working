import type {Player} from '../core/types';
import {lang} from '../i18n';
import {nextHeroStep,type NextStep} from '../saga/nextHeroStep';
import {Icon} from './Icon';

const words={
 ru:{title:'Следующий шаг героя',day:'День',week:'Неделя',waiting:'Обновляются',trophy:['Выбрать трофей','Новая вещь ждёт твоего решения.','К трофею'],chapter:['Награда главы готова','Ты победил босса — забери заслуженное.','Забрать награду'],firstBoss:['Победи первого босса','Начни поход. За победу получишь первые трофеи.','К бою'],gift:['Дар дня готов','Забери бесплатную награду и продолжай поход.','К дару дня'],daily:['Награды дня готовы','Забери выполненные задания и активность.','К заданиям дня'],weekly:['Награды недели готовы','Забери заслуженные награды недели.','К заданиям недели'],campaign:['Следующий босс','Продолжай сагу, собирай добычу и развивай героя.','К бою']},
 en:{title:'Your next step',day:'Today',week:'This week',waiting:'Updating',trophy:['Choose your trophy','New gear is waiting for your decision.','View trophy'],chapter:['Chapter reward ready','You defeated a boss. Collect your earned reward.','Claim reward'],firstBoss:['Defeat your first boss','Start the adventure. Victory brings your first trophies.','To battle'],gift:['Daily gift ready','Collect the free reward and continue your journey.','View daily gift'],daily:['Daily rewards ready','Collect completed quests and activity rewards.','View daily quests'],weekly:['Weekly rewards ready','Collect your earned weekly rewards.','View weekly quests'],campaign:['Next boss','Continue the saga, collect loot and grow your hero.','To battle']},
} as const;

export function NextHeroStep({p,onAction}:{p:Player;onAction:(step:NextStep)=>void}){
 const step=nextHeroStep(p),w=words[lang],copy=w[step.kind];
 const progress=(v:NextStep['daily'])=>v.total?`${v.claimed}/${v.total}`:w.waiting;
 return <section className="effect-comparison next-hero-step" data-next-step={step.kind} aria-label={w.title}>
  <strong><Icon name="map"/>{w.title}</strong>
  <p><b>{copy[0]}</b><br/><small>{copy[1]}</small></p>
  {!!p.bosses&&<div className="game-metrics"><span className="game-metric">{w.day} · {progress(step.daily)}</span><span className="game-metric">{w.week} · {progress(step.weekly)}</span></div>}
  <button type="button" className="action" onClick={()=>onAction(step)}>{copy[2]}</button>
 </section>;
}
