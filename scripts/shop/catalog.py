"""Shop 2.0 catalog (approved version 3, docs/economy/shop-2.0-proposal.md) -> SQL seed + client JSON.
Run: python3 scripts/shop/catalog.py  (writes src/data/shop-bundles.json and prints the SQL values)."""
import json,sys
DAILY={ # weekday 1=Mon..7=Sun : (small $1, medium $2, large $3)
 1:('Кузница',[dict(gems=60,mat=45,ess=20,gold=1000),dict(gems=120,mat=90,ess=40,chaosite=15,gold=3000),dict(gems=200,mat=150,ess=70,chaosite=30,gold=5000)]),
 2:('Спутники',[dict(gems=60,seal=5,soul=20,awakeShard=40),dict(gems=120,seal=10,soul=80,awakeShard=60),dict(gems=200,seal=18,soul=80,awakeShard=100,ess=30)]),
 3:('Реликвии',[dict(gems=60,shard=18,ess=16),dict(gems=120,shard=40,ess=30,chaosite=40),dict(gems=200,shard=70,ess=60,chaosite=30)]),
 4:('Походы',[dict(gems=60,horn=40,chaosite=60,ess=20),dict(gems=120,horn=50,chaosite=120,ess=40,awakeShard=50,gold=2500),dict(gems=200,horn=50,chaosite=250,ess=80,awakeShard=60,gold=2500)]),
 5:('Руны и крылья',[dict(gems=60,scroll=200,wing=50,awakeShard=20),dict(gems=120,scroll=400,wing=120,awakeShard=50,gold=2000),dict(gems=200,scroll=700,wing=220,awakeShard=100)]),
 6:('Тьма',[dict(gems=60,ess=60,chaosite=20),dict(gems=120,ess=140,chaosite=40,shard=4),dict(gems=200,ess=210,chaosite=80,shard=12)]),
 7:('Сборный',[dict(gems=120,seal=3,horn=20,ess=10),dict(gems=250,seal=6,shard=8,ess=40),dict(gems=400,seal=10,shard=15,ess=50,horn=30)]),
}
B=[]  # sku,title,stars,tab,cadence,weekday,conflicts,min_stage,max_stage,vip_days,cosmetics,fund,art,contents,sort
def add(sku,title,stars,tab,cadence,c,art,weekday=None,conflicts=(),min_stage=None,max_stage=None,vip_days=0,cosmetics=(),fund=None):
  B.append(dict(sku=sku,title=title,stars=stars,tab=tab,cadence=cadence,contents=c,art=art,weekday=weekday,conflicts=list(conflicts),
   min_stage=min_stage,max_stage=max_stage,vip_days=vip_days,cosmetics=list(cosmetics),fund=fund,sort=len(B)))
for d,(theme,ts) in DAILY.items():
  names=[('s','Утренний дар',50,'gift-s'),('m','Дар воителя',100,'gift-m'),('l','Дар ярла',150,'gift-l')]
  for (k,n,st,art),c in zip(names,ts):
    add(f'bundle-d{d}-{k}',f'{n} · {theme}',st,'special','day',c,art,weekday=d,conflicts=[f'bundle-d{d}-set'])
  total={}
  for c in ts:
    for k,v in c.items(): total[k]=total.get(k,0)+v
  total['gems']+=150
  add(f'bundle-d{d}-set',f'Комплект дня · {theme}',300,'special','day',total,'gift-set',weekday=d,conflicts=[f'bundle-d{d}-{k}' for k in 'sml'])
