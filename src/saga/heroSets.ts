import type {HeroClass,Item,Player} from '../core/types';

// Vite development server, isolated local QA profile only. Never a release flag.
export const gearPreview=import.meta.env?.DEV===true
 ? typeof location!=='undefined' && ['localhost','127.0.0.1'].includes(location.hostname)
   && new URLSearchParams(location.search).get('testProfile')==='gear3'
   && !new URLSearchParams(location.search).has('hero')
 : !import.meta.env && typeof process!=='undefined' && !!process.env.NODE_TEST_CONTEXT;

export const heroSets={
 sun:{hero:'berserker',name:'Клятва Северного солнца',tag:'Берсерк',color:'#ffbd57',
  names:['Шаг рассвета','Шлем полудня','Кольчуга углей','Солнечный круг','Багряный стяг','Меч белой ночи'],
  bonuses:['+6% здоровья','Удар лечит 2% HP раз в 4 с','После поглощения щитом следующий удар +60% раз в 6 с']},
 crag:{hero:'ranger',name:'Гром Каменных гор',tag:'Следопыт',color:'#8cdcff',
  names:['Ступни великана','Венец утёса','Мех ледника','Базальтовый наруч','Снежный перевал','Молот лавины'],
  bonuses:['+4% шанса крита','Критический урон +20 п. п.','Каждое третье попадание +55% раз в 4 с']},
 jade:{hero:'runologist',name:'Зелёный огонь рун',tag:'Рунолог',color:'#72efac',
  names:['Лапы филина','Капюшон мудреца','Ряса тумана','Печать леса','Лисья мантия','Посох зелёной искры'],
  bonuses:['+8% урона навыков','Перезарядка навыков −10%','Каждое третье попадание навыком даёт щит 8% HP раз в 6 с']},
} as const;
export type HeroSet=keyof typeof heroSets;
export const heroIds=Object.keys(heroSets) as HeroSet[];
export const parts=['boots','helmet','armor','shield','cloak','weapon'] as const;
export const artKey=(id:HeroSet,index:number)=>id+'-'+parts[index];
export const specialty=(hero:HeroClass)=>heroIds.find(id=>heroSets[id].hero===hero)!;
export function heroSetOf(i?:Item){
 if(!gearPreview||!i?.set||!Object.hasOwn(heroSets,i.set))return;
 const id=i.set as HeroSet;
 if(parts.some(slot=>slot===i.slot)&&i.perk==='hero'&&i.id===id+'-'+i.slot)return id;
}
export function equippedParts(p:Player,id:HeroSet){
 return parts.filter(slot=>heroSetOf(p.equipment[slot])===id).length;
}

// Persist only finite counters in Battle.perk. Combat time freezes on pause.
// No secondary hit calls: bonuses modify one resolved contact.
export function heroContact(p:Player,perk:Record<string,number>,time:number,skill:boolean){
 const id=specialty(p.heroClass),n=equippedParts(p,id);
 if(n<4)return;
 if(id==='sun'){
  const heal=time>=(perk.sunHeal??0);
  if(heal)perk.sunHeal=time+4;
  const counter=n>=6&&perk.sunGuard===1&&time>=(perk.sunNext??0);
  if(counter){perk.sunNext=time+6;perk.sunGuard=0}
  if(heal||counter)return {heal:heal?.02:0,mult:counter?1.6:1,label:counter?'☀ +60%':'☀ +2% HP'};
 }else if(n>=6&&(id==='crag'||skill)){
  perk[id]=Math.min(3,(perk[id]??0)+1);
  if(perk[id]>=3&&time>=(perk[id+'Next']??0)){
   perk[id]=0;perk[id+'Next']=time+(id==='crag'?4:6);
   return id==='crag'?{mult:1.55,label:'⚒ +55%'}:{shield:.08,label:'ᚱ +8% HP'};
  }
 }
}
