import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {community} from '../../community/client';
import './admin.css';

/** The owner's panel, modelled on the TERRITORY admin: sticky header, scrollable section tabs, panels,
 * one confirmation dialog for every significant action and a short result toast. Mobile first. */
export type Confirm=(question:string,action:()=>Promise<string>)=>void;
export type Tab='main'|'players'|'mail'|'events'|'stats'|'finance'|'log';
export const TABS:[Tab,string,string][]=[
 ['main','Главная','🏠'],['players','Игроки','👥'],['mail','Почта и подарки','✉️'],['events','События','⚔️'],
 ['stats','Аналитика','📊'],['finance','Финансы','💰'],['log','Журнал и доступ','📜'],
];

export function Panel({title,right,children}:{title:string;right?:ReactNode;children:ReactNode}){
 return <section className="adm-panel"><header><h2>{title}</h2>{right}</header>{children}</section>;
}
export function Switch({label,hint,on,disabled,onToggle}:{label:string;hint?:string;on:boolean;disabled?:boolean;onToggle:()=>void}){
 return <button type="button" className="adm-switch" disabled={disabled} aria-pressed={on} onClick={onToggle}>
  <span><b>{label}</b>{hint&&<small>{hint}</small>}</span><i data-on={on}/>
 </button>;
}
export const Empty=({text}:{text:string})=><p className="adm-empty">{text}</p>;
export const Stat=({label,value,hint}:{label:string;value:ReactNode;hint?:string})=><div className="adm-stat"><small>{label}</small><b>{value}</b>{hint&&<em>{hint}</em>}</div>;

export function AdminShell({role,children,onExit}:{role:string;onExit:()=>void;children:(tab:Tab,confirm:Confirm,go:(tab:Tab)=>void)=>ReactNode}){
 const [tab,setTab]=useState<Tab>('main');
 const [pending,setPending]=useState<{question:string;action:()=>Promise<string>}|null>(null);
 const [busy,setBusy]=useState(false);
 const [toast,setToast]=useState<{ok:boolean;text:string}|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>>(undefined);
 const confirm=useCallback<Confirm>((question,action)=>setPending({question,action}),[]);
 const show=(next:{ok:boolean;text:string})=>{setToast(next);clearTimeout(timer.current);timer.current=setTimeout(()=>setToast(null),3500)};
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 useEffect(()=>{const prev=document.body.style.overflow;document.body.style.overflow='hidden';return ()=>{document.body.style.overflow=prev}},[]);
 async function run(){
  if(!pending)return;setBusy(true);
  try{show({ok:true,text:await pending.action()})}catch(e){show({ok:false,text:e instanceof Error&&e.message?e.message:'Действие отклонено'})}
  finally{setBusy(false);setPending(null)}
 }
 const lock=()=>{void community('admin_lock').catch(()=>undefined);onExit()};
 return createPortal(<div className="adm" role="dialog" aria-label="Админ-панель">
  <header className="adm-head">
   <div className="adm-bar"><span className="adm-crown" aria-hidden="true">👑</span>
    <span className="adm-title"><b>Админ-панель</b><small>VIKING VS ROME · {roleName[role]??role}</small></span>
    <button type="button" onClick={onExit}>В игру</button>
    <button type="button" className="adm-danger" onClick={lock}>Выйти</button>
   </div>
   <nav className="adm-tabs" aria-label="Разделы">{TABS.map(([id,label,icon])=><button type="button" key={id} aria-pressed={tab===id}
    onClick={()=>setTab(id)}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav>
  </header>
  <main className="adm-main" key={tab}>{children(tab,confirm,setTab)}</main>
  {pending&&<div className="adm-shade" onClick={busy?undefined:()=>setPending(null)}>
   <div className="adm-confirm" role="alertdialog" aria-label="Подтверждение" onClick={e=>e.stopPropagation()}>
    <b>⚠️ Вы уверены?</b><p>{pending.question}</p>
    <div><button type="button" disabled={busy} onClick={()=>setPending(null)}>Отмена</button>
     <button type="button" className="adm-primary" disabled={busy} onClick={()=>void run()}>{busy?'Выполняется…':'Подтвердить'}</button></div>
   </div>
  </div>}
  {toast&&<div className={'adm-toast'+(toast.ok?'':' is-error')} role="status">{toast.ok?'✓ ':'✕ '}{toast.text}</div>}
 </div>,document.body);
}
const roleName:Record<string,string>={owner:'владелец',operator:'оператор',project_lead:'руководитель проекта'};
