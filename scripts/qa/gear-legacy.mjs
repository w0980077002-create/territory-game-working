// node --import tsx --test scripts/qa/gear-legacy.mjs with LEGACY_ROOT set
// to a disposable checkout of b4959fb0 with dependencies installed.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {installHeadless} from '../sim/bot.ts';
import {freshPlayer,grantMaterial,useGame,exportSave,parseSave} from '../../src/core/store.ts';
import {forgePart,selectSet} from '../../src/saga/hunt.ts';
import {heroIds} from '../../src/saga/heroSets.ts';
import {noteLairWin} from '../../src/saga/lair.ts';
import {miniIds} from '../../src/data/catalog.ts';

test('real legacy reader destroys upgrade on explicit salvage, protected off quarantines it',()=>{
 installHeadless();
 const p=freshPlayer();p.bosses=60;p.stage=61;p.level=30;p.gold=100000;
 grantMaterial(p,'ice',18);
 for(let i=0;i<12;i++)noteLairWin(p,miniIds[i%3]);
 useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
 const g=useGame.getState;
 for(const id of heroIds){
  assert.ok(selectSet(id));
  for(let i=0;i<6;i++)assert.ok(forgePart(id,i));
 }
 g().equip('sun-boots');g().upgrade('boots');g().unequip('boots');
 const raw=exportSave(),key='sun-boots';
 assert.equal(parseSave(raw,true).inventory.find(i=>i.id===key).upgrade,1);
 const env={...process.env};delete env.NODE_TEST_CONTEXT;
 const run=(cwd,input,code)=>execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',`
  import {installHeadless} from './scripts/sim/bot.ts';
  import {parseSave,exportSave,useGame} from './src/core/store.ts';
  import {readFileSync} from 'node:fs';
  import assert from 'node:assert/strict';
  installHeadless();
  const p=parseSave(readFileSync(0,'utf8'),true);
  const init=()=>useGame.setState({p,panel:null,recoveryRequired:false,storageError:false});
  ${code}`],{env,cwd,input,encoding:'utf8'});
 const legacy=process.env.LEGACY_ROOT;
 assert.ok(legacy);
 assert.equal(execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:legacy,encoding:'utf8'}).trim(),'f4ba2f4fe5a72665ebbf10b18a6c90ba08467b4b');
 const salvage=`init();useGame.getState().salvage('sun-boots',true);process.stdout.write(exportSave());`;
 const protectedOff=run('.',raw,salvage);
 assert.equal(JSON.parse(protectedOff).inventory.find(i=>i.id===key).upgrade,1);
 for(const source of [raw,protectedOff]){
  const broken=run(legacy,source,salvage);
  const b=JSON.parse(broken);
  assert.equal(b.saga.box.hunt.made.length,18);
  assert.ok(!b.inventory.some(i=>i.id===key));
  assert.equal(parseSave(broken,true),null);
  run('.',broken,'assert.equal(p,null)');
  assert.equal(g().importSave(b),false);
  assert.equal(exportSave(),raw);
 }
 const near=JSON.parse(raw);
 near.saga.box={hunt:near.saga.box.hunt,padding:Array(223).fill('x'.repeat(398)),extra:''};
 near.saga.box.extra='x'.repeat(90000-JSON.stringify(near.saga.box).length);
 run(legacy,JSON.stringify(near),'assert.equal(p.saga.box.hunt.made.length,18)');
 near.saga.box.extra+='x';
 run(legacy,JSON.stringify(near),'assert.equal(p.saga.box.hunt,undefined)');
 assert.equal(parseSave(JSON.stringify(near),true),null);
});
