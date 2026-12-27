import {useState} from 'react';
import type {Player} from '../core/types';
import {stats} from '../core/formulas';
import {lang} from '../i18n';
import words from '../i18n/hero-schools.json';
import {specIndex,specs} from '../saga/specs';
import {runeName,runeRules,runeState,runeUpgradeCost} from '../saga/runes';
import {dailyVictoryRewards} from '../saga/soloEconomy';
import {Icon} from './Icon';
import {schoolPreview} from './schoolPreview';
import './heroSchool.css';


const w=words[lang];
const num=(n:number)=>n.toLocaleString(lang,{maximumFractionDigits:2});
type Props={p:Player;openHero:()=>void;inspectRune:(id:number)=>void};
export function HeroSchool(props:Props){
 const {p}=props;
 const [expanded,setExpanded]=useState(false);
 return <details className="saga-disclosure hero-school" onToggle={event=>setExpanded(event.currentTarget.open)}>
  <summary><Icon name="book"/><span>{w[p.heroClass]} · {specs[p.heroClass][specIndex(p)].name}</span></summary>
  {expanded&&<SchoolBody {...props}/>}
 </details>;
}

function SchoolBody({p,openHero,inspectRune}:Props){
 const selected=specIndex(p);
 const [index,setIndex]=useState(selected);
 const {spec,skills,arenaSpeed,attributes:s}=schoolPreview(p,index);
 const comparing=index!==selected;
 const active=comparing?stats(p):s;
 const change=(from:string,to:string)=>comparing&&from!==to?from+' → '+to:to;
 const percent=(value:number)=>num(value*100)+'%';
 const mageEffect=(chain:boolean)=>chain?w.multiple:w.freeze;
 const state=runeState(p);
 const routes=dailyVictoryRewards.map(r=>`№${r.win} +${r.scroll}`).join(' · ');
 return <div className="school-body">
   <div className="school-choice">{specs[p.heroClass].map((option,i)=>
    <button type="button" key={option.id} aria-pressed={index===i} onClick={()=>setIndex(i)}>{option.name}
     <small>{i===selected?w.active:w.preview}</small>
    </button>)}</div>
   <p>{w.solo} · {w[spec.id]}</p>
   <div className="school-comparison">
    <small>{comparing?w.comparison:w.current}</small>
    {p.heroClass==='berserker'?<>
     <div>{w.defense} {change(num(active.defense),num(s.defense))}</div>
     <div>{w.lifesteal} {change(percent(active.lifesteal),percent(s.lifesteal))}</div>
    </>:p.heroClass==='ranger'?<>
     <div>{arenaSpeed===s.aspd?num(s.aspd):<>{w.campaign} {num(s.aspd)} · {w.arena} {num(arenaSpeed)}</>} {w.speed}</div>
     <div>{w.crit} {change(percent(active.crit)+' ×'+num(active.critDamage),percent(s.crit)+' ×'+num(s.critDamage))}</div>
    </>:<>
     <div>{w.skillDamage} ×{num(s.skillDamage)}</div>
     <div>{change(mageEffect(specs[p.heroClass][selected].id==='chain'),mageEffect(spec.id==='chain'))}</div>
    </>}
   </div>
   <small>{w.unlock}</small>
   <h4>{w.strike}</h4>
   <small>{w.explanation}</small>
   {[skills[0],skills[2],skills[1]].map(k=>{
    const unit=k.id===1?w.seconds:'%';
    return <div key={k.id} className="school-skill">
     {k.id===1&&<h4>{w.control}</h4>}
     <strong>{k.name}</strong> · {w.level} {k.level}
     <div>{num(k.current)}{unit}{k.next===null||k.cost===null?w.max:` → ${num(k.next)}${unit} · ${num(k.cost)} ${w.gold}`}</div>
     {k.id===1&&<div>{w.basic} +{num(30*k.power)}%</div>}
     <small>{w.campaign} {num(k.solo)}{w.seconds} · {w.arena} {num(k.arena)}{w.seconds}</small>
    </div>;
   })}
   <h4>{w.runes}</h4>
   <small>{w.sources} {routes}.
    {' '}{w.summon} · {runeRules.summon} {w.duplicates}</small>
   {skills.map(({variant})=>{
    const rank=state.ranks[variant],cost=runeUpgradeCost(rank,state.dust);
    const bonus=(n:number)=>'+'+num(n*runeRules.upgradeEffect*100)+'%';
    return <button className="school-rune" type="button" key={variant} onClick={()=>inspectRune(variant)}>
     <strong>{runeName(variant)}</strong> · {bonus(rank)}{rank<runeRules.rankCosts.length?' → '+bonus(rank+1):w.max}
     <small>{!rank?`${state.dust}/${runeRules.unlockDust} ${w.unlockDust}`:cost&&`${cost.scrolls} ${w.scrolls} + ${cost.dust} ${w.dust}`}</small>
    </button>;
   })}
   <h4>{w.mastery}</h4>
   <p>{w.fury} {p.talents[0]} · {w.fortitude} {p.talents[1]} · {w.luck} {p.talents[2]}</p>
   <small>{w.talents}</small>
   <p>{w.gear} · {spec.pairs}</p>
   <small>{w.switchHint}</small>
   <button className="action secondary" type="button" onClick={openHero}>{w.hero}</button>
  </div>;
}
