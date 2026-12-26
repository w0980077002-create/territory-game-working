import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PortalAudio} from '../src/platform/portalAudio';
import {setPortalMute} from '../src/platform/realPortalGate';
import {sessionMemory} from '../src/platform/sessionMemory';

function setup(present:string[]){
 const started:string[]=[],param=()=>({value:0,setTargetAtTime(){}});
 const ctx={state:'suspended',currentTime:1,destination:{},
  createGain:()=>({gain:param(),connect(){}}),decodeAudioData:async(data:{name:string})=>data,
  createBufferSource:()=>{const s={buffer:undefined as unknown as {name:string},loop:false,playbackRate:param(),connect(){},stop(){},start(){started.push(s.buffer.name+(s.loop?':loop':''))}};return s},
  resume(){ctx.state='running';return Promise.resolve()},suspend(){ctx.state='suspended';return Promise.resolve()}};
 Object.defineProperty(globalThis,'AudioContext',{value:function(){return ctx},configurable:true});
 globalThis.fetch=(async(url:string)=>{const name=/audio\/(.+)\.mp3$/.exec(url)![1];return {ok:present.includes(name),arrayBuffer:async()=>({name})}}) as unknown as typeof fetch;
 return {ctx,started};
}
const frame={enabled:true,running:true,hidden:false,volume:2,mood:'city' as const,wind:0,walked:0,quality:1};
const settle=()=>new Promise(resolve=>setTimeout(resolve,5));

test('only files are played: own recording first, silence for a missing one, music loops and follows the mood',async()=>{
 const {started}=setup(['hit','fx_bark','music_city']);
 const audio=new PortalAudio(['fx_bark','fx_honk','music_city','music_boss'],'./');
 audio.unlock(true);audio.frame(frame);await settle();
 assert.deepEqual(started,['music_city:loop']);
 audio.play('hit');audio.play('bark');audio.play('honk');audio.play('coin');audio.play('growl');
 assert.deepEqual(started.slice(1),['hit','fx_bark'],'missing files are silent, nothing replaces them with a synth');
 audio.frame({...frame,mood:'boss'});await settle();audio.frame({...frame,mood:'boss'});
 assert.equal(started.length,3,'a missing track is silence, not an error');
});
test('a muted platform creates no sound at all until it allows it',async()=>{
 const {ctx,started}=setup(['hit']);const audio=new PortalAudio([],'./');
 setPortalMute(true);audio.unlock(true);assert.equal(audio.contexts,0);
 audio.frame(frame);assert.equal(audio.contexts,0);
 setPortalMute(false);audio.frame(frame);await settle();assert.equal(ctx.state,'running','unmuting outside the game needs no second tap');
 const untouched=new PortalAudio([],'./');untouched.frame(frame);assert.equal(untouched.contexts,0,'nothing before the first tap');
 setPortalMute(true);audio.frame(frame);audio.play('hit');assert.deepEqual(started,[]);
 await new Promise(resolve=>setTimeout(resolve,300));assert.equal(ctx.state,'suspended');setPortalMute(false);
});
test('notes of one visit behave like browser storage',()=>{
 assert.equal(sessionMemory.getItem('a'),null);sessionMemory.setItem('a','1');
 assert.equal(sessionMemory.key(0),'a');assert.equal(sessionMemory.length,1);sessionMemory.removeItem('a');assert.equal(sessionMemory.length,0);
});
