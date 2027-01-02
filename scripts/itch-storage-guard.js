/* Classic script, first in <head> of the itch.io page only. A browser may forbid storage inside an embedded page.
 * Then this visit lives in memory and the player is told so; nothing is written and the start does not break. */
(function(){
 let blocked=false;
 for(const name of ['localStorage','sessionStorage']){
  try{window[name].getItem('vvr');continue}catch{/* forbidden by the browser */}
  const kept=new Map(),memory={getItem:k=>kept.get(String(k))??null,setItem:(k,v)=>void kept.set(String(k),String(v)),removeItem:k=>void kept.delete(String(k)),clear:()=>kept.clear(),key:n=>[...kept.keys()][n]??null,get length(){return kept.size}};
  Object.defineProperty(window,name,{configurable:true,value:memory});
  if(name==='localStorage')blocked=true;
 }
 window.__VVR_ITCH_STORAGE__={blocked,note(){
  if(!blocked||document.getElementById('vvr-portal-unsaved'))return;
  const ru=/^ru(?:[-_]|$)/i.test(navigator.language||''),note=document.createElement('div'),text=document.createElement('p');
  note.id='vvr-portal-unsaved';note.setAttribute('role','status');
  text.textContent=ru?'Браузер запретил сохранения: этот поход не сохранится. Прежний прогресс не тронут.':'Your browser blocks saving here: this visit will not be saved. Your earlier progress is untouched.';
  const add=(label,act)=>{const button=document.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',act);note.append(button)};
  note.append(text);add(ru?'Обновить':'Reload',()=>location.reload());add(ru?'Играть так':'Play anyway',()=>note.remove());
  document.body.append(note);
 }};
})();
