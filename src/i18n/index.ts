/**
 * Russian / English. The game is authored in Russian; English is applied as a thin layer:
 * a RU→EN dictionary (exact strings and {0}-patterns) translates DOM text, accessible labels and the
 * battle canvas. Components stay untouched, so new Russian text simply shows until it is translated.
 * Default is Russian; English comes from the saved choice or the Telegram user's language.
 * The dictionary is loaded only for English players.
 */
export type Lang='ru'|'en';
const KEY='vvr-lang';
function telegramLanguage(){
 try{return (window as unknown as {Telegram?:{WebApp?:{initDataUnsafe?:{user?:{language_code?:string}}}}}).Telegram?.WebApp?.initDataUnsafe?.user?.language_code}catch{return undefined}
}
export function detectLang():Lang{
 if(typeof window==='undefined')return 'ru';
 try{const saved=localStorage.getItem(KEY);if(saved==='ru'||saved==='en')return saved}catch{/* storage blocked */}
 const tg=telegramLanguage();
 if(tg)return /^(ru|uk|be|kk|ky|uz|tg|hy|az|ka)/i.test(tg)?'ru':'en';
 return 'ru';
}
export const lang:Lang=detectLang();
export function setLang(next:Lang){
 try{localStorage.setItem(KEY,next)}catch{/* storage blocked */}
 location.reload();
}

type Pattern={re:RegExp;out:string;size:number};
let exact=new Map<string,string>(),patterns:Pattern[]=[];
const cache=new Map<string,string>();
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function loadDictionary(dict:Record<string,string>){
 exact=new Map();patterns=[];cache.clear();
 for(const [ru,en] of Object.entries(dict)){
  if(typeof en!=='string'||!en)continue;
  if(/\{\d+\}/.test(ru)){
   const parts=ru.split(/\{(\d+)\}/),order:number[]=[];let src='^';
   parts.forEach((part,i)=>{if(i%2){order.push(+part);src+='(.*?)'}else src+=escape(part)});
   const literal=parts.filter((_,i)=>i%2===0).join('').length;
   if(literal<2)continue; // a bare "{0}" would match everything
   patterns.push({re:new RegExp(src+'$'),out:en,size:literal});
   void order;
  }else exact.set(ru,en);
 }
 // Derived entries: UI code often splits «Огонь · ожог 4 сек» or trims «· не надето»; index those parts too.
 for(const [ru,en] of [...exact]){
  const r=ru.split(' · '),e=en.split(' · ');
  if(r.length>1&&r.length===e.length)r.forEach((part,i)=>{if(!exact.has(part))exact.set(part,e[i])});
  const rs=ru.replace(/^[\s·:,]+|[\s·:,]+$/g,''),es=en.replace(/^[\s·:,]+|[\s·:,]+$/g,'');
  if(rs&&rs!==ru&&!exact.has(rs))exact.set(rs,es);
 }
 patterns.sort((a,b)=>b.size-a.size);
}
const cyr=/[А-Яа-яЁё]/;
/** Translates one string; whitespace around it is preserved. Unknown text is returned unchanged. */
export const tr=(text:string)=>lang==='en'?translate(text):text;
/** Dictionary lookup regardless of the active language (used by tr and tests). */
export function translate(text:string):string{
 if(!text||!cyr.test(text))return text;
 const hit=cache.get(text);if(hit!==undefined)return hit;
 const lead=/^\s*/.exec(text)![0],tail=/\s*$/.exec(text)![0],core=text.trim().replace(/\s+/g,' ');
 let out=exact.get(core);
 if(out===undefined){
  for(const p of patterns){
   const m=p.re.exec(core);if(!m)continue;
   out=p.out.replace(/\{(\d+)\}/g,(_,n)=>{const v=m[+n+1]??'';return cyr.test(v)?translate(v):v});
   break;
  }
 }
 if(out===undefined)out=compose(core);
 const result=out===undefined?text:lead+out+tail;
 if(cache.size>4000)cache.clear();
 cache.set(text,result);
 return result;
}

