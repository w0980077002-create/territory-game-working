import test from 'node:test';
import assert from 'node:assert/strict';
import {installHeadless,seedRandom,restoreRandom} from '../scripts/sim/bot';
installHeadless();
import {answerAt,mastery,pace,autoAnswers,bossPatterns,currentPattern,earlyStart,landed,nextPattern,ordinary,pauseShift,telegraphOf} from '../src/game/BossPatterns';
import {layoutLabels} from '../src/game/CombatLabels';
import {CombatVfx} from '../src/game/CombatVfx';
import {Battle} from '../src/game/Battle';
import {validEncounter} from '../src/game/snapshot';
import {freshPlayer,useGame} from '../src/core/store';
import {sagaOf} from '../src/saga/save';
import {lairReviveCost} from '../src/saga/lair';
import {miniIds,bossIds} from '../src/data/catalog';
import {floorBoss,newRealmRun,realmBox} from '../src/dark/realm';
import {loadDictionary,translate} from '../src/i18n';
import en from '../src/i18n/en.json';
import polish from '../src/i18n/en.polish.json';

const boss='capybara_bruiser',scripts=bossPatterns[boss],all=scripts.flat();
const flurry=all.find(p=>p.kind==='flurry')!,crush=all.find(p=>p.kind==='crush')!;
function lair(id=boss,mode='dungeon'){
 const p=freshPlayer();p.chaosite=100;p.gold=1e6;p.level=12;sagaOf(p).box.lair={id};
 useGame.setState({p,auto:false,panel:null,selected:null,recoveryRequired:false,speed:1,notice:()=>{}});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);
 b.mode=mode;b.spawn();b.entryPaid=true;b.running=true;b.phase='fight';b.intro=0;
 return b;
}
/** Only the boss acts: the hero stays silent, companions stay home, nobody dodges. */
function duel(b:Battle){
 b.brain.guard=1e6;b.brain.dive=1e6;b.brain.rescued=true;b.autoCd=1e6;b.compCd=[1e6,1e6];b.maxHp=b.hp=1e9;b.syncStats=()=>false;b.timer=1e6;
 if(b.followers)b.followers.thirdCooldown=1e6;
 return b;
}
const close=(b:Battle)=>{b.stopped=true;b.unbind();restoreRandom()};

test('every script keeps the ordinary damage and cycle length',()=>{
 for(const order of Object.values(bossPatterns)){assert.equal(order.length,3);for(const p of order.flat()){
  assert.ok(Math.abs(p.beats.reduce((n,b)=>n+b.share,0)-1)<1e-9,p.ability);
  assert.ok(Math.abs(p.windup-earlyStart(p)+p.action+pauseShift(p)-ordinary.windup-ordinary.action)<1e-9);
  assert.ok(2.1/1.3+pauseShift(p)-.45>.3,'a pause always remains');
  assert.ok(p.windup>=ordinary.windup,'the warning is never shorter than before');
  assert.equal(p.beats.at(-1)!.left,0);
 }}
});

test('attack order depends on the phase and finished attacks only',()=>{
 const u={id:boss,bossPhase:1,strikes:0} as never as Parameters<typeof nextPattern>[0];
 const kinds=(phase:number)=>[0,1,2,3,4].map(strikes=>nextPattern({...u,bossPhase:phase,strikes})!.kind);
 assert.deepEqual(kinds(1),['smash','smash','flurry','smash','smash']);
 assert.deepEqual(kinds(2),['wave','flurry','wave','crush','wave']);
 assert.deepEqual(kinds(3),['crush','flurry','wave','crush','flurry']);
 assert.equal(nextPattern({...u,id:'08_armored_boar'}),undefined);
 assert.equal(currentPattern({...u,ability:'Неизвестный удар'}),undefined);
});

test('each blow of a series lands once at any step',()=>{
 for(const dt of [.004,.016,.05,.1,2]){let left=flurry.action,n=0;while(left>0){const next=Math.max(0,left-dt);n+=landed(flurry,left,next).length;left=next}assert.equal(n,3,String(dt))}
});

