import test from 'node:test';
import assert from 'node:assert/strict';
import {installHeadless} from '../scripts/sim/bot';
installHeadless();
import {bossScout} from '../src/saga/bossScout';
import {hallOfFame} from '../src/saga/hallOfFame';
import {Battle} from '../src/game/Battle';
import {campaignPlan} from '../src/saga/regions';
import {encounterBriefs} from '../src/game/Chapter';
import {freshPlayer,useGame} from '../src/core/store';
import {sagaOf,setFlag} from '../src/saga/save';
import {loadDictionary,translate} from '../src/i18n';
import en from '../src/i18n/en.json';
import polish from '../src/i18n/en.polish.json';
import words from '../src/i18n/boss-scout.json';
import type {Player} from '../src/core/types';

const classes:Player['heroClass'][]=['berserker','ranger','mystic'] as Player['heroClass'][];
const at=(stage:number,heroClass=classes[0]):Player=>{const p=freshPlayer();p.stage=stage;p.wave=5;p.heroClass=heroClass;p.horn=0;p.talents=[0,0,stage%5];sagaOf(p);if(stage>1)p.claimed.push('first-boss-relic');return p};
const enter=(p:Player)=>useGame.setState({p,auto:false,panel:null,selected:null,recoveryRequired:false,speed:1,notice:()=>{}});

