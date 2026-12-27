import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer,type Server} from 'node:http';
import {randomUUID} from 'node:crypto';
import {createArenaServer} from '../server/arena/http';
import {createFighter} from '../server/arena/duel';
import {hero} from '../scripts/sim/arena';
import {heroIds,heroSets,parts,type HeroSet} from '../src/saga/heroSets';
import {boxOf} from '../src/saga/save';
import {arenaBuild,validArenaBuild} from '../src/arena/hero';
import {resolveHeroTurn} from '../src/arena/heroCombat';
import {localArena,startLocalArena,updateLocalArena} from '../src/arena/local';
import {replayProof} from '../src/arena/localProof';
import {applyLive} from '../src/arena/match';
import {parseSave} from '../src/core/store';
import {skillData} from '../src/data/catalog';

function profile(id:HeroSet,n=6){
 const p=hero(35,false);
 p.heroClass=heroSets[id].hero;
 const made=parts.slice(0,n).map(slot=>{
  const key=id+'-'+slot;
  Object.assign(p.equipment[slot]!,{id:key,perk:'hero',set:id});
  return key;
 });
 boxOf(p,'hunt',()=>({target:id,made}));
 return p;
}
function fighter(id:HeroSet,n=6){
 const build=arenaBuild(profile(id,n));
 assert.ok(validArenaBuild(build));
 const a=createFighter({id,name:id,level:35,hero:build.hero,controller:'tab',kit:'balanced',rating:1000,build},1000);
 a.maxHp=1e6;a.hp=500000;a.attack=100;a.defense=0;
 a.combat!.followerAt=[1e9,1e9];
 return a;
}
function hit(a:ReturnType<typeof fighter>,b:typeof a,now:number,skill:'strike'|'hammer'='strike'){
 const log:string[]=[];
 resolveHeroTurn(a,b,{attack:'chest',blocks:['head','legs'],skill},[],now,()=>.99,m=>log.push(m));
 return log;
}

test('sun healing, guard on real absorption and a single counter survive serialization',()=>{
 const a=fighter('sun'),b=fighter('jade');
 hit(a,b,1000);
 assert.equal(a.hp,535000);
 assert.equal(a.combat!.shield,50000);
 hit(b,a,1100);
 assert.equal(a.combat!.gearState!.sunGuard,1);
 assert.equal(b.combat!.gearState,undefined);
 const restored=JSON.parse(JSON.stringify(a));
 assert.ok(hit(restored,b,1200).includes('sun · ☀ +110%'));
 assert.equal(restored.combat.gearState.sunGuard,0);
 assert.ok(!hit(restored,b,1300).includes('sun · ☀ +110%'));
 const four=fighter('sun',4);
 hit(four,b,1000);
 assert.equal(four.hp,535000);
 assert.equal(four.combat!.shield,0);
});
for(const id of ['jade','crag'] as const)test(id+' hammer contacts, shield, internal cooldown and no secondary triggers',()=>{
 const a=fighter(id),b=fighter('sun',0);
 b.combat!.shield=50000;
 hit(a,b,1000,'hammer');
 assert.equal(a.combat!.gearState,undefined);
 b.combat!.shield=0;
 a.ready.hammer=0;
 const label=id==='jade'?'ᚱ':'⚒';
 const count=(log:string[])=>log.filter(l=>l.includes(label)).length;
 assert.equal(count(hit(a,b,1100,'hammer')),1);
 assert.equal(a.combat!.shield,id==='jade'?130000:0);
 const next=a.combat!.gearState![id+'Next'];
 assert.equal(next,id==='jade'?6.1:4.1);
 a.ready.hammer=0;
 assert.equal(count(hit(a,b,1200,'hammer')),0);
 assert.equal(a.combat!.gearState![id+'Next'],next);
 a.ready.hammer=0;
 assert.equal(count(hit(a,b,7200,'hammer')),1);
 const four=fighter(id,4);
 assert.equal(count(hit(four,b,1000,'hammer')),0);
 assert.equal(four.ready.hammer,1000+skillData[2].cd*1000*(id==='jade'?.8:1));
});

for(const id of heroIds)test(id+' local team proof, reload, duplicate action and legacy bot',()=>{
 const p=profile(id),build=arenaBuild(p);
 const proof={hero:build,startedAt:1000,stage:15,seed:183,potions:0};
 assert.ok(startLocalArena(p,'proof','team',1000,proof));
 const action={kind:'auto',enabled:true} as const;
 assert.ok(updateLocalArena(p,1000,action));
 const saved=localArena(p)!;
 assert.equal(saved.match.game.players[1].combat!.build.heroGear,undefined);
 const before=JSON.stringify(saved);
 assert.equal(applyLive(saved.match,'solo',action,0,1,1000),false);
 assert.equal(JSON.stringify(saved),before);
 const loaded=parseSave(JSON.stringify(p),true)!;
 assert.ok(updateLocalArena(loaded,3601000));
 const finished=localArena(loaded)!;
 assert.ok(finished.match.game.result);
 assert.deepEqual(replayProof('proof','team',proof,finished.proof!.moves,3601000),finished.match.game.result);
});

async function listen(server:Server){
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address();
 assert.ok(address&&typeof address==='object');
 return 'http://127.0.0.1:'+address.port;
}
test('HTTP v2 checks the authenticated backup before queueing, v1 can join the same duel',async()=>{
 const p=profile('sun'),build=arenaBuild(p);
 let reads=0;
 const publisher=createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  if(req.url==='/arena-gear'){
   assert.equal(JSON.parse(raw).telegram,'1001');
   reads++;
   res.end(JSON.stringify(p));
  }else res.end('{}');
 });
 const options={dbPath:':memory:',local:true,gearV2:false,botToken:'fixture',sessionKey:'test-key'.repeat(5),
  scorePublisher:{url:await listen(publisher)+'/arena-result',token:'fixture'}};
 const server=createArenaServer(options);
 try{
  const url=await listen(server)+'/arena-api/';
  async function login(user:string){
   const tab=randomUUID(),headers={'Content-Type':'application/json','X-Arena-Tab':tab};
   const auth=await (await fetch(url+'local?user='+user)).json();
   const {token}=await (await fetch(url+'auth',{method:'POST',headers,body:JSON.stringify(auth)})).json();
   return (gear=build)=>fetch(url+'live/join',{method:'POST',headers:{...headers,Authorization:'Bearer '+token},
    body:JSON.stringify({mode:'duel',build:gear})});
  }
  const a=await login('alice'),b=await login('boris');
  assert.equal((await a()).status,409);
  options.gearV2=true;
  assert.equal((await a({...build,stats:{...build.stats,hp:build.stats.hp+1}})).status,409);
  assert.equal((await a({...build,heroGear:{...build.heroGear!,slots:['boots','helmet']}})).status,409);
  assert.equal((await a()).status,200);
  const old=arenaBuild(p,false);
  assert.equal(Object.keys(old).length,13);
  const response=await b(old);
  assert.equal(response.status,200);
  assert.ok((await response.json()).battle);
  assert.equal(reads,3);
 }finally{server.close();publisher.close()}
});