for(const id of Object.keys(bossPatterns))test(`${id}: long-fight damage and side effects match the ordinary boss at 30, 60 and 120 fps and speed ×2`,()=>{
 const total=(phase:number,dt:number)=>{
  seedRandom(5);const b=duel(lair(id)),u=b.units[0];u.hp=u.max=1e9;u.hp=phase===1?1e9:phase===2?.6e9:.3e9;u.bossPhase=phase;
  let sum=0,pierced=0,healed=0,burnt=0,slowed=0;
  b.takeDamage=((attack:number,mult=1,piercing=false)=>{sum+=attack*mult;if(piercing)pierced+=attack*mult}) as typeof b.takeDamage;
  const hp=phase===1?.9e9:u.hp;
  for(let t=0;t<240;t+=dt){u.hp=hp;b.shield=1e9;b.slow=0;b.update(dt);healed+=Math.max(0,u.hp-hp)/u.max;burnt+=(1e9-b.shield)/u.atk;if(b.slow>2.5)slowed++}
  close(b);return {damage:sum/u.atk,pierced:pierced/u.atk,healed,burnt,slowed};
 };
 for(const phase of [1,2,3])for(const dt of [1/120,1/60,1/30,.1]){
  const own=bossPatterns[id],scripted=total(phase,dt);delete bossPatterns[id];
  let legacy;try{legacy=total(phase,dt)}finally{bossPatterns[id]=own}
  for(const k of ['damage','pierced','healed','burnt','slowed'] as const){
   const a=scripted[k],e=legacy[k];
   assert.ok(e===0?a===0:Math.abs(a/e-1)<.05,`${k}, phase ${phase}, dt ${dt}: ${a} vs ${e}`);
  }
 }
});

test('a reload continues the same series without repeating a blow',()=>{
 const b=duel(lair()),u=b.units[0];u.strikes=2;u.cd=0;b.update(.01);
 assert.equal(u.ability,flurry.ability);
 while(u.windup>0)b.update(.02);
 let hits=0;b.takeDamage=(()=>{hits++}) as typeof b.takeDamage;
 while(hits<1)b.update(.02);
 const shot=JSON.parse(JSON.stringify(b.snapshot()));assert.ok(validEncounter(shot));close(b);
 const c=duel(lair()),v=c.units[0];Object.assign(v,shot.units[0]);
 let rest=0;c.takeDamage=(()=>{rest++}) as typeof c.takeDamage;
 assert.equal(telegraphOf(v)!.done,1);
 while(v.actionTime>0)c.update(.02);
 assert.equal(rest,2);assert.equal(v.strikes,3);close(c);
});

test('the sword breaks the rest of a series and names a precise answer',()=>{
 const words=(setup:(b:Battle)=>void)=>{const b=duel(lair());setup(b);Object.assign(b,{manualSword:true});b.fx=[];b.counterSkill(0);const u=b.units[0],out={word:b.fx.find(f=>f.text)?.text,exposed:u.exposed,cd:u.cd,action:u.actionTime,windup:u.windup};close(b);return out};
 const start=(p:typeof flurry,windup:number,action=0)=>(b:Battle)=>Object.assign(b.units[0],{ability:p.ability,windup,castTotal:p.windup,actionTime:action});
 const early=words(start(crush,.8)),precise=words(start(crush,.2)),series=words(start(flurry,0,.4));
 assert.deepEqual([early.word,precise.word,series.word],['СОРВАНО!','КОНТРУДАР!','СЕРИЯ СБИТА!']);
 for(const r of [early,precise,series])assert.deepEqual([r.exposed,r.cd,r.action,r.windup],[early.exposed,2.5,0,0],'one break opens the boss equally');
 assert.equal(words(start(crush,1.4)).word,undefined,'too early: nothing happens');
});

test('the Moss Eater heals by each landed blow: a broken series heals less',()=>{
 const run=(cut:boolean)=>{const b=duel(lair('moss_eater')),u=b.units[0],greedy=bossPatterns.moss_eater[0][2];
  u.hp=u.max*.9;Object.assign(u,{ability:greedy.ability,windup:0,actionTime:greedy.action});b.takeDamage=()=>{};
  for(let i=0;i<40;i++){if(cut&&i===16)b.counterSkill(0);b.update(.02)}
  const healed=Math.round((u.hp/u.max-.9)*100);close(b);return healed};
 assert.equal(run(false),6);assert.equal(run(true),4);
});

test('auto-battle gets no extra time to break a series; the player does',()=>{
 const u={actionTime:flurry.action} as never as Parameters<typeof autoAnswers>[0];
 assert.equal(autoAnswers(u,flurry),true);
 assert.equal(autoAnswers({...u,actionTime:.7},flurry),false,'just before the first blow, as with an ordinary attack');
 assert.equal(autoAnswers({...u,actionTime:.5},flurry),false,'between blows');
 assert.equal(autoAnswers({...u,actionTime:.2},undefined),true);assert.equal(autoAnswers({...u,actionTime:.1},undefined),false);
});

