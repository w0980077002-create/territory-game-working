import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hallOfFame} from '../src/saga/hallOfFame';
import {campaignPlan} from '../src/saga/regions';

const list=(stage:number)=>hallOfFame(stage).halls.flatMap(h=>h.bosses);
test('a new hero has beaten nobody and sees the first boss ahead',()=>{
 const h=hallOfFame(1);assert.deepEqual([h.victories,h.beaten,h.total],[0,0,60]);
 assert.equal(list(1).findIndex(b=>b.next),0);assert.ok(list(1).every(b=>b.wins===0));
});
test('every stage counts one more victory, and the boss ahead is the one the campaign really sends',()=>{
 for(let stage=1;stage<=200;stage++){
  const bosses=list(stage),next=bosses.filter(b=>b.next);
  assert.equal(bosses.reduce((n,b)=>n+b.wins,0),stage-1);assert.equal(next.length,1);
  if(stage>1)assert.deepEqual([next[0].id,next[0].title],[campaignPlan(stage,5).units[0].id,campaignPlan(stage,5).bossName]);
 }
});
test('a legend lap keeps every hall complete and a damaged stage shows an empty hall',()=>{
 const h=hallOfFame(3953);assert.equal(h.beaten,60);assert.ok(h.halls.every(l=>l.beaten===10));
 for(const bad of [NaN,0,-5,Infinity])assert.equal(hallOfFame(bad).victories,0);
});
