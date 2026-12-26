/**
 * Public Playgama build only: the same interface as game/AudioDirector, recorded MP3 files only.
 * Nothing here is synthesized. A missing or broken file is silence, never a stopped game.
 * Files come from public/audio (CC0, Kenney) and assets/portal-audio (build-time list below).
 */
import type {AudioFrame,Mood,Sfx} from '../game/AudioDirector';
import {portalMuted} from './realPortalGate';

/** [file, gain, playback rate]. Used until assets/portal-audio holds a recording of its own, fx_<kind>.mp3. */
type Take=[string,number,number];
const shared:Partial<Record<Sfx,Take[]>>={
 hit:[['hit',.5,1]],critical:[['impact',.62,1],['kill',.45,1]],comic:[['kill',.7,1]],block:[['impact',.4,1.25]],
 forge:[['impact',.5,.85]],thunder:[['big_kill',.5,.8]],boss:[['big_kill',.55,.7]],death:[['kill',.5,.8]],
 coin:[['coin',.4,1]],loot:[['gem',.45,1]],rare:[['gem',.5,1.1]],feat:[['level_up',.45,1.1]],levelup:[['level_up',.5,1]],
 win:[['level_up',.4,.95]],victory:[['big_kill',.42,1]],defeat:[['downed',.55,1]],ui:[['ui',.22,1]],
 cry:[['revive',.5,1]],rune:[['revive',.35,1.15]],potion:[['revive',.35,1.3]],
};
const music:Record<Mood,string>={city:'music_city',tense:'music_tense',boss:'music_boss'};
const SUSPEND_AFTER_MS=250;

type Track={mood:Mood;gain?:GainNode;source?:AudioBufferSourceNode};
export class PortalAudio {
 ctx?:AudioContext;contexts=0;
 private master?:GainNode;private world?:GainNode;private fx?:GainNode;
 private wanted=false;private touched=false;private audible=false;private voices=0;private last=new Map<Sfx,number>();
 private files=new Map<string,Promise<AudioBuffer|undefined>>();private ready=new Map<string,AudioBuffer>();
 private track?:Track;private suspendTimer?:ReturnType<typeof setTimeout>;
 constructor(private own:readonly string[],private base:string){}
 /** Call from a user gesture. Safe to call repeatedly: there is only ever one context. */
 unlock(enabled:boolean){
  this.wanted=enabled&&!portalMuted();this.touched||=enabled;if(!this.wanted)return;
  this.open();
 }
 private open(){
  try{
   if(!this.ctx){
    const Ctor=globalThis.AudioContext;if(!Ctor)return;
    const c=this.ctx=new Ctor();this.contexts++;
    this.master=c.createGain();this.master.gain.value=0;this.master.connect(c.destination);
    this.world=c.createGain();this.world.gain.value=0;this.world.connect(this.master);
    this.fx=c.createGain();this.fx.connect(this.master);
    for(const name of new Set([...Object.values(shared).flat().map(take=>take[0]),...this.own.filter(name=>name.startsWith('fx_'))]))void this.load(name);
   }
   void this.ctx.resume();
  }catch{/* audio stays optional */}
 }
 private load(name:string){
  let file=this.files.get(name);
  if(!file)this.files.set(name,file=fetch(this.base+'audio/'+name+'.mp3').then(r=>r.ok?r.arrayBuffer():Promise.reject(Error(name)))
   .then(data=>this.ctx!.decodeAudioData(data)).then(buffer=>{this.ready.set(name,buffer);return buffer},()=>undefined));
  return file;
 }
 /** Once per animation frame, and once more on every pause, mute or hidden page. */
 frame(s:AudioFrame){
  this.wanted=s.enabled&&!portalMuted();
  // The first tap may fall on a muted platform. Its button is outside the game, so nobody taps here again after unmuting.
  if(!this.ctx&&this.touched&&this.wanted&&!s.hidden)this.open();
  const c=this.ctx;if(!c||!this.master||!this.world)return;
  const now=c.currentTime;this.audible=this.wanted&&!s.hidden;
  if(!this.audible){
   this.master.gain.setTargetAtTime(0,now,.05);
   if(c.state==='running'&&this.suspendTimer===undefined)this.suspendTimer=setTimeout(()=>{this.suspendTimer=undefined;if(!this.audible)void c.suspend()},SUSPEND_AFTER_MS);
   return;
  }
  clearTimeout(this.suspendTimer);this.suspendTimer=undefined;
  if(c.state==='suspended')void c.resume();if(c.state!=='running')return;
  this.master.gain.setTargetAtTime([0,.45,.75,1][Math.max(1,Math.min(3,s.volume))],now,.08);
  this.world.gain.setTargetAtTime(s.running?1:.35,now,.25);
  if(this.track?.mood!==s.mood)this.startMusic(s.mood);
 }
 private startMusic(mood:Mood){
  const old=this.track,c=this.ctx!;
  if(old?.source){const {source,gain}=old;gain!.gain.setTargetAtTime(0,c.currentTime,.5);source.stop(c.currentTime+3)}
  const next:Track=this.track={mood},name=music[mood];
  if(!this.own.includes(name))return;
  void this.load(name).then(buffer=>{
   if(!buffer||this.track!==next)return;
   const source=next.source=c.createBufferSource(),gain=next.gain=c.createGain();
   source.buffer=buffer;source.loop=true;gain.gain.value=0;gain.gain.setTargetAtTime(.5,c.currentTime,.6);
   source.connect(gain);gain.connect(this.world!);source.start();
  });
 }
 /** One-shot effects, rate-limited per kind and capped in polyphony. */
 play(kind:Sfx){
  const c=this.ctx;if(!c||!this.wanted||!this.audible||c.state!=='running')return;
  const now=c.currentTime,gap=kind==='hit'||kind==='ui'?.07:.12;if(now-(this.last.get(kind)??-1)<gap)return;this.last.set(kind,now);
  const own='fx_'+kind,takes:Take[]=this.own.includes(own)?[[own,.6,1]]:shared[kind]??[];
  for(const [name,volume,rate] of takes){
   const buffer=this.ready.get(name);if(!buffer||this.voices>=14)continue;
   const source=c.createBufferSource(),gain=c.createGain();source.buffer=buffer;source.playbackRate.value=rate*(.96+Math.random()*.08);gain.gain.value=volume;
   this.voices++;source.onended=()=>{this.voices--};source.connect(gain);gain.connect(this.fx!);source.start();
  }
 }
}
declare const __VVR_PORTAL_AUDIO__:readonly string[];
export const audio=new PortalAudio(typeof __VVR_PORTAL_AUDIO__==='undefined'?[]:__VVR_PORTAL_AUDIO__,import.meta.env?.BASE_URL??'./');
