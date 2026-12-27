import type {HeroClass,Item,Player} from '../core/types';

// Roll out only after the Arena reader. No URL override on release builds.
export const gearPreview=import.meta.env?.VITE_HERO_GEAR==='v2'||(import.meta.env?.DEV===true
 ? typeof location!=='undefined' && ['localhost','127.0.0.1'].includes(location.hostname)
   && new URLSearchParams(location.search).get('testProfile')==='gear3'
   && !new URLSearchParams(location.search).has('hero')
 : !import.meta.env && typeof process!=='undefined' && !!process.env.NODE_TEST_CONTEXT);

export const heroSets={
 sun:{hero:'berserker',name:'Клятва Северного солнца',tag:'Берсерк',color:'#ffbd57',
  names:['Шаг рассвета','Шлем полудня','Кольчуга углей','Солнечный круг','Багряный стяг','Меч белой ночи'],
  bonuses:['+12% здоровья','Удар лечит 3,5% HP раз в 4 с','Лечение набора даёт щит 5% HP. После поглощения удар +110% раз в 6 с']},
 crag:{hero:'ranger',name:'Гром Каменных гор',tag:'Следопыт',color:'#8cdcff',
  names:['Ступни великана','Венец утёса','Мех ледника','Базальтовый наруч','Снежный перевал','Молот лавины'],
  bonuses:['+9 п. п. к шансу крита','Критический урон +35 п. п., скорость атаки +12% (Арена +10%)','После 3 попаданий удар +95% раз в 4 с']},
 jade:{hero:'runologist',name:'Зелёный огонь рун',tag:'Рунолог',color:'#72efac',
  names:['Лапы филина','Капюшон мудреца','Ряса тумана','Печать леса','Лисья мантия','Посох зелёной искры'],
  bonuses:['+24% урона навыков','Перезарядка навыков −20%','За 3 попадания навыками удар +65% и щит 13% HP раз в 6 с']},
} as const;
export type HeroSet=keyof typeof heroSets;
export const heroIds=Object.keys(heroSets) as HeroSet[];
export const parts=['boots','helmet','armor','shield','cloak','weapon'] as const;
export const artKey=(id:HeroSet,index:number)=>id+'-'+parts[index];
export const specialty=(hero:HeroClass)=>heroIds.find(id=>heroSets[id].hero===hero)!;
export function heroSetOf(i?:Item){
 return gearPreview?issuedHeroSet(i):undefined;
}
// Issued items remain irreplaceable even while the hunt is disabled.
export function issuedHeroSet(i?:Item){
 if(!i?.set||!Object.hasOwn(heroSets,i.set))return;
 const id=i.set as HeroSet;
 if(parts.some(slot=>slot===i.slot)&&i.perk==='hero'&&i.id===id+'-'+i.slot)return id;
}
export function equippedParts(p:Player,id:HeroSet){
 return gearPreview?heroSlots(p,id).length:0;
}
export function heroSlots(p:Player,id:HeroSet){
 return parts.filter(slot=>p.equipment[slot]?.slot===slot&&issuedHeroSet(p.equipment[slot])===id);
}

// Persist only finite counters in Battle.perk. Combat time freezes on pause.
// No secondary hit calls: bonuses modify one resolved contact.
export function heroContact(p:Player,perk:Record<string,number>,time:number,skill:boolean){
 const id=specialty(p.heroClass);
 return setContact(id,equippedParts(p,id),perk,time,skill);
}
export function setContact(id:HeroSet,n:number,perk:Record<string,number>,time:number,skill:boolean){
 if(n<4)return;
 if(id==='sun'){
  const heal=time>=(perk.sunHeal??0);
  if(heal)perk.sunHeal=time+4;
  const counter=n>=6&&perk.sunGuard===1&&time>=(perk.sunNext??0);
  if(counter){perk.sunNext=time+6;perk.sunGuard=0}
  if(heal||counter)return {
   heal:heal?.035:0,shield:heal&&n>=6?.05:0,mult:counter?2.1:1,
   label:counter?'☀ +110%':'☀ +3.5% HP'
  };
 }else if(n>=6&&(id==='crag'||skill)){
  perk[id]=Math.min(3,(perk[id]??0)+1);
  if(perk[id]>=3&&time>=(perk[id+'Next']??0)){
   perk[id]=0;perk[id+'Next']=time+(id==='crag'?4:6);
   return id==='crag'?{mult:1.95,label:'⚒ +95%'}:{mult:1.65,shield:.13,label:'ᚱ +65% · 13% HP'};
  }
 }
}
