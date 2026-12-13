import React,{useEffect,useLayoutEffect,useId,useRef,useState} from 'react';
import {CircleHelp,X} from 'lucide-react';
import {useI18n} from '../i18n';
import {compactMessages} from '../i18n/compactMessages';
import {budgetHelp} from '../i18n/budgetHelp';
import {Overlay} from './Overlay';
import type {NavTab} from './Navigation';

export function ContextHelp({screen,planning=false,open,setOpen,children,toolsTitle}:{
 screen:NavTab;planning?:boolean;open:boolean;setOpen:(open:boolean)=>void;children?:React.ReactNode;toolsTitle?:string;
}){
 const {language}=useI18n(),m=compactMessages(language);
 return <><button type="button" className="compact-icon" aria-label={m.help} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><CircleHelp size={18}/></button>
 {open&&<Overlay title={toolsTitle??m.help} onClose={()=>setOpen(false)}><section className="context-help" role="dialog" aria-modal="true" aria-label={toolsTitle??m.help}>
 <div className="compact-heading"><h2>{toolsTitle??m.help}</h2><button className="compact-icon" aria-label={m.close} onClick={()=>setOpen(false)}><X size={18}/></button></div>
 {!toolsTitle && <>
 <p>{screen==='budgets'&&planning?m.planHelp:m[screen]}</p>
 {(screen==='budgets'||screen==='transactions')&&<p>{budgetHelp[language].terms}</p>}
 {screen==='budgets'&&<p>{budgetHelp[language].badge}</p>}
 {screen==='transactions'&&<p>{budgetHelp[language].salary}</p>}
 {screen==='dashboard'&&<p>{m.period}</p>}
 </>}
 {children}
 </section></Overlay>}</>;
}

/** Supplementary hints work with a mouse, keyboard and touch, without hiding errors or decisions. */
export function Hint({children}:{children:React.ReactNode}){
 const {language}=useI18n(),m=compactMessages(language),id=useId(),[open,setOpen]=useState(false),timer=useRef<ReturnType<typeof setTimeout>|null>(null),root=useRef<HTMLSpanElement>(null);
 const stop=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;};
 const [position,setPosition]=useState<React.CSSProperties>({});
 useLayoutEffect(()=>{
  if(!open)return;
  const place=()=>{const anchor=root.current?.getBoundingClientRect(),tip=root.current?.querySelector('[role=tooltip]')?.getBoundingClientRect();if(!anchor||!tip)return;
   setPosition({position:'fixed',left:Math.max(12,Math.min(anchor.right-tip.width,window.innerWidth-tip.width-12)),right:'auto',top:anchor.bottom+tip.height+12<window.innerHeight?anchor.bottom+5:Math.max(12,anchor.top-tip.height-5)});};
  place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
 },[open]);
 useEffect(()=>()=>stop(),[]);
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
 return <span className="context-hint" ref={root} onMouseEnter={()=>{stop();timer.current=setTimeout(()=>setOpen(true),550);}} onMouseLeave={()=>{stop();setOpen(false);}} onKeyDown={e=>{if(e.key==='Escape'){stop();setOpen(false);e.stopPropagation();}}}>
 <button type="button" className="compact-icon" aria-label={m.hint} aria-expanded={open} aria-describedby={open?id:undefined} onFocus={()=>setOpen(true)} onBlur={()=>{stop();setOpen(false);}} onClick={()=>{stop();setOpen(true);}}><CircleHelp size={15}/></button>
 {open&&<span role="tooltip" id={id} style={position}>{children}</span>}</span>;
}
