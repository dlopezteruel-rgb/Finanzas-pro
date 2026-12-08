import React,{useRef,useState} from 'react';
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
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState<number|null>(null);
 const [profiles,setProfiles]=useState<FinancialProfile[]>([]),[selected,setSelected]=useState(''),[revision,setRevision]=useState<number|null>(null);
 const [prepared,setPrepared]=useState<PreparedDocumentWrite|null>(null),[pending,setPending]=useState(false);
 const lock=useRef(false),client=useRef(createRegistryClient(paths.home));
 const sync=()=>createRegistrySync(client.current,window.localStorage);
 async function run(work:()=>Promise<void>){
  if(lock.current)return;lock.current=true;setBusy(true);setNotice(null);
  try{await work();}catch(e){setPrepared(null);setNotice(e instanceof RegistryClientFailure?e.code==='CONFLICT'?13:e.code==='UNKNOWN_OUTCOME'?12:['SESSION_REQUIRED','UNPROVISIONED','RESOURCE_DENIED'].includes(e.code)?14:15:15);}
  finally{try{setPending(Boolean(selected&&sync().pending(selected)));}catch{setPending(true);}setBusy(false);lock.current=false;}
 }
 function choose(id:string){setSelected(id);setPrepared(null);setRevision(null);setNotice(null);try{setPending(Boolean(id&&sync().pending(id)));}catch{setPending(true);setNotice(15);}}
 return <div className={compact?'profile-sync-compact':'profile-sync-control'}>
  <button className={compact?'compact-icon':'button-secondary'} aria-label={m[0]} title={m[0]} onClick={()=>setOpen(true)}>{compact?<RefreshCw size={17}/>:m[0]}</button>
  {open&&<SafeDialog title={m[0]} onCancel={()=>{if(!lock.current){setOpen(false);setPrepared(null);}}}>
   <p>{m[8]}</p>
   <button className="button-secondary" disabled={busy} onClick={()=>void run(async()=>{const list=await client.current.profiles();setProfiles(list);choose('');if(!list.length)setNotice(14);})}>{m[1]}</button>
   {profiles.length>0&&<label className="block">{m[2]}<select className="w-full" value={selected} disabled={busy} onChange={e=>choose(e.target.value)}><option value="">—</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}
   {revision!==null&&<p>{m[18]}: {formatNumber(revision)}</p>}
   {selected&&<div className="flex flex-wrap gap-3">
    <button className="button-secondary" disabled={busy||pending} onClick={()=>void run(async()=>{const remote=await client.current.read(selected);setRevision(remote.revision);setPrepared(prepareDocumentWrite(parseBackup(await snapshot()),remote.revision));setNotice(10);})}>{m[3]}</button>
    {prepared&&<button className="button-primary" disabled={busy||pending} onClick={()=>void run(async()=>{if(!navigator.locks)throw Error('SYNC_LOCK_UNAVAILABLE');const result=await navigator.locks.request('finanzas-sync:'+selected,()=>sync().upload(selected,prepared));setRevision(result.revision);setPrepared(null);setNotice(11);})}>{m[4]}</button>}
    <button className="button-secondary" disabled={busy||pending} onClick={()=>void run(async()=>{const remote=await client.current.read(selected);setRevision(remote.revision);setPrepared(null);if(!remote.document){setNotice(16);return;}onRestore(remote.document,m[17]);setOpen(false);})}>{m[5]}</button>
    {pending&&<button className="button-primary" disabled={busy} onClick={()=>void run(async()=>{const receipt=await sync().reconcile(selected);setPrepared(null);if(receipt)setRevision(receipt.revision);setNotice(receipt?11:12);})}>{m[6]}</button>}
   </div>}
   <p role="status">{busy?m[9]:notice===null?'':m[notice]}</p>
   <button className="button-secondary" disabled={busy} onClick={()=>{setOpen(false);setPrepared(null);}}>{m[7]}</button>
  </SafeDialog>}
 </div>;
}