test('the card names exactly the attacks the battle itself will choose, in every phase of all sixty bosses and a legend lap',()=>{
 for(let stage=1;stage<=122;stage++){
  const p=at(stage);enter(p);const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
  try{
   b.mode='campaign';b.spawn();const u=b.units[0],inner=b as unknown as {scripted:boolean;upcoming(x:typeof u):{ability:string}|undefined};
   assert.equal(b.boss,true);
   const real=[1,2,3].map(phase=>{const seen=new Set<string>();for(let strikes=0;strikes<12;strikes++){const foe={...u,bossPhase:phase,strikes};seen.add((inner.scripted?inner.upcoming(foe):undefined)?.ability??(b.chapterBoss()&&phase>1?['Ледяной кокон','Ядовитый прилив'][phase-2]:b.enemyAbility(foe)))}return [...seen].sort()});
   assert.deepEqual(bossScout(p).phases.map(m=>m.map(x=>x.ability).sort()),real,'stage '+stage+' '+u.id);
  }finally{b.stopped=true;b.unbind()}
 }
});
test('«heals the boss» and the ground mark are promised only where the fight really has them',()=>{
 for(const stage of [1,2,3,4,5,10,25,30,40,41,42,43,46,50,56,60,61])for(const [phase,share] of [[1,.9],[2,.5],[3,.2]]){
  const p=at(stage),scout=bossScout(p);enter(p);const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
  try{
   b.mode='campaign';b.spawn();b.running=true;b.phase='fight';b.intro=0;b.autoCd=1e6;b.compCd=[1e6,1e6];b.brain.guard=b.brain.dive=1e6;b.brain.rescued=true;b.syncStats=()=>false;b.maxHp=b.hp=1e12;b.timer=1e6;
   const u=b.units[0],healed=new Set<string>(),acted=new Set<string>();b.units=[u];u.affix=undefined;u.bossPhase=phase;u.cd=.1;
   let mark=false,ability='';
   for(let i=0;i<60*45;i++){
    u.hp=u.max*share;b.stun=0;b.burn=0;b.enemyStep(u,1/60);
    if(u.windup>0){ability=u.ability;mark||=!!(b as unknown as {shownPattern(x:typeof u):unknown}).shownPattern(u)}
    if(u.actionTime>0||u.hp>u.max*share)acted.add(ability);if(u.hp>u.max*share+1e-6)healed.add(ability);
   }
   assert.equal(u.bossPhase,phase);const moves=scout.phases[phase-1];
   assert.deepEqual([...acted].sort(),moves.map(m=>m.ability).sort(),`stage ${stage} phase ${phase}`);
   assert.deepEqual([...healed].sort(),moves.filter(m=>m.heals).map(m=>m.ability).sort(),`heals: stage ${stage} phase ${phase}`);
   if(stage>1)assert.equal(mark,scout.marks,'mark: stage '+stage);
  }finally{b.stopped=true;b.unbind()}
 }
});
test('the same spider in three places: her own attacks and advice at stage 1, the scripts at stages 10 and 61',()=>{
 const names=(stage:number)=>bossScout(at(stage)).phases.map(m=>m.map(x=>x.ability));
 assert.deepEqual(names(1),[['Ловчая сеть'],['Ледяной кокон'],['Ядовитый прилив']]);
 for(const stage of [10,61]){assert.equal(campaignPlan(stage,5).units[0].id,'spider_queen');assert.notDeepEqual(names(stage),names(1));assert.equal(bossScout(at(stage)).advice,undefined)}
 assert.equal(bossScout(at(1)).advice,encounterBriefs[4].hint);
});
test('the blade is promised only until its receipt is written',()=>{
 const p=freshPlayer();assert.deepEqual(bossScout(p).trophy,{name:'Клинок ледяного шёлка'});p.claimed.push('first-boss-relic');assert.equal(bossScout(p).trophy,undefined);
});
test('the shown reward is the paid one, for three classes along the whole road',()=>{
 for(const heroClass of classes)for(const stage of [1,2,5,9,10,11,20,33,40,59,60,61,130]){
  const p=at(stage,heroClass);enter(p);const shown=bossScout(p).reward,before=structuredClone(p),id='scout-'+heroClass+stage;
  assert.equal(useGame.getState().win('campaign',id),true);const after=useGame.getState().p;
  assert.deepEqual(after.rewardOffer?.bossReward,{...shown},'stage '+stage);
  assert.equal(after.gold-before.gold,shown.gold);assert.equal(after.gems-before.gems,shown.gems);assert.equal(after.horn-before.horn,shown.horn);
  for(const [mat,n] of Object.entries(shown.mats??{}))assert.equal((after.saga!.n['mat:'+mat]??after.saga!.n[mat]??0)-(before.saga!.n['mat:'+mat]??before.saga!.n[mat]??0),n);
 }
});
test('a trophy is called guaranteed only when every victory gives it',()=>{
 const random=Math.random;
 try{for(const stage of [1,2,10,20,30,40,50,60,70,80])for(const owned of [false,true])for(const roll of [.0001,.5,.9999]){
  const p=at(stage);if(owned){for(const f of ['cutlass','crown','echo','aquila','heart'])setFlag(p,'perk:'+f);setFlag(p,'finale:'+(stage/10-1));if(stage===1)p.claimed.push('first-boss-relic')}
  enter(p);const promised=bossScout(p).trophy;Math.random=()=>roll;
  const id=`trophy-${stage}-${owned}-${roll}`;assert.equal(useGame.getState().win('campaign',id),true);Math.random=random;
  const after=useGame.getState().p,item=after.inventory.find(i=>i.id===after.rewardOffer?.itemId)!;assert.ok(item);
  if(owned)assert.equal(promised,undefined);
  else if(stage===2)assert.equal(promised,undefined);
  else if(promised!.setArmor)assert.deepEqual([item.slot,item.set],['armor','frost']);
  else assert.equal(item.name,promised!.name);
 }}finally{Math.random=random}
});
test('looking changes nothing and the text is fully English for an English player',()=>{
 loadDictionary({...en,...polish} as Record<string,string>);
 assert.deepEqual(Object.keys(words.en),Object.keys(words.ru));for(const text of Object.values(words.en))assert.doesNotMatch(text,/[а-яё]/i);
 for(let stage=1;stage<=60;stage++){
  const p=at(stage),before=JSON.stringify(p),scout=bossScout(p);assert.equal(JSON.stringify(p),before);assert.equal(hallOfFame(stage).victories,stage-1);
  for(const text of [...scout.phases.flat().map(m=>m.ability),scout.trophy?.name??'',scout.advice??''])assert.doesNotMatch(translate(text),/[а-яё]/i,text);
 }
});
