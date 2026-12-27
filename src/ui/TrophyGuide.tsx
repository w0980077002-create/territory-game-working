import {useState} from 'react';
import type {HeroClass,Player,Item} from '../core/types';
import {useGame} from '../core/store';
import {art,classNames,heroArt,slotNames} from '../data/catalog';
import {companions} from '../dark/rules';
import {huntModes} from '../core/gear';
import {wingLook,wingLookList} from '../saga/collections';
import {perks,type PerkId} from '../saga/gear';
import {lang} from '../i18n';
import copy from '../i18n/trophy-guide.json';
import {huntRoutes,trophyKey,trophySources} from './trophySources';
import './trophyGuide.css';

const w=copy[lang];
export function TrophyGuide({p,item}:{p:Player;item?:Item}){
 const open=useGame(s=>s.open);
 const key=item&&trophyKey(item);
 if(item&&!key)return null;
 const groups=trophySources(p).filter(g=>!item||g.items.some(i=>i.key===key));
 if(!groups.length)return null;
 return <details className="vvr-guide trophy-guide"><summary>{w.guide}</summary>
  {!item&&<small>{w.note}</small>}
  {groups.map(({items,mode})=><section key={mode}>
   <button type="button" onClick={()=>open(huntRoutes[mode])}>{huntModes[mode]} {!item&&<b>{items.filter(i=>i.found).length}/{items.length}</b>} →</button>
   {!item&&items.map(i=><div key={i.key}><span aria-label={i.found?w.have:w.seek}>{i.found?'✓':'○'}</span> <span>{i.name}</span>
    {i.key.startsWith('p:')&&<small>{perks[i.key.slice(2) as PerkId].source}</small>}</div>)}
  </section>)}
 </details>;
}

export function WingFitting({p}:{p:Player}){
 const [hero,setHero]=useState(p.heroClass);
 const active=wingLook(p),looks=wingLookList.filter(l=>l.unlocked(p));
 const [id,select]=useState(active.id);
 const look=looks.find(l=>l.id===id)??active;
 return <details className="vvr-guide wing-fitting"><summary>{w.preview} · {looks.length}/{wingLookList.length}</summary>
  <small>{w.noteWing}</small>
  <div className="fitting-row">{(Object.keys(heroArt) as HeroClass[]).map(h=><button type="button" key={h} aria-pressed={hero===h} onClick={()=>setHero(h)}>{classNames[h]}</button>)}</div>
  <div className="fitting-pair"><img src={art(heroArt[hero])} alt={classNames[hero]}/><img src={art('ui-wings')} alt={look.name} style={{filter:look.filter}}/></div>
  <small>{w.look} · <b>{look.name}</b></small>
  <div className="fitting-row">{looks.map(l=><button type="button" key={l.id} aria-pressed={look.id===l.id} onClick={()=>select(l.id)}>{l.name}</button>)}</div>
  <small>{w.active} · <b>{p.equipment.wings&&p.wingVisible?active.name:w.off}</b></small>
  <strong>{w.worn} · <span>{classNames[p.heroClass]}</span></strong>
  {(['weapon','helmet','wings'] as const).map(slot=><small key={slot}><span>{slotNames[slot]}</span> · <b>{p.equipment[slot]?.name??'—'}</b></small>)}
 </details>;
}

export function CompanionTales(){
 const open=useGame(s=>s.open);
 return <details className="vvr-guide companion-tales"><summary>{w.tales}</summary>
  {(['goose_aviator','brown_white_dog','08_armored_boar'] as const).map(id=><section key={id}><strong>{companions[id].name}</strong><small>{w[id]}</small></section>)}
  <small>{w.grow}</small><button type="button" onClick={()=>open('companions')}>{w.go} →</button>
 </details>;
}
