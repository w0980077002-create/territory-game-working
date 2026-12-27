import {useState} from 'react';
import type {Player} from '../core/types';
import {lang} from '../i18n';
import {specIndex,specs,type SpecId} from '../saga/specs';
import {runeName,runeRules,runeState,runeUpgradeCost} from '../saga/runes';
import {dailyVictoryRewards} from '../saga/soloEconomy';
import {Icon} from './Icon';
import {schoolPreview} from './schoolPreview';
import './heroSchool.css';

const t=(ru:string,en:string)=>lang==='en'?en:ru;
const num=(n:number)=>n.toLocaleString(lang,{maximumFractionDigits:2});
const schools={
 berserker:t('Школа воина','Warrior school'),
 ranger:t('Школа силача','Strongman school'),
 runologist:t('Школа мага','Mage school'),
};
const tactics:Record<SpecId,string>={
 onslaught:t('Бей одну цель подряд, чтобы нарастить урон. Вампиризм вернёт здоровье.','Keep hitting one target to build damage and heal through lifesteal.'),
 bastion:t('Сорви замах врага, чтобы получить щит и открыть контратаку.','Interrupt a wind-up to gain a shield and prepare a counterattack.'),
 deadeye:t('Скорость даёт больше попыток нанести крит. Молот Тора наносит серию ударов.','Attack speed gives more chances to land a critical hit. Thor’s Hammer strikes repeatedly.'),
 trapper:t('Обычные атаки замедляют цель. Каждый четвёртый выстрел может сорвать замах.','Basic attacks slow the target. Every fourth shot can interrupt a wind-up.'),
 frostweave:t('Заморозь цель Сокрушительным ударом на 1,5 с. Разгон ускорит возврат удара.','Freeze a target with Crushing Strike for 1.5 s. The haste rune helps it recharge.'),
 chain:t('Молот Тора поражает до трёх целей. Рунный круг усиливает навыки.','Thor’s Hammer hits up to three targets. Rune Circle boosts skill damage.'),
};
type Props={p:Player;openHero:()=>void;inspectRune:(id:number)=>void};
export function HeroSchool(props:Props){
 const {p}=props;
 const [expanded,setExpanded]=useState(false);
 return <details className="saga-disclosure hero-school" onToggle={event=>setExpanded(event.currentTarget.open)}>
  <summary><Icon name="book"/><span>{schools[p.heroClass]} · {specs[p.heroClass][specIndex(p)].name}</span></summary>
  {expanded&&<SchoolBody {...props}/>}
 </details>;
}

function SchoolBody({p,openHero,inspectRune}:Props){
 const selected=specIndex(p);
 const [index,setIndex]=useState(selected);
 const {spec,skills,attributes:s}=schoolPreview(p,index);
 const state=runeState(p);
 const routes=dailyVictoryRewards.map(r=>`№${r.win} +${r.scroll}`).join(' · ');
 return <div className="school-body">
   <div className="school-choice">{specs[p.heroClass].map((option,i)=>
    <button type="button" key={option.id} aria-pressed={index===i} onClick={()=>setIndex(i)}>{option.name}
     <small>{i===selected?t('Активна','Active'):t('Примерить','Preview')}</small>
    </button>)}</div>
   <p>{t('Тактика Solo','Solo tactics')} · {tactics[spec.id]}</p>
   <p>{t('С текущими вещами и рунами','With current gear and runes')} · {p.heroClass==='berserker'?
    <>{t('Защита','Defense')} {s.defense} · {t('Вампиризм','Lifesteal')} {num(s.lifesteal*100)}%</>:p.heroClass==='ranger'?
    <>{num(s.aspd)} {t('атак/с','hits/s')} · {t('Крит','Crit')} {num(s.crit*100)}% ×{num(s.critDamage)}</>:
    <>{t('Урон навыков','Skill damage')} ×{num(s.skillDamage)}</>}</p>
   <small>{t('Все три навыка доступны сразу. Золото дают бои.','All three skills are available from the start. Fight to earn gold.')}</small>
   <h4>{t('Удар','Strike')}</h4>
   <small>{t('Сейчас → следующий уровень · % атаки за удар до защиты или длительность Клича. Перезарядка без временных эффектов.','Now → next level · % attack per hit before defense or Call duration. Cooldowns exclude temporary effects.')}</small>
   {[skills[0],skills[2],skills[1]].map(k=>{
    const unit=k.id===1?t(' с',' s'):'%';
    return <div key={k.id} className="school-skill">
     {k.id===1&&<h4>{t('Защита и контроль','Defense and control')}</h4>}
     <strong>{k.name}</strong> · {t('ур.','Lv.')} {k.level}
     <div>{num(k.current)}{unit}{k.next===null||k.cost===null?t(' · максимум',' · max'):` → ${num(k.next)}${unit} · ${num(k.cost)} ${t('золота','gold')}`}</div>
     {k.id===1&&<div>{t('Обычные удары','Basic attacks')} +{num(30*k.power)}%</div>}
     <small>Solo {num(k.solo)}{t(' с',' s')} · {t('Арена','Arena')} {num(k.arena)}{t(' с',' s')}</small>
    </div>;
   })}
   <h4>{t('Руны','Runes')}</h4>
   <small>{t('Варианты бесплатны. Свитки за ежедневные победы','Variants are free. Daily victory scrolls')} {routes}.
    {' '}{t('Руны → Призыв','Runes → Summon')} · {runeRules.summon} {t('свитков. Повтор даёт пыль.','scrolls. Duplicates give dust.')}</small>
   {skills.map(({variant})=>{
    const rank=state.ranks[variant],cost=runeUpgradeCost(rank,state.dust);
    const bonus=(n:number)=>'+'+num(n*runeRules.upgradeEffect*100)+'%';
    return <button className="school-rune" type="button" key={variant} onClick={()=>inspectRune(variant)}>
     <strong>{runeName(variant)}</strong> · {bonus(rank)}{rank<runeRules.rankCosts.length?' → '+bonus(rank+1):t(' · максимум',' · max')}
     <small>{!rank?`${state.dust}/${runeRules.unlockDust} ${t('пыли для открытия ранга','dust to unlock rank')}`:cost&&`${cost.scrolls} ${t('свитков','scrolls')} + ${cost.dust} ${t('пыли','dust')}`}</small>
    </button>;
   })}
   <h4>{t('Мастерство','Mastery')}</h4>
   <p>{t('Ярость','Fury')} {p.talents[0]} · {t('Стойкость','Fortitude')} {p.talents[1]} · {t('Удача','Luck')} {p.talents[2]}</p>
   <small>{t('Каждый уровень героя даёт очко. Герой → Таланты.','Each hero level grants a point. Hero → Talents.')}</small>
   <p>{t('Подойдут','Suggested gear')} · {spec.pairs}</p>
   <small>{t('Примерка ничего не меняет. Для смены открой «Сборка класса» или «Сохранённые сборки».','Preview makes no changes. Switch via Class build or Saved builds.')}</small>
   <button className="action secondary" type="button" onClick={openHero}>{t('К герою','Go to hero')}</button>
  </div>;
}
