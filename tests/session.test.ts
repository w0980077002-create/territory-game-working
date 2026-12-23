import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {dropSession,keepSession,savedSession,SESSION_KEY} from '../src/community/session';
const store=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v)},removeItem:(k:string)=>{store.delete(k)}}});
beforeEach(()=>store.clear());
const launch=(hash:string,id=1)=>new URLSearchParams({user:JSON.stringify({id}),auth_date:'1',hash}).toString();
const token=(expires:number)=>Buffer.from(JSON.stringify({version:1,player:'p',expires})).toString('base64url')+'.sig';
const now=1_800_000_000_000,hour=3_600_000;

test('a reloaded launch gets its own unexpired session back',()=>{
 const t=token(now+12*hour);keepSession(launch('aa'),t);assert.equal(savedSession(launch('aa'),now),t);
});
test('another launch or another account never reads the session',()=>{
 keepSession(launch('aa',1),token(now+hour));
 assert.equal(savedSession(launch('bb',2),now),undefined);assert.equal(savedSession(launch('bb',1),now),undefined);assert.equal(savedSession('',now),undefined);
});
test('an expired, broken or refused session is not used',()=>{
 keepSession(launch('aa'),token(now+30_000));assert.equal(savedSession(launch('aa'),now),undefined);
 keepSession(launch('aa'),'nonsense');assert.equal(savedSession(launch('aa'),now),undefined);
 store.set(SESSION_KEY,'{');assert.equal(savedSession(launch('aa'),now),undefined);assert.doesNotThrow(()=>dropSession());
 const t=token(now+hour);keepSession(launch('aa'),t);dropSession('other');assert.equal(savedSession(launch('aa'),now),t);dropSession(t);assert.equal(savedSession(launch('aa'),now),undefined);
});
test('without a signature nothing is written',()=>{keepSession('',token(now+hour));keepSession('user=1',token(now+hour));assert.equal(store.size,0)});
