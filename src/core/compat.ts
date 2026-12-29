/**
 * Phones with an older browser (Android WebView before 98, iOS before 15.4) lack a few functions the game calls on every
 * action, so nothing could be pressed there. This file fills only what is missing and must be imported first.
 */
type Shim=(...args:never[])=>unknown;
function fill(owner:object|undefined,name:string,value:Shim){
 if(owner&&typeof (owner as Record<string,unknown>)[name]!=='function')Object.defineProperty(owner,name,{value,configurable:true,writable:true});
}
/** Saves and battle snapshots are plain data. Unlike JSON this keeps undefined, NaN, dates and shared references. */
export function cloneData<T>(source:T,seen=new Map<unknown,unknown>()):T{
 if(typeof source==='function'||typeof source==='symbol')throw new TypeError('Cannot clone '+typeof source);
 if(source===null||typeof source!=='object')return source;
 if(seen.has(source))return seen.get(source) as T;
 if(source instanceof Date)return new Date(source.getTime()) as T;
 if(source instanceof Map){const copy=new Map();seen.set(source,copy);source.forEach((v,k)=>copy.set(cloneData(k,seen),cloneData(v,seen)));return copy as T}
 if(source instanceof Set){const copy=new Set();seen.set(source,copy);source.forEach(v=>copy.add(cloneData(v,seen)));return copy as T}
 const copy=(Array.isArray(source)?new Array(source.length):{}) as Record<string,unknown>;seen.set(source,copy);
 for(const key of Object.keys(source))copy[key]=cloneData((source as Record<string,unknown>)[key],seen);
 return copy as T;
}
export function at(this:ArrayLike<unknown>|string,index:number){
 const i=Math.trunc(index)||0;return this[i<0?this.length+i:i];
}
export function uuid(){
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;
 const hex=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
export function abortAfter(ms:number){
 const stop=new AbortController();setTimeout(()=>stop.abort(),ms);return stop.signal;
}
export function roundedRect(this:Pick<CanvasRenderingContext2D,'moveTo'|'arcTo'|'closePath'>,x:number,y:number,w:number,h:number,radius:number|number[]=0){
 const r=Math.max(0,Math.min(Math.abs(w)/2,Math.abs(h)/2,Array.isArray(radius)?radius[0]??0:radius));
 this.moveTo(x+r,y);this.arcTo(x+w,y,x+w,y+h,r);this.arcTo(x+w,y+h,x,y+h,r);this.arcTo(x,y+h,x,y,r);this.arcTo(x,y,x+w,y,r);this.closePath();
}
export function installCompat(scope:typeof globalThis=globalThis){
 fill(scope,'structuredClone',((value:unknown)=>cloneData(value)) as Shim);
 fill(scope.Object,'hasOwn',((o:object,key:PropertyKey)=>Object.prototype.hasOwnProperty.call(o,key)) as Shim);
 for(const proto of [scope.Array.prototype,scope.String.prototype])fill(proto,'at',at as Shim);
 fill(scope.crypto,'randomUUID',uuid as Shim);
 fill(scope.AbortSignal,'timeout',abortAfter as Shim);
 fill(scope.CanvasRenderingContext2D?.prototype,'roundRect',roundedRect as Shim);
}
installCompat();
