import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import {createHmac} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {extname,join,relative,resolve} from 'node:path';
import {arenaElixirs,arenaHeroes,arenaKits,arenaSkills,zones,
 type ArenaCommand,type ArenaElixir,type ArenaKit,type ArenaSkill,type ArenaZone} from '../../src/arena/protocol';
import {issueSession,readSession,verifyTelegram} from './auth';
import {ArenaError,ArenaService} from './service';
import {readArenaLevels} from './roster';
import {LiveArena} from './live';
import {consumablePrice,healingPotion,type ConsumableId,type ConsumableStock} from '../../src/arena/potion';
import {isBeltItem,validBelt,validStock} from '../../src/arena/belt';
import {MAX_PROOF_MOVES,type ProofMove} from '../../src/arena/localProof';
import {isDeepStrictEqual} from 'node:util';
import {arenaBuild,validArenaBuild,gearCopyRequired,type ArenaBuild} from '../../src/arena/hero';
import {capacities,type ArenaMode,type LiveAction} from '../../src/arena/match';

type Options={dbPath:string;botToken:string;sessionKey:string;webRoot?:string;local?:boolean;gearV2?:boolean;clock?:()=>number;rng?:()=>number;
 allowedUsers?:ReadonlySet<string>;testLevels?:string;scorePublisher?:{url:string;token:string}};
const pagesOrigin='https://w0980077002-create.github.io';
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const localPeople={
 alice:{id:1001,first_name:'Алиса'},
 boris:{id:1002,first_name:'Борис'},
} as const;

function fixture(person:keyof typeof localPeople,key:string,now:number){
 const data=new URLSearchParams({auth_date:String(Math.floor(now/1000)),user:JSON.stringify(localPeople[person])});
 const text=[...data].map(([k,v])=>k+'='+v).join('\n');
 const secret=createHmac('sha256','WebAppData').update(key).digest();
 data.set('hash',createHmac('sha256',secret).update(text).digest('hex'));
 return data.toString();
}

function json(res:ServerResponse,status:number,value:unknown){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(value));
}

async function body(req:IncomingMessage,limit=9_000):Promise<Record<string,unknown>>{
 if(req.headers['content-type']?.split(';')[0]!=='application/json')
  throw new ArenaError(415,'Ожидается JSON');
 if(Number(req.headers['content-length'])>limit)throw new ArenaError(413,'Запрос слишком большой');
 const chunks:Buffer[]=[];
 let size=0;
 for await(const chunk of req){
  size+=chunk.length;
  if(size>limit)throw new ArenaError(413,'Запрос слишком большой');
  chunks.push(chunk);
 }
 try{
  const value:unknown=JSON.parse(Buffer.concat(chunks).toString());
  if(value&&typeof value==='object'&&!Array.isArray(value))return value as Record<string,unknown>;
 }catch{/* Malformed JSON. */}
 throw new ArenaError(400,'Некорректный запрос');
}

function exact(input:Record<string,unknown>,...fields:string[]){
 if(Object.keys(input).length!==fields.length||fields.some(key=>!Object.hasOwn(input,key)))
  throw new ArenaError(400,'Некорректные параметры');
}

function parseControl({target,revision}:Record<string,unknown>){
 if(typeof target!=='string'||!uuid.test(target)||typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<0)
  throw new ArenaError(400,'Укажите текущий бой или поиск');
 return {target,revision};
}