test('a phase change in the middle of a series does not delay the next blow',()=>{
 const next=(scripted:boolean)=>{
  const own=bossPatterns[boss];if(!scripted)delete bossPatterns[boss];
  try{
   const b=duel(lair()),u=b.units[0];u.max=u.hp=1e9;// The sixth attack is a series, the seventh an ordinary wind-up; a long one may start a little later.
   Object.assign(u,{strikes:5,ability:scripted?flurry.ability:'Удар булавой',windup:0,actionTime:scripted?flurry.action:.28});
   let time=0,first=0,second=0;b.takeDamage=((_:number,mult?:number)=>{if(mult===undefined)return;/* the shockwave of phase II */if(!first){first=time;u.hp=.6e9}else if(!second&&time>first+1)second=time}) as typeof b.takeDamage;
   for(;time<6&&!second;time+=.01)b.update(.01);
   close(b);return [first,second];
  }finally{bossPatterns[boss]=own}
 };
 const [a1,a2]=next(true),[e1,e2]=next(false);
 assert.ok(Math.abs(a1-e1)<.03);assert.ok(Math.abs(a2-e2)<.05,`${a2} vs ${e2}`);
});

const swing=(b:Battle,windup:number,automatic=false)=>{
 b.stun=0;b.cooldowns=[0,0,0];b.projectiles=[];Object.assign(b.units[0],{ability:crush.ability,windup,castTotal:crush.windup,actionTime:0,exposed:0});b.fx=[];
 b.skill(0,automatic);for(let i=0;i<80&&b.projectiles.length;i++)b.stepProjectiles(.01);
 return b.fx.map(f=>f.text);
};
test('three marks stagger the boss: precise answers count twice, auto-battle earns none',()=>{
 const p=(hero:'ranger'|'berserker')=>{const b=duel(lair());useGame.setState({p:{...useGame.getState().p,heroClass:hero}});b.units[0].hp=b.units[0].max=1e9;return b};
 const auto=p('ranger');for(let i=0;i<5;i++)swing(auto,.2,true);
 assert.equal(auto.perk.stagger,undefined);assert.equal(auto.stun,0);assert.equal(auto.cooldowns[0],6,'no refund');close(auto);
 const b=p('ranger');
 assert.ok(swing(b,.2).includes('КОНТРУДАР!'));assert.equal(b.perk.stagger,2);assert.equal(b.cooldowns[0],6-mastery.refund);
 assert.ok(validEncounter(JSON.parse(JSON.stringify(b.snapshot()))));assert.equal(b.snapshot().perk!.stagger,2,'marks survive a reload');
 assert.ok(swing(b,.8).includes('ОШЕЛОМЛЁН!'));assert.equal(b.perk.stagger,0);assert.equal(b.cooldowns[0],mastery.stagger,'the sword is ready when the boss comes to');
 assert.equal(b.stun,mastery.stagger);assert.ok(b.units[0].exposed!>=mastery.stagger);
 let hits=0;b.takeDamage=(()=>{hits++}) as typeof b.takeDamage;for(let t=0;t<mastery.stagger;t+=.02)b.update(.02);
 assert.equal(hits,0,'a staggered boss does not attack');close(b);
});
test('the mark tells the truth for the thrown sword of the berserker and at speed ×2',()=>{
 for(const hero of ['berserker','ranger'] as const)for(const speed of [1,2] as const)for(let windup=.05;windup<1.6;windup+=.05){
  const b=duel(lair());useGame.setState({p:{...useGame.getState().p,heroClass:hero},speed});
  const u=b.units[0];u.hp=u.max=1e9;b.cooldowns=[0,0,0];b.projectiles=[];Object.assign(u,{ability:crush.ability,windup,castTotal:crush.windup,actionTime:0});
  const promised=b.swordAnswer(u);b.fx=[];b.skill(0);
  const word=()=>b.fx.map(f=>f.text).find(t=>t==='КОНТРУДАР!'||t==='СОРВАНО!');
  for(let i=0;i<120&&!word();i++)b.update(.01);
  const got=word()==='КОНТРУДАР!'?'precise':word()?'break':'none';
  const near=[-.03,.03].some(d=>answerAt({...u,ability:crush.ability,windup:windup+d,actionTime:0},crush,(b as unknown as {swordLead(x:typeof u):number}).swordLead(u),speed)!==promised);
  if(!near)assert.equal(got,promised,`${hero} ×${speed} at ${windup.toFixed(2)}`);
  close(b);
 }
 useGame.setState({speed:1});
});

