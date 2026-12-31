import type {Player} from '../core/types';
import {useGame} from '../core/store';
import {tr} from '../i18n';
import {heroIds,heroSets,gearPreview,equippedParts,parts,type HeroSet} from '../saga/heroSets';
import {hunt,planPart,selectSet,costs,forgePart,materialName} from '../saga/hunt';
import {HeroIcon} from './HeroIcon';
import './heroHunt.css';


export function HeroBonuses({id,p}:{id:HeroSet;p:Player}){
 const def=heroSets[id],n=equippedParts(p,id),active=def.hero===p.heroClass;
 return <div className="hero-bonus">
  <strong>Solo · {def.name} · {n}/6</strong>
  <small>{def.tag} · {active?tr('Специализация активна'):tr('Другой класс · только характеристики')}</small>
  {def.bonuses.map((b,i)=><div key={i} style={{color:active&&n>=2*i+2?def.color:undefined}}><b>{2*i+2}</b> {b}</div>)}
 </div>
}
export function HeroHunt({p,compact=false}:{p:Player;compact?:boolean}){
 if(!gearPreview||p.bosses<1)return null;
 const {target}=hunt(p),def=heroSets[target];
 const plans=parts.map((_,i)=>planPart(p,target,i));
 const g=useGame.getState();
 return <details className="hero-hunt" open={!compact}>
  <summary>{tr('Цель охоты')} · {plans.filter(r=>r.owned).length}/6{import.meta.env.DEV?' · TEST':''}</summary>
  <div className="hunt-switch">{heroIds.map(id=><button key={id} aria-pressed={id===target}
    onClick={()=>selectSet(id)}>{heroSets[id].tag}</button>)}</div>
  <HeroBonuses p={p} id={target}/>
  <p>{tr('Кузница · 100% за победы и 1 материал региона. Победы общие для трёх наборов. Поздние рецепты требуют боссов с этапа 10.')}</p>
  {plans.map(({key,owned,done,open,wins,ready,material},i)=>{
   const worn=p.equipment[parts[i]]?.id===key;
   const source=i===3?tr('Боссы Логова'):i>=4?tr('Боссы кампании 10+'):tr('Боссы кампании');
   return <div className="hunt-part" key={key}>
    <HeroIcon art={key}/><div><strong>{def.names[i]}</strong>
     <small>{source}{!done&&<> · {wins}/{costs[i]} · {open?tr('Открыто'):tr('Закрыто')}</>}</small>
     {!done&&<small>{material?<>1 × {materialName(material)}</>:tr('Нужен материал региона')}</small>}
    </div>
    <button data-part={key} disabled={!ready&&!owned} onClick={()=>{
     if(worn)g.unequip(parts[i]);
     else if(owned)g.select(key);
     else if(forgePart(target,i))g.select(key);
     else g.notice(tr('Проверьте сохранение и условия ковки'));
    }}>{worn?tr('Снять вещь'):owned?tr('Сравнить'):done?tr('Получено'):tr('Ковать')}</button>
   </div>
  })}
 </details>
}