add('bundle-starter','Знамя новобранца',250,'special','account',dict(gems=1000,seal=10,shard=20,mat=100,gold=20000),'banner-recruit',max_stage=100)
add('bundle-fund-1','Фонд I «Путь дружинника»',500,'special','account',dict(gems=3500,seal=20,shard=30),'fund-1',max_stage=150,fund=1)
add('bundle-fund-2','Фонд II «Путь ярла»',500,'special','account',dict(gems=3600,seal=30,shard=50,ess=200),'fund-2',min_stage=100,fund=2)
add('bundle-fund-3','Фонд III «Путь конунга»',500,'special','account',dict(gems=3600,seal=30,shard=60,ess=300),'fund-3',min_stage=350,fund=3)
add('bundle-w-forge','Сундук кузнеца',250,'sets','week',dict(gems=250,mat=200,ess=100,chaosite=50,gold=10000),'chest-forge')
add('bundle-w-summon','Сундук призывателя',500,'sets','week',dict(gems=1000,seal=30,soul=350,awakeShard=150),'chest-summon')
add('bundle-w-relic','Сундук хранителя реликвий',500,'sets','week',dict(gems=1000,shard=120,ess=150,chaosite=100),'chest-relic')
add('bundle-w-treasury','Казна дружины',1000,'sets','week',dict(gems=3000,seal=25,shard=60,ess=200,awakeShard=300,horn=50),'chest-treasury')
add('bundle-m-jarl','Сокровищница ярла',2500,'sets','days30',dict(gems=7500,ess=500,mat=200,scroll=3000,wing=800,awakeShard=600,chaosite=600,gold=100000),'chest-jarl')
add('bundle-p-ladya','Ладья трофеев',1500,'premium','days14',dict(gems=3500,seal=15,soul=300,shard=60,ess=400,mat=200,scroll=2000,wing=600,awakeShard=300,chaosite=300,gold=50000,horn=50),'premium-ladya')
add('bundle-p-konung','Сокровища конунга',3000,'premium','days30',dict(gems=8000,seal=30,soul=600,shard=120,ess=800,mat=250,scroll=4000,wing=1200,awakeShard=400,awake=40,monopoly=60,fortune=60,chaosite=600,gold=120000,horn=50),'premium-konung',cosmetics=['edition-konung'])
add('bundle-p-odin','Наследие Одина',5000,'premium','days30',dict(gems=15000,seal=40,soul=1000,shard=180,ess=1200,mat=300,scroll=6000,wing=2000,awakeShard=600,awake=80,monopoly=120,fortune=120,jackpot=20,chaosite=1000,gold=200000,horn=50),'premium-odin',vip_days=30,cosmetics=['edition-odin','edition-north','edition-rome'])
add('bundle-c-cup','Карнавальный кубок',100,'carnival','carnival',dict(gems=300,seal=5,shard=10,ess=30,awakeShard=40),'carnival-1')
add('bundle-c-skald','Ларец скальда',250,'carnival','carnival',dict(gems=900,seal=10,shard=20,ess=60,awakeShard=80),'carnival-2')
add('bundle-c-feast','Сундук пира',600,'carnival','carnival',dict(gems=2400,seal=25,shard=45,ess=120,awakeShard=200,horn=50),'carnival-3')
add('bundle-c-treasury','Праздничная казна',750,'carnival','carnival',dict(gems=2600,seal=30,shard=60,ess=150,awakeShard=250,wing=300),'carnival-4')
add('bundle-c-valhalla','Сокровищница Вальхаллы',3000,'carnival','carnival',dict(gems=14000,seal=45,shard=150,ess=700,awakeShard=800,wing=1000,scroll=2000,awake=30,fortune=60),'carnival-5',cosmetics=['edition-carnival'])

SOLO=('soul','awake','awakeShard','scroll','wing','monopoly','fortune','jackpot')
def gift(c):
  g={}
  for k in ('gems','gold','horn','chaosite'):
    if c.get(k):g[k]=c[k]
  res={k2:c[k1] for k1,k2 in (('seal','seal'),('shard','shard'),('ess','ess')) if c.get(k1)}
  if res:g['res']=res
  solo={k:c[k] for k in SOLO if c.get(k)}
  if solo:g['solo']=solo
  if c.get('mat'):g['regionMats']=c['mat']
  return g
V=dict(gems=1,seal=20,shard=7.5,ess=2.5,mat=2.67,horn=1,gold=1/50,chaosite=1.4,scroll=0.45,awakeShard=1.2,wing=1.2,soul=2,awake=6,monopoly=2,fortune=2,jackpot=3)
for b in B:
  b['gift']={} if b['fund'] else gift(b['contents'])
  b['seals']=b['contents'].get('seal',0); b['shards']=b['contents'].get('shard',0)
  b['value']=round(sum(V[k]*q for k,q in b['contents'].items())+(2060 if b['sku']=='bundle-p-odin' else 0))
client=[{k:b[k] for k in ('sku','title','stars','tab','cadence','weekday','art','value','cosmetics','fund','vip_days','min_stage','max_stage')}|{'gift':gift(b['contents'])} for b in B]
json.dump(client,open('src/data/shop-bundles.json','w'),ensure_ascii=False,indent=0)
def q(s):return "'"+s.replace("'","''")+"'"
def arr(a):return 'array['+','.join(q(x) for x in a)+']::text[]' if a else "'{}'::text[]"
def n(x):return 'null' if x is None else str(x)
offers=',\n '.join(f"({q(b['sku'])},'gems',{q(b['title'])},{b['stars']},0,{100+b['sort']},false)" for b in B)
rows=',\n '.join(f"({q(b['sku'])},{q(b['tab'])},{q(b['cadence'])},{n(b['weekday'])},{arr(b['conflicts'])},{n(b['min_stage'])},{n(b['max_stage'])},{b['vip_days']},{arr(b['cosmetics'])},{n(b['fund'])},{b['seals']},{b['shards']},{q(json.dumps(b['gift'],ensure_ascii=False,separators=(',',':')))}::jsonb)" for b in B)
open(sys.argv[1] if len(sys.argv)>1 else '/dev/stdout','w').write(f"insert into vvr.stars_offers(sku,kind,title,stars,gems,sort,active) values\n {offers};\ninsert into vvr.shop_bundles(sku,tab,cadence,weekday,conflicts,min_stage,max_stage,vip_days,cosmetics,fund,seals,shards,gift) values\n {rows};\n")
print(len(B),'bundles',file=sys.stderr)