function object(value:unknown):value is Record<string,unknown>{
 return !!value&&typeof value==='object'&&!Array.isArray(value);
}
function hasKey<T extends object>(catalog:T,key:unknown):key is keyof T{
 return typeof key==='string'&&Object.hasOwn(catalog,key);
}
function parseCommand(value:unknown):ArenaCommand{
 if(object(value)){
  if(value.kind==='auto'){
   exact(value,'kind','enabled');
   if(typeof value.enabled==='boolean')return {kind:'auto',enabled:value.enabled};
  }else if(value.kind==='item'){
   exact(value,'kind','item');
   if(hasKey(arenaElixirs,value.item))return {kind:'item',item:value.item as ArenaElixir};
  }else if(value.kind==='move'&&object(value.move)){
   exact(value,'kind','move');
   exact(value.move,'attack','blocks','skill');
   const {attack,blocks,skill}=value.move;
   if(hasKey(zones,attack)&&Array.isArray(blocks)&&blocks.length===2&&
      hasKey(zones,blocks[0])&&hasKey(zones,blocks[1])&&blocks[0]!==blocks[1]&&
      (skill===null||arenaSkills.includes(skill as ArenaSkill)))
    return {kind:'move',move:{attack,blocks:blocks as [ArenaZone,ArenaZone],skill:skill as ArenaSkill|null}};
  }
 }
 throw new ArenaError(400,'Некорректное действие');
}

function parseLiveAction(value:unknown):LiveAction{
 if(object(value)){
  if(value.kind==='leave'){exact(value,'kind');return {kind:'leave'}}
  if(value.kind==='chat'){
   exact(value,'kind','text');
   if(typeof value.text==='string'&&value.text.length<=200)return {kind:'chat',text:value.text};
  }
  if(value.kind==='strike'){
   exact(value,'kind','target','attack','blocks');
   const {target,attack,blocks}=value;
   if(typeof target==='string'&&(/^[1-9]\d{0,15}$|^bot-\d{1,2}$/).test(target)&&hasKey(zones,attack)&&
    Array.isArray(blocks)&&blocks.length===2&&hasKey(zones,blocks[0])&&hasKey(zones,blocks[1])&&blocks[0]!==blocks[1])
    return {kind:'strike',target,attack,blocks:[blocks[0],blocks[1]]};
  }
 }
 return parseCommand(value);
}

function scopedLimit(max:number,interval:number){
 const clients=new Map<string,{count:number;until:number}>();
 return (id:string,now:number)=>{
  const entry=clients.get(id);
  if(entry&&entry.until>now){
   if(++entry.count>max)throw new ArenaError(429,'Слишком много запросов');
   return;
  }
  if(clients.size>=4096){
   for(const [key,limit] of clients)if(limit.until<=now)clients.delete(key);
   if(clients.size>=4096)throw new ArenaError(429,'Слишком много запросов');
  }
  clients.set(id,{count:1,until:now+interval});
 };
}

const media:Record<string,string>={
 '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2',
 '.mp3':'audio/mpeg','.ogg':'audio/ogg','.json':'application/json',
};

async function staticFile(req:IncomingMessage,res:ServerResponse,pathname:string,dir:string){
 if(req.method!=='GET'&&req.method!=='HEAD')throw new ArenaError(405,'Открывайте приложение через GET');
 let decoded:string;
 try{decoded=decodeURIComponent(pathname)}catch{throw new ArenaError(400,'Некорректный путь')}
 const root=resolve(dir),file=resolve(join(root,decoded==='/'?'index.html':decoded));
 const fromRoot=relative(root,file);
 if(!fromRoot||fromRoot.startsWith('..')||!Object.hasOwn(media,extname(file)))throw new ArenaError(404,'Страница не найдена');
 const info=await stat(file).catch(()=>null);
 if(!info?.isFile())throw new ArenaError(404,'Страница не найдена');
 res.writeHead(200,{
  'Content-Type':media[extname(file)],'Content-Length':info.size,'X-Content-Type-Options':'nosniff',
  'Cache-Control':decoded.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache',
 });
 if(req.method==='HEAD'){res.end();return}
 const stream=createReadStream(file);
 res.on('close',()=>stream.destroy());
 stream.on('error',()=>res.destroy());
 stream.pipe(res);
}

async function readW066Attack(publisher:Options['scorePublisher'],telegram:string,name:string){
 if(!publisher)return;
 try{
  const endpoint=new URL(publisher.url);
  if(!endpoint.pathname.endsWith('/arena-result'))return;
  endpoint.pathname=endpoint.pathname.replace(/arena-result$/,'arena-profile');
  const response=await fetch(endpoint,{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(1500),
   headers:{Authorization:'Bearer '+publisher.token,'Content-Type':'application/json'},
   body:JSON.stringify({telegram,name}),
  });
  if(!response.ok)return;
  const {attack}=await response.json();
  if(Number.isSafeInteger(attack)&&attack>=1&&attack<=1_000_041)return attack as number;
 }catch{/* W066 outages leave local duels available as training. */}
}

