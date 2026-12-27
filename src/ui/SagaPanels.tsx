import {HeroHunt,HeroBonuses} from './HeroHunt';
import {heroSetOf} from '../saga/heroSets';
import balance from '../../config/test-balance.v1.json';
import {ActivityTrack} from './ActivityTrack';
import {CompactFilter} from './CompactFilter';
/** Saga windows: chapter map, album and (later) every long-term system. Rendered inside the shared DialogShell. */
import {useGame} from '../core/store';
import {gearRules} from '../core/gear';
import type {Player} from '../core/types';
import {regions,regionIndex,stageInRegion,legendLap,hazards,STORY_STAGES} from '../saga/regions';
import {count} from '../saga/save';
import {squadState} from '../dark/rules';
import {FirstWeek} from './FirstWeek';
import {characters,art,heroArt} from '../data/catalog';
import {battle} from '../game/Battle';
import './sagaPanels.css';
const albumSources:Record<string,string>={companions:'Осколки из призыва',enemies:'Встречи основной главы',minibosses:'Логово мини-босса',bosses:'Боссы основной главы'};
const categoryNames:Record<string,string>={heroes:'Герои',companions:'Спутники',enemies:'Враги',minibosses:'Мини-боссы',bosses:'Боссы',special:'Жители'};
/** Six regions as one road. Shows real progress from the save, never a decorative map. */
export function ChapterMap({p}:{p:Player}){
 const open=useGame(s=>s.open),current=regionIndex(p.stage),lap=legendLap(p.stage),storyDone=p.stage>STORY_STAGES;
 return <div className="chapter-map">
  <header><strong>{storyDone?`Легендарные маршруты · круг ${lap}`:'Сага Севера'}</strong><span>{storyDone?'Шесть регионов возвращаются с растущей угрозой':`Пройдено ${Math.min(STORY_STAGES,p.stage-1)} из ${STORY_STAGES} этапов`}</span></header>
  <ol>{regions.map((r,i)=>{const done=storyDone?(current%6>i||false):current>i,active=current%6===i,cleared=active?stageInRegion(p.stage)-1:done?10:0,locked=!active&&!done&&!storyDone;
   return <li key={r.id} className={`${active?'active':''} ${done?'done':''} ${locked?'locked':''}`} style={{'--tone':r.look.glow} as React.CSSProperties}>
    <div className="chapter-head"><b>{i+1}</b><div><strong>{r.name}</strong><small>{r.tagline}</small></div><em>{done&&!active?'✓':locked?'🔒':`${cleared}/10`}</em></div>
    {active&&<><p>{r.story}</p><div className="chapter-nodes" aria-label={`Этапы региона: пройдено ${cleared} из 10`}>{r.bosses.map(([,title],n)=><i key={n} title={title} className={`${n<cleared?'won':n===cleared?'now':''} ${n===4||n===9?'boss':''}`}>{n===9?'♛':n===4?'☠':n+1}</i>)}</div>
     <dl><dt>Опасность</dt><dd>{hazards[r.hazard].name} — {hazards[r.hazard].hint}</dd><dt>Сейчас</dt><dd>Страж этапа: {r.bosses[stageInRegion(p.stage)-1][1]}</dd><dt>Владыка</dt><dd>{r.bosses[9][1]} · ресурс региона: {r.material}</dd></dl>
     <button className="action" onClick={()=>{battle?.challenge();open(null)}}>В путь · этап {i+1+lap*6}-{stageInRegion(p.stage)}</button></>}
    {done&&!active&&<p className="chapter-done">{r.finale}</p>}
   </li>})}</ol>
 </div>;
}
/** The album remembers every character really met in a fight (saved in saga.seen), not just the current encounter. */
export function Album({p}:{p:Player}){
 const squad=squadState(p),seen=new Set([...(p.saga?.seen??[]),...(p.encounter?.units.map(u=>u.id)??[]),heroArt[p.heroClass],...squad.owned]),total=characters.length,met=characters.filter(c=>seen.has(c.id)).length;
 return <><div className="album-summary"><Icon name="book"/><div><strong>Встречено {met} из {total}</strong><progress value={met} max={total} aria-label="Встреченные персонажи"/></div></div>
  {Object.keys(categoryNames).map(cat=>{const list=characters.filter(c=>c.category===cat);if(!list.length)return null;return <section key={cat}><h3>{categoryNames[cat]} · {list.filter(c=>seen.has(c.id)).length}/{list.length}</h3>
   <div className="collection-grid">{list.map(c=>{const known=seen.has(c.id)||cat==='heroes'||cat==='special',kills=count(p,'kill:'+c.id);return <div key={c.id} className={`${known?'recorded':'unrecorded'} category-${c.category}`}><small className="album-status">{cat==='heroes'?(heroArt[p.heroClass]===c.id?'Ваш герой':'Класс'):cat==='companions'?(squad.act.includes(c.id)?'В отряде':squad.owned.includes(c.id)?'В коллекции':'Осколки из призыва'):known?(kills?`Побед: ${kills}`:'Встречен'):(albumSources[cat]??'Не встречен')}</small><img loading="lazy" decoding="async" src={art(c.id)} alt={known?c.name.split(',')[0]:'Неизвестный'} style={known?undefined:{filter:'brightness(0) opacity(.55)'}}/><small>{known?c.name.split(',')[0]:'???'}</small></div>})}</div></section>})}
 </>;
}
// ───────────────────────── Stage B: builds, sets, forge, companions, quests ─────────────────────────
import {useEffect,useState} from 'react';
import type {Item,Slot} from '../core/types';
import {slotNames,slots,rarityNames,classNames} from '../data/catalog';
import {sets,setIds,setOf,setCounts,perkOf,perks,perkIds,engravings,engraveOf,materials,materialIds,matCount,dropRules,setChance,professions,professionWorkKey,masterworkStartStage,masterworkStatMultiplier,type SetId,type EngraveId} from '../saga/gear';
import {specs,specIndex} from '../saga/specs';
import {branches,branchOf,evoName,evoPower,nextEvolution,BRANCH_LEVEL,combos} from '../saga/companions';
import {reforge,reforgePlan,engrave,engravePlan,craftSet,craftPlan,setUnlocked,trade,pickSpec,pickBranch,buildsOf,saveBuild,applyBuild,forgeLevel,learnProfession,practiceProfession} from '../saga/actions';
import {personalWorkshop,workshopMastery,workshopRecipe,workshopRanks,workshopMaxXp,practiceMaterials,practiceXp,personalCraftXp,type ProfessionId} from '../saga/professions';
import {dailyView,weeklyView,activeStory,masteryView,masteryTiers,masteryGems,claimBoard,claimStory,claimMastery,ensureQuests,type QuestView} from '../saga/quests';
import {actualReward} from '../saga/events';
import {rewardText,type Reward} from '../saga/rewards';
import {Icon} from './Icon';
import {materialIcon,RewardArt} from './RewardArt';
const short=(v:number)=>v>=1e6?`${(v/1e6).toFixed(1)}M`:v>=1e4?`${(v/1000).toFixed(1)}K`:Math.round(v).toLocaleString('ru');
const Btn=({children,onClick,disabled=false,kind=''}:{children:React.ReactNode;onClick:()=>void;disabled?:boolean;kind?:string})=><button className={`action ${kind}`} onClick={onClick} disabled={disabled}>{children}</button>;
/** Set membership, perk and engraving of one item — shown inside every item card. */
export function SagaItemLines({item,p}:{item:Item;p:Player}){
 const id=heroSetOf(item);
 if(id)return <HeroBonuses id={id} p={p}/>;
 const set=setOf(item),perk=perkOf(item),rune=engraveOf(item);if(!set&&!perk&&!rune)return null;const n=set?setCounts(p)[set]:0;
 return <div className="saga-item-lines">
  {perk&&<div className="perk-line"><strong>✦ {perk.tag}</strong><p>{perk.text}</p><small>{perk.source}</small></div>}
  {set&&<div className="set-line" style={{'--tone':sets[set].color} as React.CSSProperties}><strong>Комплект «{sets[set].name}» · надето {n}/6</strong><ol>{sets[set].bonuses.map((b,i)=><li key={i} className={n>=(i+1)*2?'on':''}><b>{(i+1)*2}</b><span>{b}</span></li>)}</ol></div>}
  {rune&&<div className="rune-line"><b>{engravings[rune].sign}</b> {engravings[rune].name}: {engravings[rune].text}</div>}
 </div>;
}
/** Active set bonuses of the hero at a glance. */
export function SetSummary({p}:{p:Player}){
 const n=setCounts(p),active=setIds.filter(id=>n[id]>0);
 return <div className="saga-section"><HeroHunt p={p}/><h3>Комплекты</h3>{active.length?active.map(id=><div key={id} className="set-line" style={{'--tone':sets[id].color} as React.CSSProperties}><strong>{sets[id].name} · {n[id]}/6 <small>{sets[id].tag}</small></strong><ol>{sets[id].bonuses.map((b,i)=><li key={i} className={n[id]>=(i+1)*2?'on':''}><b>{(i+1)*2}</b><span>{b}</span></li>)}</ol></div>):<p className="hint">Предметы комплектов выпадают в своих регионах и куются по рецептам в Кузнице. 2, 4 и 6 вещей одного набора включают боевые бонусы.</p>}</div>;
}
/** Compact: one line with the current spec; both options and their details open on request. Same pickSpec. */
export function SpecChooser({p}:{p:Player}){
 const current=specIndex(p),list=specs[p.heroClass],chosen=list[current],[open,setOpen]=useState(false);
 return <div className="spec-compact">
  <button type="button" className="spec-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Icon name="skill"/><span><small>Сборка класса</small><strong>{chosen.name}</strong></span><b aria-hidden="true">{open?'▴':'▾'}</b></button>
  {open&&<div className="spec-panel">
   <div className="spec-options" role="group" aria-label="Сборка класса">{list.map((s,i)=><button key={s.id} type="button" className={current===i?'selected':''} aria-pressed={current===i} onClick={()=>pickSpec(i)}><strong>{s.name}</strong><small>{s.tag}</small></button>)}</div>
   <ul className="spec-lines">{chosen.lines.map(l=><li key={l}>{l}</li>)}</ul>
   <p className="hint">Сочетается: {chosen.pairs}. Меняется бесплатно между боями.</p>
  </div>}
 </div>;
}
export function BuildSlots({p}:{p:Player}){
 const list=buildsOf(p);
 return <div className="saga-section"><h3>Сохранённые сборки</h3>{[0,1,2].map(i=>{const b=list[i];return <div className="row" key={i}><Icon name="book"/><div className="row-content"><strong>Слот {i+1}{b?` · ${classNames[b.cls]} · ${specs[b.cls][b.spec]?.name??''}`:''}</strong><small>{b?`${Object.keys(b.gear).length} предметов · руны ${b.runes.map(r=>['ᚠ','ᚦ','ᛟ'][r]).join(' ')}`:'Пусто — сохраните текущий класс, руны, ветвь и экипировку'}</small></div><Btn onClick={()=>saveBuild(i)}>Сохранить</Btn>{b&&<Btn kind="secondary" onClick={()=>applyBuild(i)}>Надеть</Btn>}</div>})}</div>;
}
/** Reforge and engraving for the item in a slot. Shows price, material and the exact result before paying. */
export function ForgeBench({slot,p}:{slot:Slot;p:Player}){
 const item=p.equipment[slot];if(!item||slot==='wings')return null;const plan=reforgePlan(item,p),eng=engravePlan(item,p);
 return <div className="saga-section forge-bench"><h3>Кузнечный верстак</h3>
  {plan?<><p>Перековка до ур.{plan.next.level}: Атака {item.attack} → {plan.next.attack} · HP {item.hp} → {plan.next.hp} · Защита {item.defense} → {plan.next.defense}. Имя, редкость, усиления, комплект и свойство сохраняются.</p><Btn disabled={p.gold<plan.gold||matCount(p,plan.material)<plan.mats} onClick={()=>reforge(slot)}>Перековать · {short(plan.gold)} золота · {plan.mats} × {materials[plan.material].name} ({matCount(p,plan.material)})</Btn></>:<p className="hint">Предмет уже на уровне кузницы ({forgeLevel(p)}). Развивайте кузницу и героя, чтобы перековывать любимые вещи дальше.</p>}
  <p>Гравировка: одна руна на предмет. Цена {short(eng.gold)} золота и {eng.mats} × {materials[eng.material].name} ({matCount(p,eng.material)}).</p>
  <div className="engrave-grid">{(Object.keys(engravings) as EngraveId[]).map(id=><button key={id} className={item.engrave===id?'selected':''} disabled={item.engrave===id||p.gold<eng.gold||matCount(p,eng.material)<eng.mats} onClick={()=>engrave(slot,id)}><b>{engravings[id].sign}</b><span>{engravings[id].name}</span><small>{engravings[id].text}</small></button>)}</div>
 </div>;
}
export function Materials({p}:{p:Player}){return <div className="material-row">{[...materialIds,'dusk'].map(id=><span key={id} style={{'--tone':materials[id].color} as React.CSSProperties} title={materials[id].name}><Icon name={materialIcon(id)}/><b>{matCount(p,id)}</b><small>{materials[id].name}</small></span>)}</div>}
function initialRecipe(p:Player,personal:boolean){
 const owned=personal?personalWorkshop(p):undefined;
 const regions=workshopMastery(owned?.xp??0).current.regions;
 const unlocked=setIds.filter(id=>setUnlocked(p,id)&&(!personal||sets[id].region<regions));
 return (personal?unlocked.find(id=>matCount(p,sets[id].material)>=practiceMaterials):unlocked.at(-1))??unlocked[0]??'frost';
}
/** Shared set recipes and material exchange for the forge and workshops. */
export function Recipes({p,onFreeSpace,workshop=false}:{p:Player;onFreeSpace:()=>void;workshop?:boolean}){
 const openSource=useGame(s=>s.open),[set,setSet]=useState<SetId>(()=>initialRecipe(p,workshop&&!!personalWorkshop(p)));
 const [slot,setSlot]=useState<Slot>('weapon'),[from,setFrom]=useState('ice');
 const [master,setMaster]=useState<(typeof professions)[number]['id']|undefined>(workshop?professions[0].id:undefined);
 const [workshopPage,setWorkshopPage]=useState<'personal'|'npc'>(()=>personalWorkshop(p)?'personal':'npc');
 const [candidate,setCandidate]=useState<ProfessionId>();
 const recipePanel=workshop?'workshops':'forge';
 const personal=workshop&&workshopPage==='personal',owned=personalWorkshop(p);
 const profession=professions.find(entry=>entry.id===(personal?owned?.profession:master));
 const craftSlots:readonly Slot[]=profession?.slots??slots.filter(s=>s!=='wings');
 const selectedSlot=craftSlots.includes(slot)?slot:craftSlots[0];
 const mastersOpen=p.stage>=masterworkStartStage,open=setUnlocked(p,set),n=setCounts(p)[set];
 const plan=craftPlan(set,p,!!profession);
 const recipe=personal?workshopRecipe(p,set):undefined;
 const {current,next}=workshopMastery(owned?.xp??0);
 const selectedProfession=professions.find(entry=>entry.id===candidate);
 const switchWorkshop=(page:'personal'|'npc')=>{
  if(page===workshopPage)return;
  setSet(initialRecipe(p,page==='personal'));
  setWorkshopPage(page);
 };
 const chooseMaster=(next?:typeof profession)=>{
  setMaster(next?.id);
  if(next&&!(next.slots as readonly Slot[]).includes(slot))setSlot(next.slots[0]);
 };
 const bonus=recipe?.mastery.bonus??Math.round((masterworkStatMultiplier-1)*100);
 const full=p.inventory.length>=balance.loot_test_settings.starter_inventory_capacity;
 const ready=!full&&open&&(!profession||mastersOpen)&&(!recipe||recipe.available)&&p.gold>=plan.gold&&matCount(p,plan.material)>=plan.mats;
 return <div className="saga-section">
  {!workshop&&<HeroHunt p={p} compact/>}
  {workshop&&<>
   <div className="tabs wrap" role="group" aria-label="Вид мастерской">
    <button type="button" aria-pressed={personal} className={personal?'selected':''} onClick={()=>switchWorkshop('personal')}>Личная мастерская</button>
    <button type="button" aria-pressed={!personal} className={!personal?'selected':''} onClick={()=>switchWorkshop('npc')}>Мастера гавани</button>
   </div>
   <details className="saga-disclosure"><summary>Справочник профессий</summary>
    <ul>{professions.map(entry=><li key={entry.id}><strong>{entry.name}</strong> · {entry.slots.map(id=>slotNames[id]).join(', ')}</li>)}</ul>
    <p>Материалы дают победы в регионах. Тренируйтесь и изготавливайте вещи, чтобы открывать рецепты и улучшать качество.</p>
    <ul>{workshopRanks.map(rank=><li key={rank.xp}>{rank.name} · {rank.xp} опыта · {rank.regions} комплекта · +{rank.bonus}%</li>)}</ul>
    <p>Остальные профессии доступны через заказы мастерам гавани.</p>
   </details>
  </>}
  {personal&&!owned?<>
   <h3>Выбор профессии</h3>
   {mastersOpen?<>
    <p className="hint">Выберите одну постоянную специальность для этого героя.</p>
    <div className="tabs wrap" role="group" aria-label="Выбор профессии">{professions.map(entry=><button key={entry.id} type="button" aria-pressed={candidate===entry.id} className={candidate===entry.id?'selected':''} onClick={()=>setCandidate(entry.id)}>{entry.name}</button>)}</div>
    {selectedProfession&&<><p>{selectedProfession.slots.map(id=>slotNames[id]).join(', ')}</p><Btn onClick={()=>learnProfession(selectedProfession.id)}>Подтвердить выбор</Btn></>}
   </>:<p className="hint">Личная мастерская открывается после победы над владыкой первого региона.</p>}
  </>:<>
  {personal&&owned&&profession&&<>
   <h3>{profession.name} · {current.name}</h3>
   {next?<><p>Опыт профессии {owned.xp} / {next.xp} · далее {next.name}</p><progress aria-label="Опыт профессии" value={owned.xp} max={next.xp}/></>:<p>Максимальное мастерство · {workshopMaxXp} опыта</p>}
  </>}
  <h3>Рецепты комплектов</h3><Materials p={p}/>
  {!personal&&<div className="tabs wrap" role="group" aria-label={workshop?'Мастерские гавани':'Мастера кузницы'}>
   {!workshop&&<button type="button" aria-pressed={!master} className={!master?'selected':''} onClick={()=>chooseMaster()}>Обычные рецепты</button>}
   {professions.map(entry=><button type="button" key={entry.id} aria-pressed={master===entry.id} className={master===entry.id?'selected':''} onClick={()=>chooseMaster(entry)}>{entry.name}</button>)}
  </div>}
  {profession&&<p className="hint">{mastersOpen?`+${bonus}% к базовым характеристикам · редкий предмет без случайного броска`:'Мастера принимают заказы после победы над владыкой первого региона.'}</p>}
  {workshop&&mastersOpen&&profession&&<p className="hint">Изготовлено предметов · {count(p,professionWorkKey(profession.id))}</p>}
  <div className="tabs wrap" role="group" aria-label="Комплекты для ковки">{setIds.map(id=><button key={id} aria-pressed={set===id} className={set===id?'selected':''} onClick={()=>setSet(id)} style={{'--tone':sets[id].color} as React.CSSProperties}>{setUnlocked(p,id)&&(!personal||workshopRecipe(p,id).available)?'':'🔒 '}{sets[id].name}</button>)}</div>
  <div className="set-line" style={{'--tone':sets[set].color} as React.CSSProperties}><strong>{sets[set].name} · {sets[set].tag} · надето {n}/6</strong><ol>{sets[set].bonuses.map((b,i)=><li key={i} className={n>=(i+1)*2?'on':''}><b>{(i+1)*2}</b><span>{b}</span></li>)}</ol></div>
  <div className="inventory-order"><span>Слот</span><CompactFilter label="Слот для ковки" value={selectedSlot} onChange={v=>setSlot(v as Slot)} options={craftSlots.map(s=>({value:s,label:slotNames[s]+(setOf(p.equipment[s])===set?' ✓':'')}))}/></div>
  {recipe&&!recipe.available&&<p className="hint">Требуется звание «{recipe.required.name}». Этот комплект можно заказать мастеру гавани.</p>}
  {full&&<div className="capacity-help"><p className="hint">Рюкзак полон. Для готовой вещи нужно свободное место. В рюкзаке можно разобрать выбранную вещь.</p><Btn kind="secondary" onClick={onFreeSpace}>Освободить место</Btn></div>}
  <Btn disabled={!ready} onClick={()=>{if(useGame.getState().panel===recipePanel)craftSet(set,selectedSlot,personal?'personal':!!profession)}}>{open?`Выковать ур.${plan.level} · ${rarityNames[plan.rarity]}${profession?'':'+'} · ${plan.gold.toLocaleString('ru')} золота · ${plan.mats} × ${materials[plan.material].name}`:`Откроется в регионе «${regions[sets[set].region].name}»`}</Btn>
  {personal&&owned&&recipe&&next&&<>
   <p className="hint">Своя ковка даёт до {Math.min(personalCraftXp,workshopMaxXp-owned.xp)} опыта профессии.</p>
   <Btn kind="secondary" disabled={!open||!recipe.available||recipe.stock<practiceMaterials} onClick={()=>practiceProfession(set,owned.xp)}>Тренировать мастерство · +{Math.min(practiceXp,workshopMaxXp-owned.xp)} опыта за {practiceMaterials} × {materials[recipe.material].name}</Btn>
  </>}
  <Btn kind="secondary" onClick={()=>openSource(`source:${plan.material}:${recipePanel}`)}>Где получить · {materials[plan.material].name}</Btn>
  <p className="hint">Материалы дают победы в регионе: {Math.round(dropRules.materialWave*100)}% за встречу, {dropRules.materialBoss} за стража, {dropRules.materialFinale} за владыку. {!profession&&' Благословение даёт шанс выковать вещь на ступень лучше.'}</p>
  <div className="inventory-order"><span>Обмен 3 → 1</span><CompactFilter label="Материал для обмена" value={from} onChange={setFrom} options={materialIds.map(id=>({value:id,label:`${materials[id].name} (${matCount(p,id)})`}))}/></div>
  <Btn kind="secondary" disabled={matCount(p,from)<3||from===plan.material} onClick={()=>trade(from,plan.material)}>Обменять на {materials[plan.material].name}</Btn>
  </>}
 </div>;
}
/** Honest drop table of sets and named trophies. */
export function GearGuide({p}:{p:Player}){
 const campaignChance=Math.round(100*gearRules.drops.campaign.reduce((total,row)=>total+row.chance,0));
 const owned=new Set([...Object.values(p.equipment),...p.inventory,...(p.pendingLoot??[])].flatMap(i=>i?.perk?[i.perk]:[]));
 return <div className="saga-section"><HeroHunt p={p}/><h3>Именные трофеи саги</h3><p className="hint">Случайный именной трофей обычного босса кампании — {campaignChance}% суммарно. Владыка региона и хозяин Логова при первой победе отдают свой трофей. Комплектные вещи: {Math.round(setChance(dropRules.setChanceRegular,p.blessing)*100)}% с обычной добычи региона, {Math.round(setChance(dropRules.setChanceBoss,p.blessing)*100)}% с боссов, {Math.round(setChance(dropRules.setChanceHorn,p.blessing)*100)}% из Рога (растёт с Благословением).</p>
  {perkIds.filter(id=>id!=='compass').map(id=><div className="hunt-item" key={id}><Icon name={perks[id].icon}/><div><b>{perks[id].name} {owned.has(id)?'✓':''}</b><small>{perks[id].tag} · {perks[id].source}</small><p>{perks[id].text}</p></div></div>)}</div>;
}
export function CompanionGrowth({p,pet}:{p:Player;pet:0|1}){
 const level=p.companions[pet],branch=branchOf(p,pet),next=nextEvolution(level);
 return <div className="pet-growth"><div className="pet-evo"><b>{evoName(level)}</b><span>сила умений ×{evoPower(level).toFixed(2)}</span>{next&&<small>Следующая эволюция «{next.name}» на ур.{next.level}</small>}</div>
  <div className="spec-grid">{branches[pet].map((b,i)=><button key={b.name} className={`spec-card ${branch===i?'selected':''}`} disabled={level<BRANCH_LEVEL} aria-pressed={branch===i} onClick={()=>pickBranch(pet,i)}><strong>{b.name}</strong><small>{b.tag}</small><ul><li>{b.text}</li></ul></button>)}</div>
  {level<BRANCH_LEVEL&&<p className="hint">Ветвь открывается на {BRANCH_LEVEL} уровне спутника.</p>}
  <p className="hint">{pet===0?`Комбо: гусь срывает выстрел → ваш следующий удар «${combos.finish.label}» наносит +${Math.round(combos.finish.bonus*100)}%.`:`Комбо: пёс принимает удар → ваш следующий удар «${combos.riposte.label}» — крит и +${Math.round(combos.riposte.bonus*100)}%.`}</p></div>;
}
export type QuestTab = 'day'|'week'|'story'|'mastery';