test('one leap of the dog covers the whole series',()=>{
 const b=duel(lair()),u=b.units[0];Object.assign(u,{ability:flurry.ability,windup:0,actionTime:flurry.action});b.brain.armed=.9;
 const taken:number[]=[];b.takeDamage=((_:number,mult=1)=>{taken.push(mult)}) as typeof b.takeDamage;
 while(u.actionTime>0)b.update(.02);
 assert.ok(Math.abs(taken.reduce((a,n)=>a+n,0)-b.brain.guardCut)<1e-9,String(taken));close(b);
});

test('a fatal blow ends the series: a revived hero is not hit by its remainder',()=>{
 const b=lair(),u=b.units[0];seedRandom(3);b.brain.guard=1e6;b.brain.rescued=true;b.compCd=[1e6,1e6];b.autoCd=1e6;
 u.atk=1e9;Object.assign(u,{ability:flurry.ability,windup:0,actionTime:flurry.action});b.checkpoint();
 for(let i=0;i<60&&b.phase==='fight';i++)b.update(.02);
 assert.equal(b.phase,'defeat');assert.equal(u.actionTime,0);
 assert.ok(useGame.getState().p.lairAttempt,'the paid attempt is kept');
 u.actionTime=.5; // as restored from the checkpoint written by the fatal blow
 const gold=useGame.getState().p.gold;
 assert.equal(b.reviveLair(b.id,0),true);
 assert.equal(useGame.getState().p.gold,gold-lairReviveCost(b.stage));
 assert.equal(u.actionTime,0);assert.equal(b.phase,'fight');close(b);
});

test('scripts run in the Lair, the Dark Realm and the campaign, but not in the proof of the server',()=>{
 assert.deepEqual(Object.keys(bossPatterns).sort(),[...miniIds,...bossIds,'snow_troll'].sort(),'every boss has a script');
 for(const mode of ['arena','farm']){const b=lair();b.mode=mode;b.boss=true;assert.equal(b.scripted,false,mode);close(b)}
 for(const id of bossIds){const b=lord(id);assert.equal(b.units[0].id,id);assert.equal(b.scripted,true);close(b)}
});
/** The final room of the first floor whose lord is `id`, or of his named floor with ultimates. */
function lord(id:string,named=false){
 const floor=named?[5,10,15,20].find(f=>floorBoss(f)===id)!:bossIds.indexOf(id)+1,p=freshPlayer();p.level=12;p.darkFloor=floor;
 const run=newRealmRun(floor,'ward','test');run.r=6;run.stage='FINAL_BOSS';run.total=1;realmBox(p).run=run;
 useGame.setState({p,auto:false,panel:null,selected:null,recoveryRequired:false,speed:1,notice:()=>{}});
 const b=new Battle({getContext:()=>({})} as unknown as HTMLCanvasElement);b.mode='darkness';b.spawn();b.entryPaid=true;b.running=true;b.phase='fight';b.intro=0;return b;
}
test('the named blow of a realm lord is shown and can be answered, its rules stay',()=>{
 for(const id of bossIds){
  const b=duel(lord(id,true)),u=b.units[0];u.max=1e9;u.hp=.6e9;b.update(.01);
  assert.ok(b.ultimate(u),id);assert.equal(currentPattern(u),undefined,'not a script of its own');
  assert.ok(Math.abs(u.windup-2.1)<.02);assert.equal(b.swordAnswer(u),'none');
  while(b.swordAnswer(u)==='none')b.update(.02);assert.equal(b.swordAnswer(u),'break');
  const held=JSON.parse(JSON.stringify(b.snapshot()));assert.ok(validEncounter(held));
  while(b.swordAnswer(u)==='break')b.update(.02);assert.equal(b.swordAnswer(u),'precise');
  while(u.windup>0||u.actionTime>0)b.update(.02);assert.ok(b.hazard.remaining>2.5,'the field still follows');
  // Broken by hand it brings two marks and half of the sword's recharge; by auto-battle nothing.
  for(const automatic of [false,true]){
   Object.assign(u,{ability:held.units[0].ability,windup:.7,castTotal:2.1,actionTime:0});b.cooldowns=[0,0,0];b.projectiles=[];b.perk.stagger=0;b.stun=0;
   b.skill(0,automatic);for(let i=0;i<120&&u.windup>0;i++)b.stepProjectiles(.01);
   assert.equal(u.windup,0);assert.equal(b.perk.stagger,automatic?0:2);assert.equal(b.cooldowns[0],automatic?6:6-mastery.named);
  }
  close(b);
 }
});

