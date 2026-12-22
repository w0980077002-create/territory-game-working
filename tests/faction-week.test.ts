import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFactionWeek} from '../src/community/factionWeekModel';
const valid={enabled:true,weekStart:'2026-12-21',weekEnd:'2026-12-28',faction:null,eligible:true,qualified:false,viking:0,rome:0,selection:'ok',last:null};
test('the result of last week is optional and checked',()=>{
 const {last:_last,...older}=valid;assert.deepEqual(parseFactionWeek(older),valid);
 assert.deepEqual(parseFactionWeek({...valid,last:{viking:5,rome:3}}),{...valid,last:{viking:5,rome:3}});
 for(const last of [{viking:5},{viking:-1,rome:2},'5:3'])assert.throws(()=>parseFactionWeek({...valid,last}));
});
test('disabled feature never becomes a fake scoreboard',()=>assert.deepEqual(parseFactionWeek({enabled:false}),{enabled:false}));
test('verified totals and immutable choice decode',()=>assert.deepEqual(parseFactionWeek({...valid,faction:'rome',qualified:true,rome:12,selection:'locked'}),{...valid,faction:'rome',qualified:true,rome:12,selection:'locked'}));
test('invalid server answers fail closed',()=>{
 for(const bad of [null,{}, {...valid,enabled:'true'},{...valid,viking:-1},{...valid,rome:1.5},{...valid,faction:'goose'},{...valid,weekStart:'now'},{...valid,eligible:0},{...valid,selection:'unknown'}])assert.throws(()=>parseFactionWeek(bad));
});
