// cut.cjs <segment>: replays the same real fight up to `from`, then films `out` frames covering `from..to` source frames.
const {open,manual,step}=require('./lib.cjs'),fs=require('fs');const V=__dirname,name=process.argv[2];
const S={
 goose:{stage:45,wave:3,from:100,to:136,out:62},
 crowd:{stage:34,wave:2,from:8,to:60,out:62},
 loot:{stage:1,newcomer:true,loot:true,from:18,to:68,out:62},
 capy:{stage:20,wave:5,counter:true,from:40,to:100,out:77},
 dragon1:{stage:60,wave:5,until:.16,counter:true,from:14,to:62,out:62},
 dragon2:{stage:60,wave:5,until:.16,counter:true,from:78,to:132,out:92},
}[name];
(async()=>{
 const {b,p}=await open({...S,dsf:4});const O=V+'/cut/'+name;fs.rmSync(O,{recursive:true,force:true});fs.mkdirSync(O,{recursive:true});
 await manual(p);await p.evaluate(()=>{const b=window.__lootborn.battle;if(!b.running)b.toggle();if(!window.__q.length)window.__q.push(b.frame)});
 const st=()=>p.evaluate(()=>{const b=window.__lootborn.battle,u=b.units[0]??{};return {ph:b.phase,intro:b.intro,boss:b.boss,u:u.hp/u.max,w:u.windup>0?u.windup/u.castTotal:0,goose:b.brain.goose?.kind,gt:b.brain.goose?.t,cd:b.cooldowns[0],alive:b.units.filter(u=>u.hp>0).length,wear:document.querySelector('.wear-finds')?.innerText,vis:document.querySelector('button.power')?.innerText}});
 let s;for(let i=0;i<9000;i++){for(let k=0;k<(S.loot?6:1);k++)await step(p);s=await st();
  if(S.loot){await p.evaluate(()=>{const g=window.__lootborn.useGame.getState();if(g.p.rewardOffer&&!g.p.rewardOffer.resolved)g.mutate(p=>{p.rewardOffer.resolved=true})});if(s.wear&&Number(s.wear.replace(/\D/g,''))>=60)break;if(i>1500)throw Error('no loot');continue}
  if(s.ph==='fight'&&(S.until?s.u<S.until:!(s.intro>0)))break}
 const act=async()=>{s=await st();if(S.counter&&s.boss&&s.w>0&&s.w<.35&&s.cd<=0)await p.evaluate(()=>window.__lootborn.battle.skill(0))};
 for(let n=0;n<=S.from;n++){await step(p);await act()}
 const k=(S.to-S.from)/S.out;let tapped=false,ev=[],prev='';
 for(let n=0;n<S.out;n++){
  await step(p,1000/30*k);await act();
  if(S.loot&&!tapped&&n>=24){tapped=true;ev.push([n,'tap']);await p.locator('.wear-finds').dispatchEvent('click')}
  const key=[s.goose??'',s.alive,s.ph,s.vis].join('/');if(key!==prev){prev=key;ev.push([n,key])}
  await p.screenshot({path:O+'/'+String(n).padStart(4,'0')+'.jpg',type:'jpeg',quality:95,animations:'allow'});
 }
 console.log(name,JSON.stringify(ev));await b.close();
})().catch(e=>{console.error(name,e);process.exit(1)});