test('new accents are bounded and short-lived; new words have English text',()=>{
 const v=new CombatVfx();for(let i=0;i<60;i++){v.phase(1,1,2);v.parry(1,1,true);v.evade(1,1)}
 assert.ok(v.list.length<=24);v.step(2);assert.equal(v.list.length,0);
 loadDictionary({...en,...polish} as Record<string,string>);
 for(const text of [...Object.values(bossPatterns).flat(2).map(p=>p.ability),'КОНТРУДАР!','СЕРИЯ СБИТА!','ОШЕЛОМЛЁН!','СЕРИЯ ×10'])assert.doesNotMatch(translate(text),/[А-Яа-я]/,text);
});

test('a key word shrinks instead of vanishing when the scene is crowded',()=>{
 const measure=(text:string,size:number)=>text.length*size*.7,label={key:'k',text:'ОШЕЛОМЛЁН!',x:600,y:700,size:28,color:'#fff',alpha:1,priority:2};
 // Only a 150×40 gap is free.
 const walls:[number,number,number,number][]=[[0,0,864,600],[0,650,864,940],[0,600,500,650],[670,600,864,650]];
 assert.equal(layoutLabels([label],walls,measure).length,0);
 const [placed]=layoutLabels([{...label,keep:true}],walls,measure);
 assert.ok(placed&&placed.size<28&&placed.size>=18);
 assert.equal(layoutLabels([{...label,keep:true}],[],measure)[0].size,28,'full size when there is room');
});

test('a boss far weaker than the hero still shows one attack of every phase when the player fights by hand',()=>{
 for(const id of miniIds){
  const b=duel(lair(id)),u=b.units[0],seen=new Set<number>();let dead=-1;
  for(let i=0;i<900&&b.phase==='fight';i++){
   if(u.hp>0)b.hit(u,1e9);
   if(u.windup>0)seen.add(u.bossPhase);
   b.update(1/30,1/30);if(u.hp<=0&&dead<0)dead=b.combatTime;
  }
  assert.deepEqual([...seen],[1,2,3],id);assert.ok(dead>4&&dead<14,`${id}: ${dead}`);close(b);
 }
});
test('auto-battle, dangerous bosses and a wounded hero are never held',()=>{
 const oneHit=(change:(b:Battle)=>void)=>{const b=duel(lair());change(b);const u=b.units[0];b.hit(u,1e9);const hp=u.hp;close(b);return hp};
 assert.ok(oneHit(()=>{})>0);
 assert.equal(oneHit(()=>useGame.setState({auto:true})),0);
 assert.equal(oneHit(b=>{b.units[0].atk=1e9}),0);
 assert.equal(oneHit(b=>{b.hp=b.maxHp*.4}),0);
 for(const mode of ['arena','farm'])assert.equal(oneHit(b=>{b.mode=mode}),0,mode);
 assert.equal(oneHit(b=>{b.plainBosses=true}),0,'the proof of the server');
 const saved=duel(lair()),u=saved.units[0];saved.hit(u,1e9);assert.ok(Math.abs(u.hp/u.max-pace.before[0])<1e-9);assert.ok(validEncounter(saved.snapshot()));close(saved);
});

test('campaign bosses use scripts; the first boss is only marked; the proof of the server stays plain',()=>{
 const fight=(stage:number,plain=false)=>{const b=duel(lair());b.plainBosses=plain;b.mode='campaign';useGame.getState().mutate(p=>{p.stage=stage;p.wave=5});b.spawn();b.running=true;b.phase='fight';b.intro=0;return b};
 for(let stage=2;stage<=60;stage++){
  const b=fight(stage),id=b.units[0].id;assert.equal(b.scripted,Object.hasOwn(bossPatterns,id),`${stage} ${id}`);close(b);
  const proof=fight(stage,true);assert.equal(proof.scripted,false);close(proof);
 }
 const first=fight(1);assert.equal(first.scripted,false);assert.ok(first.chapterBoss());close(first);
});
test('in the campaign only a precise answer earns a mark, three of them stagger',()=>{
 const b=duel(lair());b.mode='campaign';b.units[0].max=b.units[0].hp=1e9;assert.ok(b.scripted);
 assert.ok(!swing(b,.8).includes('КОНТРУДАР!'));assert.equal(b.perk.stagger??0,0,'an early answer only breaks the attack');assert.equal(b.cooldowns[0],6);
 for(const marks of [1,2]){assert.ok(swing(b,.2).includes('КОНТРУДАР!'));assert.equal(b.perk.stagger,marks);assert.equal(b.cooldowns[0],6,'the sword is not returned earlier')}
 assert.ok(swing(b,.2).includes('ОШЕЛОМЛЁН!'));assert.equal(b.perk.stagger,0);assert.equal(b.stun,mastery.stagger);close(b);
});
