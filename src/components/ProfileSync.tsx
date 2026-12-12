import React,{useEffect,useRef,useState} from 'react';
import {createRegistryClient,prepareDocumentWrite,RegistryClientFailure,type FinancialProfile,type PreparedDocumentWrite} from '../app/registryClient';
import {createRegistrySync} from '../app/registrySync';
import {paths} from '../app/paths';
import {useI18n} from '../i18n';
import {syncMessages} from '../i18n/syncMessages';
import {parseBackup,type Backup} from '../utils/backup';
import {SafeDialog} from './SafeDialog';
import {RefreshCw} from 'lucide-react';

export function ProfileSync({snapshot,onRestore,compact=false}:{snapshot:()=>Promise<string>;onRestore:(backup:Backup,label:string)=>void;compact?:boolean}){
 const {language,formatNumber}=useI18n(),m=syncMessages(language);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[notice,setNotice]=useState<number|null>(null);
 const [profiles,setProfiles]=useState<FinancialProfile[]>([]),[selected,setSelected]=useState(''),[revision,setRevision]=useState<number|null>(null);
 const selectedProfile=profiles.find(profile=>profile.id===selected);
 const readOnly=selectedProfile?.readOnly===true;
 const documentRevision=revision??(readOnly?selectedProfile.revision:null);
 const [prepared,setPrepared]=useState<PreparedDocumentWrite|null>(null),[pending,setPending]=useState(false);
 const lock=useRef(false),client=useRef(createRegistryClient(paths.home));
 const listing=useRef<AbortController|null>(null),launchProfiles=useRef<boolean|null>(null);
 const sync=()=>createRegistrySync(client.current,window.localStorage);
 function failure(e:unknown){
  setPrepared(null);
  const code=e instanceof RegistryClientFailure?e.code:null;
  if(code&&['SESSION_REQUIRED','UNPROVISIONED','RESOURCE_DENIED'].includes(code)){setProfiles([]);setSelected('');setRevision(null);setPending(false);}
  setNotice(code==='CONFLICT'?13:code==='UNKNOWN_OUTCOME'?12:code==='SESSION_REQUIRED'?20:code==='UNPROVISIONED'?21:code==='RESOURCE_DENIED'?22:code==='REQUEST_REJECTED'?24:15);
 }
 async function run(work:()=>Promise<void>){
  if(lock.current)return;lock.current=true;setBusy(true);setNotice(null);
  try{await work();try{setPending(Boolean(selected&&sync().pending(selected)));}catch{setPending(true);}}
  catch(e){failure(e);if(!(e instanceof RegistryClientFailure&&['SESSION_REQUIRED','UNPROVISIONED','RESOURCE_DENIED'].includes(e.code)))try{setPending(Boolean(selected&&sync().pending(selected)));}catch{setPending(true);}}
  finally{setBusy(false);lock.current=false;}
 }
 function choose(id:string){setSelected(id);setPrepared(null);setRevision(null);setNotice(null);try{setPending(Boolean(id&&sync().pending(id)));}catch{setPending(true);setNotice(15);}}
 function cancelListing(){listing.current?.abort();listing.current=null;setLoading(false);}
 async function loadProfiles(){
  if(lock.current)return;
  cancelListing();const controller=new AbortController();listing.current=controller;
  setProfiles([]);choose('');setLoading(true);
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{const list=await client.current.profiles(controller.signal);if(listing.current!==controller)return;setProfiles(list);if(!list.length)setNotice(21);}
  catch(e){if(listing.current===controller)failure(e);}
  finally{clearTimeout(timeout);if(listing.current===controller){listing.current=null;setLoading(false);}}
 }
 function openProfiles(){setOpen(true);void loadProfiles();}
 function closeProfiles(){if(lock.current)return;cancelListing();setOpen(false);setPrepared(null);}
 useEffect(()=>{const url=new URL(window.location.href);launchProfiles.current??=url.searchParams.get('profiles')==='1';if(launchProfiles.current){url.searchParams.delete('profiles');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);openProfiles();}return()=>{listing.current?.abort();listing.current=null;};},[]);
 return <div className={compact?'profile-sync-compact':'profile-sync-control'}>
  <button className={compact?'compact-icon':'button-secondary'} aria-label={m[0]} title={m[0]} onClick={openProfiles}>{compact?<RefreshCw size={17}/>:m[0]}</button>
  {open&&<SafeDialog title={m[0]} onCancel={closeProfiles}>
   {!profiles.some(profile=>profile.readOnly)&&<p>{m[8]}</p>}
   <button className="button-secondary" disabled={busy||loading} onClick={()=>void loadProfiles()}>{m[1]}</button>
   {profiles.length>0&&<label className="block">{m[2]}<select className="w-full" value={selected} disabled={busy} onChange={e=>choose(e.target.value)}><option value="">—</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}
   {documentRevision!==null&&<p>{m[18]} {formatNumber(documentRevision)}</p>}
   {selected&&<div className="flex flex-wrap gap-3">
    {!readOnly&&<button className="button-secondary" disabled={busy||pending} onClick={()=>void run(async()=>{const remote=await client.current.read(selected);setRevision(remote.revision);setPrepared(prepareDocumentWrite(parseBackup(await snapshot()),remote.revision));setNotice(10);})}>{m[3]}</button>}
    {!readOnly&&prepared&&<button className="button-primary" disabled={busy||pending} onClick={()=>void run(async()=>{if(!navigator.locks)throw Error('SYNC_LOCK_UNAVAILABLE');const result=await navigator.locks.request('finanzas-sync:'+selected,()=>sync().upload(selected,prepared));setRevision(result.revision);setPrepared(null);setNotice(11);})}>{m[4]}</button>}
    <button className="button-secondary" disabled={busy||(!readOnly&&pending)} onClick={()=>void run(async()=>{
     const remote=await client.current.read(selected);setRevision(remote.revision);setPrepared(null);
     if(!remote.document){setNotice(16);return;}
     onRestore(remote.document,m[17]+' · '+m[18]+' '+formatNumber(remote.revision));setOpen(false);
    })}>{m[5]}</button>
    {!readOnly&&pending&&<button className="button-primary" disabled={busy} onClick={()=>void run(async()=>{const receipt=await sync().reconcile(selected);setPrepared(null);if(receipt)setRevision(receipt.revision);setNotice(receipt?11:12);})}>{m[6]}</button>}
   </div>}
   <p role="status">{busy||loading?m[9]:notice===null?'':m[notice]}</p>
   {(notice===20||notice===21)&&<a className="button-primary" href={paths.home+'access'}>{m[23]}</a>}
   <button className="button-secondary" disabled={busy} onClick={closeProfiles}>{m[7]}</button>
  </SafeDialog>}
 </div>;
}