const NUM=/^([+−-]?[\d\s\u00a0.,]+%?)\s*(\D.*)$/,TAIL=/^(.*\D)\s+(\(?[+−-]?[\d\s\u00a0.,/]+%?\)?)$/;
function piece(seg:string):string{
 if(!cyr.test(seg))return seg;
 const direct=exact.get(seg);if(direct!==undefined)return direct;
 if(seg.length>2&&seg===seg.toUpperCase()){const lower=seg[0]+seg.slice(1).toLowerCase(),hit=exact.get(lower);if(hit!==undefined)return hit.toUpperCase()}
 for(const p of patterns){const m=p.re.exec(seg);if(m)return p.out.replace(/\{(\d+)\}/g,(_,n)=>{const v=m[+n+1]??'';return cyr.test(v)?translate(v):v})}
 let m=NUM.exec(seg);if(m){const w=piece(m[2]);if(w!==m[2])return m[1].trimEnd()+' '+w}
 m=TAIL.exec(seg);if(m){const w=piece(m[1].trim());if(w!==m[1].trim())return w+' '+m[2]}
 return seg;
}
/** Composite UI strings («Золото × 250», «Огонь · ожог 4 сек · бесплатно») are translated part by part. */
function compose(text:string):string|undefined{
 const parts=text.split(/( · | × |, |: |\(|\))/);
 let changed=false;
 const out=parts.map((seg,i)=>{if(i%2)return seg;const core=seg.trim();if(!core)return seg;const t=piece(core);if(t!==core){changed=true;return seg.replace(core,t)}return seg});
 return changed?out.join(''):undefined;
}

const ATTRS=['aria-label','title','placeholder','alt'];
/** Player names (translate="no") stay as written: a nick like «Магазин» is not a word to translate. */
const kept=(el:Element|null)=>!!el?.closest('[translate="no"]');
function translateNode(node:Node){
 if(node.nodeType===Node.TEXT_NODE){
  const parent=node.parentElement;
  if(parent&&(parent.tagName==='SCRIPT'||parent.tagName==='STYLE'))return;
  if(kept(parent))return;
  const v=node.nodeValue??'',t=tr(v);if(t!==v)node.nodeValue=t;
  return;
 }
 if(node.nodeType!==Node.ELEMENT_NODE)return;
 const el=node as Element;
 if(kept(el))return;
 for(const a of ATTRS){const v=el.getAttribute(a);if(v){const t=tr(v);if(t!==v)el.setAttribute(a,t)}}
 const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,
  {acceptNode:n=>n.nodeType===Node.ELEMENT_NODE&&(n as Element).getAttribute('translate')==='no'?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
 for(let n=walker.nextNode();n;n=walker.nextNode()){
  if(n.nodeType===Node.TEXT_NODE){const v=n.nodeValue??'',t=tr(v);if(t!==v)n.nodeValue=t}
  else for(const a of ATTRS){const e=n as Element,v=e.getAttribute(a);if(v){const t=tr(v);if(t!==v)e.setAttribute(a,t)}}
 }
}
function patchCanvas(){
 const proto=CanvasRenderingContext2D.prototype;
 for(const name of ['fillText','strokeText','measureText'] as const){
  const original=proto[name] as (...args:unknown[])=>unknown;
  (proto as unknown as Record<string,unknown>)[name]=function(this:CanvasRenderingContext2D,text:unknown,...rest:unknown[]){
   return original.call(this,typeof text==='string'?tr(text):text,...rest);
  };
 }
}
/** The longest an English player looks at the loading screen before the game opens without its dictionary. */
export const DICTIONARY_WAIT_MS=5000;
const DICTIONARY_RETRY_MS=[500,1000,2000,4000,8000,8000,8000];
/**
 * Plain files, not modules: a browser may remember a failed module and never ask for it again, and the game then stayed
 * Russian until the next launch. Visual-polish strings live in their own file so parallel work on en.json never conflicts.
 */
export async function fetchDictionary(load:(url:string)=>Promise<Response>=url=>fetch(url),
 pause=(ms:number)=>new Promise<void>(done=>setTimeout(done,ms))):Promise<Record<string,string>>{
 const read=async(url:string)=>{const r=await load(url);if(!r.ok)throw new Error('dictionary '+r.status);return await r.json() as Record<string,string>};
 for(let attempt=0;;attempt++){
  try{
   const [dict,polish]=await Promise.all([read(new URL('./en.json',import.meta.url).href),read(new URL('./en.polish.json',import.meta.url).href)]);
   return {...dict,...polish};
  }catch(error){
   if(attempt>=DICTIONARY_RETRY_MS.length)throw error;
   await pause(DICTIONARY_RETRY_MS[attempt]);
  }
 }
}
/** Starts English translation of the whole page. No effect for Russian. */
export async function startTranslation(){
 if(lang!=='en'||typeof document==='undefined')return;
 document.documentElement.lang='en';
 loadDictionary(await fetchDictionary());
 patchCanvas();
 translateNode(document.body);
 document.title=tr(document.title);
 new MutationObserver(records=>{
  for(const r of records){
   if(r.type==='characterData')translateNode(r.target);
   else if(r.type==='attributes'&&r.attributeName&&!kept(r.target as Element)){const e=r.target as Element,v=e.getAttribute(r.attributeName);if(v){const t=tr(v);if(t!==v)e.setAttribute(r.attributeName,t)}}
   else r.addedNodes.forEach(translateNode);
  }
 }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});
}
