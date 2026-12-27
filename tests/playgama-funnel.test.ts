import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFunnel} from '../src/platform/playgamaFunnel';

const run=(start:{running:boolean;kills:number;stage:number},states:typeof start[])=>{
 const sent:unknown[][]=[],step=createFunnel(start,(name,data)=>{sent.push(data?[name,data]:[name])});
 for(const s of states)step(s);return sent;
};
test('a new guest: first battle, first enemy and each finished stage are told once',()=>{
 assert.deepEqual(run({running:false,kills:0,stage:1},[{running:false,kills:0,stage:1},{running:true,kills:0,stage:1},{running:false,kills:0,stage:1},
  {running:true,kills:1,stage:1},{running:true,kills:2,stage:1},{running:true,kills:9,stage:2},{running:true,kills:9,stage:2},{running:true,kills:9,stage:3}]),
  [['battle_started',{new_player:true}],['first_enemy_defeated'],['stage_completed',{stage:1}],['stage_completed',{stage:2}]]);
});
test('a returning player: the loaded progress is not reported as done now',()=>{
 assert.deepEqual(run({running:false,kills:500,stage:7},[{running:true,kills:500,stage:7},{running:true,kills:501,stage:7}]),[['battle_started',{new_player:false}]]);
});
test('a failing or refusing analytics module never reaches the game',async()=>{
 createFunnel({running:false,kills:0,stage:1},()=>{throw Error('no module')})({running:true,kills:1,stage:2});
 createFunnel({running:false,kills:0,stage:1},()=>Promise.reject(Error('offline')))({running:true,kills:1,stage:2});
 await new Promise(resolve=>setTimeout(resolve,0));
});
