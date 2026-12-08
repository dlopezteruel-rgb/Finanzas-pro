import React,{useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {MoreHorizontal,X} from 'lucide-react';
import {Overlay} from './Overlay';
import {useI18n} from '../i18n';
import {compactMessages} from '../i18n/compactMessages';

/** A small contextual action sheet remains reachable at narrow widths and 200% zoom. */
export function ActionMenu({label,children,disabled=false}:{label:string;children:React.ReactNode;disabled?:boolean}){
 const {language}=useI18n(),m=compactMessages(language),[open,setOpen]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null);
 const actions=React.Children.map(children,child=>{
  if(!React.isValidElement<React.ButtonHTMLAttributes<HTMLButtonElement>>(child)||child.type!=='button')return child;
  return React.cloneElement(child,{onClick:event=>{
   // Close the sheet before opening an editor so its stable trigger owns focus.
   flushSync(()=>setOpen(false));trigger.current?.focus({preventScroll:true});child.props.onClick?.(event);
  }});
 });
 return <><button ref={trigger} type="button" className="compact-icon" disabled={disabled} aria-label={`${m.actions}: ${label}`} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><MoreHorizontal size={17}/></button>
 {open&&<Overlay title={label} onClose={()=>setOpen(false)}><section className="context-actions" role="dialog" aria-modal="true" aria-label={label}>
 <div className="compact-heading"><h2>{label}</h2><button className="compact-icon" aria-label={m.close} onClick={()=>setOpen(false)}><X size={18}/></button></div>
 <div className="context-action-list">{actions}</div>
 </section></Overlay>}</>;
}