function questActivity(keys:readonly string[]) {
 if(keys[0]==='horn')return 'loot';
 if(keys[0]==='state:set2')return 'equipment';
 if(['upgrade','reforge','engrave','craft'].includes(keys[0]))return 'forge';
 if(keys[0]==='win:dungeon')return 'dungeon';
 if(keys[0]==='win:arena'||keys[0]==='stat:arena')return 'arena';
 if(keys[0]==='stat:dark')return 'realm';
 if(keys[0].startsWith('cls:'))return 'hero';
 return 'campaign';
}

const questIcons:Record<string,string>={loot:'horn',equipment:'armor',forge:'hammer',dungeon:'lair-keeper',arena:'arena',realm:'portal',hero:'helmet',campaign:'scroll'};
const masteryIcons:Record<string,string>={'Классы':'helmet','Навыки':'skill','Спутники':'companion','Испытания':'arena','Мир':'map'};

function QuestRow({q,route,onClaim,onGo}:{route:string;q:{text:string;progress:number;goal:number;done:boolean;claimed:boolean;reward:Reward};onClaim:()=>void;onGo:()=>void}){
 return <div className={`quest-row ${q.claimed?'claimed':q.done?'ready':''}`}><Icon name={questIcons[route]}/><div><strong>{q.text}</strong>
  <div className="quest-prizes"><RewardArt reward={q.reward}/><small className="quest-progress">{short(Math.min(q.progress,q.goal))}/{short(q.goal)}</small></div>
  <i><b style={{width:`${Math.min(100,q.progress/q.goal*100)}%`}}/></i></div>
  {q.claimed?<span aria-label="Получено">✓</span>:<button className={q.done?"action claim-reward":"action secondary"} onClick={q.done?onClaim:onGo}>{q.done?'Забрать':'Перейти'}</button>}
 </div>;
}
function QuestRows({rows}:{rows:{id:string;route:string;q:Parameters<typeof QuestRow>[0]['q'];onGo:()=>void;onClaim:()=>void}[]}){
 const claimed=rows.filter(row=>row.q.claimed);
 const render=({id,...row}:typeof rows[number])=><QuestRow key={id} {...row}/>;
 return <>{rows.filter(row=>!row.q.claimed).map(render)}
  {claimed.length>0&&<details className="saga-disclosure"><summary>Получено · {claimed.length}</summary>{claimed.map(render)}</details>}
 </>;
}
const boardRow=(q:QuestView)=>({text:q.def.text,progress:q.progress,goal:q.def.goal,done:q.done,claimed:q.claimed,reward:q.reward});
/** Quest board: daily, weekly, story chain and mastery. All progress comes from saved counters. */
export function QuestBoard({p,tab,setTab,onGo}:{p:Player;tab:QuestTab;setTab:(tab:QuestTab)=>void;onGo:(route:string)=>void}){
 const g=useGame(),now=Date.now(),daily=dailyView(p,now),weekly=weeklyView(p,now),boardReady=!!daily.length&&!!weekly.length;
 useEffect(()=>{
  if(!boardReady&&!useGame.getState().recoveryRequired)useGame.getState().mutate(p=>{ensureQuests(p)});
 },[boardReady]);
 const claim=(fn:(p:Player)=>Reward|null)=>{
  let message='';
  if(!g.mutate(p=>{
   const before={horn:p.horn,hornAt:p.hornAt},reward=fn(p);
   if(reward)message=rewardText(actualReward(before,reward));
  })){g.notice('Не удалось сохранить награду');return}
  if(message)g.notice('Награда: '+message);
 };
 const count=(list:{done:boolean;claimed:boolean}[])=>list.filter(q=>q.done&&!q.claimed).length,story=activeStory(p),m=masteryView(p);
 return <div className="quest-board">
  {tab!=='mastery'&&<div className="tabs compact-tabs">{([['day','День',count(daily)],['week','Неделя',count(weekly)],['story','Сага',count(story)]] as const).map(([id,name,n])=><button key={id} className={tab===id?'selected':''} aria-pressed={tab===id} onClick={()=>setTab(id)}>{name}{n?<em>{n}</em>:null}</button>)}</div>}
  {tab==='day'&&<ActivityTrack p={p}/>}
  {tab==='day'&&<FirstWeek p={p} onGo={onGo}/>}
  {tab==='day'&&<QuestRows rows={daily.map(q=>({id:q.def.id,route:questActivity(q.def.keys),q:boardRow(q),onGo:()=>onGo(questActivity(q.def.keys)),onClaim:()=>claim(p=>claimBoard(p,'day',q.def.id))}))}/>}
  {tab==='week'&&<QuestRows rows={weekly.map(q=>({id:q.def.id,route:questActivity(q.def.keys),q:boardRow(q),onGo:()=>onGo(questActivity(q.def.keys)),onClaim:()=>claim(p=>claimBoard(p,'week',q.def.id))}))}/>}
  {tab==='story'&&<>{p.stage>STORY_STAGES&&<small>Награды завершённой кампании</small>}<QuestRows rows={story.map(q=>({id:q.id,route:'campaign',q,onGo:()=>onGo('campaign'),onClaim:()=>claim(p=>claimStory(p,q.id))}))}/></>}
  {tab==='mastery'&&[...new Set(m.map(v=>v.def.group))].map(group=><details className="saga-disclosure" key={group}><summary><Icon name={masteryIcons[group]}/><span>{group} · {m.filter(v=>v.def.group===group&&v.ready).length} готово</span></summary><QuestRows rows={m.filter(v=>v.def.group===group).map(v=>({
   id:v.def.id,route:questActivity(v.def.keys),q:{text:v.def.name+' · '+v.claimed+'/4',progress:v.value,goal:v.next,done:v.ready,claimed:v.claimed>=masteryTiers.length,reward:{gems:masteryGems[Math.min(3,v.claimed)],horn:Math.min(4,v.claimed+1)}},
   onGo:()=>onGo(questActivity(v.def.keys)),onClaim:()=>claim(p=>claimMastery(p,v.def.id)),
  }))}/></details>)}

 </div>;
}