type Stock={status:'ok';gold:number;stage:number;issued:ConsumableStock;spent:ConsumableStock;attack:number};
const boundedInt=(value:unknown,min:number,max:number):value is number=>
 typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
const validLedger=(value:unknown):value is ConsumableStock=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
 Object.entries(value).every(([item,total])=>isBeltItem(item)&&boundedInt(total,0,Number.MAX_SAFE_INTEGER));

async function arenaPublisherRequest(publisher:Options['scorePublisher'],route:string,input:unknown,timeout=2500){
 if(!publisher)return;
 const endpoint=new URL(publisher.url);
 if(!endpoint.pathname.endsWith('/arena-result'))return;
 endpoint.pathname=endpoint.pathname.replace(/arena-result$/,route);
 return fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),
  headers:{Authorization:'Bearer '+publisher.token,'Content-Type':'application/json'},body:JSON.stringify(input)});
}

async function networkAllowed(options:Options,telegram:string,feature:string){
 if(options.local||!options.scorePublisher)return true;
 try{
  const response=await arenaPublisherRequest(options.scorePublisher,'arena-policy',{telegram,feature},1500);
  if(!response?.ok)return;
  const {allowed}=await response.json();
  if(typeof allowed==='boolean')return allowed;
 }catch{/* Unavailable W066 cannot authorize network chat or ranked matching. */}
}

async function stockFromW066(publisher:Options['scorePublisher'],input:{telegram:string;name:string;operation?:string;stage?:number;price?:number;item?:ConsumableId},legacy=false){
 try{
  const response=await arenaPublisherRequest(publisher,legacy?'arena-potions':'arena-consumables',input);
  if(response?.status===409)return {status:'conflict'} as const;
  if(!response?.ok)return;
  const data=await response.json();
  if(data.status==='price_changed'||data.status==='insufficient')return {status:data.status} as {status:'price_changed'|'insufficient'};
  if(legacy&&boundedInt(data.issued,0,Number.MAX_SAFE_INTEGER)){
   data.issued={potion:data.issued};data.spent={};
  }
  const issued:unknown=data.issued,spent:unknown=data.spent;
  if(data.status==='ok'&&boundedInt(data.stage,1,1_000_000)&&boundedInt(data.gold,0,Number.MAX_SAFE_INTEGER)&&
   boundedInt(data.attack,1,1_000_041)&&validLedger(issued)&&validLedger(spent)&&
   Object.entries(spent).every(([item,total])=>total<=(issued[item as ConsumableId]??0)))return data as Stock;
 }catch{/* An interrupted purchase can be retried with its operation ID. */}
}

// A network join cannot invent extra slots or stack a passive multiplier in stats.
// The local two-client fixture has no publisher and never publishes results.
async function verifyGear(options:Options,profile:{telegram:string;name:string},build:ArenaBuild,receipt?:string){
 if(!build.heroGear||options.local&&!options.scorePublisher)return;
 if(!options.gearV2)throw new ArenaError(409,'Обновление Арены ещё не включено');
 let confirmed=false;
 try{
  const response=await arenaPublisherRequest(options.scorePublisher,'arena-gear',receipt?{...profile,receipt}:profile);
  if(!response?.ok)throw Error();
  const p=await response.json();
  const made=p?.saga?.box?.hunt?.made;
  const {id,slots}=build.heroGear;
  confirmed=Array.isArray(made)&&slots.every(slot=>made.includes(id+'-'+slot))&&
   isDeepStrictEqual(JSON.parse(JSON.stringify(arenaBuild(p,true))),build);
 }catch{throw new ArenaError(503,'Не удалось проверить экипировку Арены')}
 if(!confirmed)throw new ArenaError(409,gearCopyRequired);
}

