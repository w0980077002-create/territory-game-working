import assert from 'node:assert/strict';
const {installHeadless}=await import(process.cwd()+'/scripts/sim/bot.ts');
const {freshPlayer,useGame,parseSave,SAVE_KEY}=await import(process.cwd()+'/src/core/store.ts');
const {sagaOf}=await import(process.cwd()+'/src/saga/save.ts');
installHeadless();
for(const n of [90000,90001,95000]){
 const p=freshPlayer(),box=sagaOf(p).box={};
 if(n===95000)box.long='x'.repeat(n);
 else {box.a=Array(224).fill('x'.repeat(398));box.b='';box.b='x'.repeat(n-JSON.stringify(box).length)}
 const parsed=parseSave(JSON.stringify(p),true);
 assert.ok(parsed);
 useGame.setState({p,storageError:false,recoveryRequired:false,panel:null});
 const gold=p.gold;
 const ok=useGame.getState().mutate(q=>{q.gold++});
 const saved=JSON.parse(localStorage.getItem(SAVE_KEY));
 console.log(n,JSON.stringify(parsed.saga.box).length,ok,saved.gold-gold,useGame.getState().storageError);
}