export function createArenaServer(options:Options){
 if(options.sessionKey.length<32||!options.botToken||options.botToken===options.sessionKey)
  throw new Error('Arena requires independent Telegram and session credentials');
 // Allowlist is optional: without it any verified Telegram account may join.
 if(options.allowedUsers&&[...options.allowedUsers].some(id=>!/^\d{1,16}$/.test(id)))
  throw new Error('ARENA_TEST_USERS must contain numeric Telegram IDs');

 const rosterIds=options.local?new Set(Object.values(localPeople).map(person=>String(person.id))):options.allowedUsers;
 const service=new ArenaService(options.dbPath,options.rng,readArenaLevels(options.testLevels,rosterIds));
 const live=new LiveArena(options.dbPath,options.rng);
 const clock=options.clock??Date.now;
 const authLimit=scopedLimit(30,60_000),requestLimit=scopedLimit(60,10_000);
 const server=createServer({requestTimeout:10_000,headersTimeout:8_000,maxHeaderSize:16_384},async(req,res)=>{
  try{
   const url=new URL(req.url??'/','http://arena.local');
   const now=clock();
   const {pathname}=url;
   if(pathname.startsWith('/arena-api/')){
    res.setHeader('Vary','Origin');
    if(req.headers.origin===pagesOrigin){
     res.setHeader('Access-Control-Allow-Origin',pagesOrigin);
     if(req.method==='OPTIONS'){
      res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
       'Access-Control-Allow-Headers':'authorization, content-type, x-arena-tab','Access-Control-Max-Age':'600'});
      res.end();return;
     }
    }
   }
   if((pathname==='/health'||pathname==='/arena-api/health')&&req.method==='GET'){json(res,200,{ok:true});return}
   if(pathname==='/arena-api/local'&&req.method==='GET'&&options.local&&req.socket.remoteAddress==='127.0.0.1'&&/^127\.0\.0\.1(?::\d+)?$/.test(req.headers.host??'')&&req.headers['sec-fetch-site']!=='cross-site'){
    const user=url.searchParams.get('user');
    if(user==='alice'||user==='boris'){json(res,200,{initData:fixture(user,options.botToken,now)});return}
    throw new ArenaError(400,'Выберите alice или boris');
   }
   if(!pathname.startsWith('/arena-api/')){
    if(!options.webRoot)throw new ArenaError(404,'Страница не найдена');
    await staticFile(req,res,pathname,options.webRoot);return;
   }
   if(pathname==='/arena-api/auth'&&req.method==='POST'){
    authLimit(req.socket.remoteAddress??'unknown',now);
    const input=await body(req);
    exact(input,'initData');
    const identity=typeof input.initData==='string'&&verifyTelegram(input.initData,options.botToken,now);
    if(!identity)throw new ArenaError(401,'Откройте Арену из Telegram');
    if(options.allowedUsers&&!options.allowedUsers.has(identity.id))throw new ArenaError(403,'Этот аккаунт не приглашён на Арену');
    service.authenticate(identity);
    json(res,200,{token:issueSession(identity.id,options.sessionKey,now)});return;
   }
   const bearer=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
   const session=bearer&&readSession(bearer,options.sessionKey,now);
   const tab=req.headers['x-arena-tab'];
   if(!session||typeof tab!=='string'||!uuid.test(tab))throw new ArenaError(401,'Войдите в Арену');
   if(options.allowedUsers&&!options.allowedUsers.has(session.id))throw new ArenaError(403,'Этот аккаунт не приглашён на Арену');
   requestLimit(session.id,now);
   const actor={id:session.id,controller:session.lease+':'+tab};
   if(req.method==='GET'&&(pathname==='/arena-api/live/potions'||pathname==='/arena-api/live/consumables')){
    const legacy=pathname.endsWith('/potions');
    const data=await stockFromW066(options.scorePublisher,{telegram:actor.id,name:service.playerName(actor.id)},legacy);
    if(data?.status!=='ok')throw new ArenaError(503,'Запас зелий временно недоступен');
    json(res,200,legacy?live.potionQuote(actor,data.issued.potion??0,data.stage,healingPotion.cost(data.stage),data.gold,clock()):
     live.consumablesQuote(actor,data.issued,data.spent,data.stage,data.gold,clock()));
    return;
   }
   if(req.method==='GET'&&pathname==='/arena-api/live/recent'){json(res,200,live.recent(actor,now));return}
   if(req.method==='GET'&&pathname==='/arena-api/live/room'){
    const id=url.searchParams.get('match');
    if(!id||!uuid.test(id))throw new ArenaError(400,'Неизвестный бой');
    const view=live.room(actor,id,now);
    if(!view.battle)throw new ArenaError(404,'Комната недоступна');
    json(res,200,view);return;
   }
   if(req.method==='GET'&&pathname==='/arena-api/live/state'){json(res,200,live.state(actor,now));return}
   if(req.method==='GET'&&pathname==='/arena-api/state'){json(res,200,service.read(actor,now));return}
   if(req.method==='GET'&&pathname==='/arena-api/room'){
    const id=url.searchParams.get('match');
    if(!id||!uuid.test(id))throw new ArenaError(400,'Неизвестный бой');
    json(res,200,service.room(actor,id,now));return;
   }
   if(req.method!=='POST')throw new ArenaError(404,'Действие не найдено');
   const input=await body(req,pathname==='/arena-api/live/proof'?262_144:9_000);
   const actionTime=clock();
   switch(pathname){
    case '/arena-api/live/join':{
     // `belt` is optional so a client that predates the 7-slot belt keeps today's behaviour (potion in slot 1).
     const keys=['mode','build',...(Object.hasOwn(input,'gearReceipt')?['gearReceipt']:[]),...(Object.hasOwn(input,'stage')?['stage','localPotions']:[]),...(Object.hasOwn(input,'belt')?['belt']:[]),...(Object.hasOwn(input,'stock')?['stock']:[])];
     exact(input,...keys);
     if(!hasKey(capacities,input.mode)||!validArenaBuild(input.build)||
      input.gearReceipt!==undefined&&(!input.build.heroGear||typeof input.gearReceipt!=='string'||!uuid.test(input.gearReceipt))||
      input.stage!==undefined&&!boundedInt(input.stage,1,1_000_000)||
      input.localPotions!==undefined&&!boundedInt(input.localPotions,0,Number.MAX_SAFE_INTEGER)||
      input.belt!==undefined&&!validBelt(input.belt)||input.stock!==undefined&&!validStock(input.stock)){
      console.warn(JSON.stringify({event:'arena_build_rejected',player:actor.id}));
      throw new ArenaError(400,'Проверьте характеристики героя и сохранение');
     }
     const name=service.playerName(actor.id);
     const profile={telegram:actor.id,name};
     await verifyGear(options,profile,input.build,input.gearReceipt as string|undefined);
     const allowed=await networkAllowed(options,actor.id,input.mode==='duel'?'arena_ranked':'arena_team');
     const stock=allowed?(await stockFromW066(options.scorePublisher,profile)??await stockFromW066(options.scorePublisher,profile,true)):undefined;
     json(res,200,live.join(actor,input.mode as ArenaMode,input.build,name,clock(),options.local===true||stock?.status==='ok',
      stock?.status==='ok'?stock.issued:0,input.stage as number|undefined,input.localPotions as number|undefined,input.belt,
      input.stock as ConsumableStock|undefined,stock?.status==='ok'?stock.spent:undefined,allowed===false));
     return;
    }
    case '/arena-api/live/potions':
    case '/arena-api/live/consumables':{
     const legacy=pathname.endsWith('/potions'),item=legacy?'potion':input.item;
     exact(input,'operation','stage','price',...(legacy?[]:['item']));
     if(!isBeltItem(item)||typeof input.operation!=='string'||!uuid.test(input.operation)||!boundedInt(input.stage,1,1_000_000)||
      input.price!==consumablePrice(item,input.stage))throw new ArenaError(400,'Проверьте цену расходника');
     const data=await stockFromW066(options.scorePublisher,{telegram:actor.id,name:service.playerName(actor.id),
      operation:input.operation,stage:input.stage,price:input.price as number,...(legacy?{}:{item})},legacy);
     if(data?.status==='conflict')throw new ArenaError(409,'Номер покупки уже использован');
     if(data?.status==='price_changed')throw new ArenaError(409,'Цена обновилась');
     if(data?.status==='insufficient')throw new ArenaError(422,'Недостаточно подтверждённого золота');
     if(data?.status!=='ok')throw new ArenaError(503,'Покупка временно недоступна');
     json(res,200,legacy?live.potionQuote(actor,data.issued.potion??0,data.stage,healingPotion.cost(data.stage),data.gold,clock()):
      live.consumablesQuote(actor,data.issued,data.spent,data.stage,data.gold,clock()));
     return;
    }
    case '/arena-api/live/local-potion':
    case '/arena-api/live/local-consumable':{
     const legacy=pathname.endsWith('/local-potion'),item=legacy?'potion':input.item;
     exact(input,'id','operation',...(legacy?[]:['item']));
     if(!isBeltItem(item)||typeof input.id!=='string'||!uuid.test(input.id)||typeof input.operation!=='string'||!uuid.test(input.operation))
      throw new ArenaError(400,'Некорректный расход');
     json(res,200,{accepted:live.useLocalConsumable(actor,input.id,input.operation,item,actionTime)});
     return;
    }
    case '/arena-api/live/local-finish':{
     exact(input,'id');
     if(typeof input.id!=='string'||!uuid.test(input.id))throw new ArenaError(400,'Некорректный бой');
     live.releaseLocalPotions(actor,input.id);
     json(res,200,{ok:true});
     return;
    }
    case '/arena-api/live/proof':{
     exact(input,'id','moves');
     if(typeof input.id!=='string'||!uuid.test(input.id)||!Array.isArray(input.moves)||input.moves.length>MAX_PROOF_MOVES)
      throw new ArenaError(400,'Некорректная запись боя');
     if(!await networkAllowed(options,actor.id,'brotherhood'))throw new ArenaError(403,'Клятва временно недоступна');
     const moves=input.moves.map((move):ProofMove=>{
      if(!Array.isArray(move)||move.length!==2||!boundedInt(move[0],0,actionTime))
       throw new ArenaError(400,'Некорректное время хода');
      const action=parseLiveAction(move[1]);
      if(action.kind==='chat'||action.kind==='leave'||action.kind==='move')
       throw new ArenaError(400,'Недопустимый ход');
      return [move[0],action];
     });
     json(res,200,live.prove(actor,input.id,service.playerName(actor.id),moves,actionTime));
     return;
    }
    case '/arena-api/live/cancel':
    case '/arena-api/live/resume':{
     exact(input,'target','revision');
     const {target,revision}=parseControl(input);
     json(res,200,pathname.endsWith('cancel')?live.cancel(actor,target,revision,actionTime):live.resume(actor,target,revision,actionTime));
     return;
    }
    case '/arena-api/live/act':{
     exact(input,'target','revision','action','round','sequence');
     const {target,revision}=parseControl(input);
     const {action,round,sequence}=input;
     if(typeof round!=='number'||!Number.isSafeInteger(round)||round<0||round>60||
      typeof sequence!=='number'||!Number.isSafeInteger(sequence)||sequence<=0)throw new ArenaError(400,'Некорректное действие');
     const move=parseLiveAction(action);
     if(move.kind==='chat'&&!await networkAllowed(options,actor.id,'arena_chat'))throw new ArenaError(403,'Чат недоступен');
     json(res,200,live.act(actor,target,revision,move,round,sequence,clock()));
     return;
    }
    case '/arena-api/join':{
     exact(input,'hero','kit');
     const hero=arenaHeroes.find(value=>value===input.hero);
     if(!hero||!hasKey(arenaKits,input.kit))throw new ArenaError(400,'Выберите класс героя и экипировку');
     const allowed=await networkAllowed(options,actor.id,'arena_ranked');
     const attack=allowed?await readW066Attack(options.scorePublisher,actor.id,service.playerName(actor.id)):undefined;
    json(res,200,service.join(actor,hero,input.kit as ArenaKit,clock(),attack,options.local===true||attack!==undefined));return;
    }
    case '/arena-api/resume':
     exact(input,'target','revision');
     json(res,200,service.takeover(actor,parseControl(input),actionTime));return;
    case '/arena-api/leave':
     exact(input,'target','revision');
     json(res,200,service.leave(actor,parseControl(input),actionTime));return;
    case '/arena-api/act':{
     exact(input,'target','revision','action','round','sequence');
     const control=parseControl(input);
     const {action,round,sequence}=input;
     if(typeof round!=='number'||!Number.isSafeInteger(round)||round<1||round>60||
       typeof sequence!=='number'||!Number.isSafeInteger(sequence)||sequence<=0)throw new ArenaError(400,'Некорректное действие');
     json(res,200,service.act(actor,control,parseCommand(action),round,sequence,actionTime));return;
    }
    case '/arena-api/chat':{
     exact(input,'match','text');
     const {match,text}=input;
     if(typeof match!=='string'||!uuid.test(match)||typeof text!=='string'||text.length>200)
      throw new ArenaError(400,'Допустимо до 200 символов');
     if(!await networkAllowed(options,actor.id,'arena_chat'))throw new ArenaError(403,'Чат недоступен');
     json(res,200,service.chat(actor,match,text,clock()));return;
    }
    default:throw new ArenaError(404,'Действие не найдено');
   }
  }catch(error){
   if(res.headersSent){res.destroy();return}
   if(error instanceof ArenaError){json(res,error.status,{error:error.message});return}
   console.error('Arena request could not be completed',error instanceof Error?error.name:'UnknownError');
   json(res,503,{error:'Арена временно недоступна'});
  }
 });
 const worker=setInterval(()=>{
  try{const now=clock();service.tick(now);live.tick(now)}catch{console.error('Arena clock could not update its database')}
 },500).unref();
 let publishing=false,closing=false,publishFailed=false,spendingFailed=false;
 const publisher=options.scorePublisher;
 const publication=publisher?setInterval(async()=>{
  if(publishing||closing)return;
  publishing=true;
  try{
   for(const score of [...service.pendingScores(),...live.pending()]){
    const response=await fetch(publisher.url,{
     method:'POST',headers:{Authorization:'Bearer '+publisher.token,'Content-Type':'application/json'},
     body:JSON.stringify(score),redirect:'error',signal:AbortSignal.timeout(4000),
    });
    if(!response.ok)throw new Error('Score delivery was rejected');
    if(closing)break;
    service.confirmScore(score.match);
    live.delivered(score.match);
   }
   const teamUrl=new URL(publisher.url);
   teamUrl.pathname=teamUrl.pathname.replace(/arena-result$/,'arena-team-result');
   if(teamUrl.href!==publisher.url)for(const team of live.pendingTeams()){
    const response=await fetch(teamUrl,{
     method:'POST',headers:{Authorization:'Bearer '+publisher.token,'Content-Type':'application/json'},
     body:team.json,redirect:'error',signal:AbortSignal.timeout(4000),
    });
    if(!response.ok)throw new Error('Team result delivery was rejected');
    if(closing)break;
    live.deliveredTeam(team.id);
   }
   publishFailed=false;
  }catch{
   if(!closing&&!publishFailed)console.error('W066 Arena score delivery will retry');
   publishFailed=true;
  }
  try{
   const entries=closing?[]:live.pendingSpending();
   if(entries.length){
    const response=await arenaPublisherRequest(publisher,'arena-consumable-spending',{entries},4000);
    if(!response?.ok||!(await response.json()).accepted)throw new Error('Spending delivery was rejected');
    if(!closing)live.confirmSpending(entries);
    spendingFailed=false;
   }
  }catch{
   if(!closing&&!spendingFailed)console.error('W066 Arena consumable spending delivery will retry');
   spendingFailed=true;
  }finally{publishing=false}
 },5000).unref():undefined;
 server.on('close',()=>{closing=true;clearInterval(worker);clearInterval(publication);service.close();live.close()});
 return server;
}
