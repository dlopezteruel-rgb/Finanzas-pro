import {parseBackup,MAX_BACKUP_BYTES,type Backup} from '../utils/backup';

export type RegistryClientCode='SESSION_REQUIRED'|'UNPROVISIONED'|'RESOURCE_DENIED'|'REQUEST_REJECTED'|'CONFLICT'|'UNAVAILABLE'|'INVALID_REQUEST'|'UNKNOWN_OUTCOME';
export class RegistryClientFailure extends Error {constructor(readonly code:RegistryClientCode){super(code);}}
export interface FinancialProfile {id:string;label:string;revision:number;readOnly?:true}
export interface PreparedDocumentWrite {operationId:string;expectedRevision:number;document:Backup}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function id(value:string){if(typeof value!=='string'||!uuid.test(value))throw new RegistryClientFailure('INVALID_REQUEST');return value;}
function revision(value:unknown):value is number{return Number.isSafeInteger(value)&&Number(value)>=0;}
/** Preparation is explicit and side-effect free: no local storage read, migration,
 * network call, or background sync. Keep this object to reconcile an ambiguous save. */
export function prepareDocumentWrite(document:unknown,expectedRevision:number,operationId:string=crypto.randomUUID()):PreparedDocumentWrite{
 if(!revision(expectedRevision)||expectedRevision>=Number.MAX_SAFE_INTEGER)throw new RegistryClientFailure('INVALID_REQUEST');
 try{
  const text=JSON.stringify(document);
  if(new TextEncoder().encode(text).length>MAX_BACKUP_BYTES)throw Error();
  return {operationId:id(operationId),expectedRevision,document:parseBackup(text)};
 }catch{throw new RegistryClientFailure('INVALID_REQUEST');}
}
/** Cookie-authenticated same-origin API. No bearer token, actor ID or provider
 * identity crosses this interface. Calls never retry writes automatically. */
export function createRegistryClient(home='/',request:typeof fetch=fetch){
 if(!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(home))throw new RegistryClientFailure('INVALID_REQUEST');
 const root=home+'api/identity/registry';
 async function call(path:string,options:RequestInit={},write=false){
  let response:Response;
  try{response=await request(root+path,{...options,credentials:'same-origin',cache:'no-store',redirect:'error'});}
  catch{throw new RegistryClientFailure(write?'UNKNOWN_OUTCOME':'UNAVAILABLE');}
  if(!response.ok){
   if(response.status===403){let value:unknown;try{value=await response.json();}catch{}throw new RegistryClientFailure((value as {error?:unknown})?.error==='UNPROVISIONED'?'UNPROVISIONED':'REQUEST_REJECTED');}
   const codes:Record<number,RegistryClientCode>={400:'INVALID_REQUEST',401:'SESSION_REQUIRED',404:'RESOURCE_DENIED',409:'CONFLICT'};
   throw new RegistryClientFailure(codes[response.status]??(write?'UNKNOWN_OUTCOME':'UNAVAILABLE'));
  }
  try{return {value:await response.json(),headers:response.headers};}catch{throw new RegistryClientFailure(write?'UNKNOWN_OUTCOME':'UNAVAILABLE');}
 }
 return {
  async receipt(profileId:string,operationId:string,signal?:AbortSignal):Promise<{revision:number}|null>{
   const {value}=await call('/profiles/'+id(profileId)+'/operations/'+id(operationId),{signal});
   if(value?.receipt===null)return null;
   if(!revision(value?.receipt?.revision)||value.receipt.revision<1)throw new RegistryClientFailure('UNAVAILABLE');
   return {revision:value.receipt.revision};
  },
  async profiles(signal?:AbortSignal):Promise<FinancialProfile[]>{
   const {value,headers}=await call('/profiles',{signal});
   const readOnly=headers.get('X-Finanzas-Registry-Mode')==='read-only';
   if(value?.financialAccess!==false||!Array.isArray(value.profiles)||value.profiles.length>1000)throw new RegistryClientFailure('UNAVAILABLE');
   const seen=new Set<string>();
   return value.profiles.map((p:any)=>{
    if(!p||typeof p.id!=='string'||!uuid.test(p.id)||seen.has(p.id.toLowerCase())||typeof p.label!=='string'||p.label.length<1||p.label.length>200||!revision(p.revision))throw new RegistryClientFailure('UNAVAILABLE');
    seen.add(p.id.toLowerCase());return {id:p.id,label:p.label,revision:p.revision,...(readOnly?{readOnly:true as const}:{})};
   });
  },
  async read(profileId:string,signal?:AbortSignal):Promise<{revision:number;document:Backup|null}>{
   const {value}=await call('/profiles/'+id(profileId)+'/document',{signal});
   try{
    if(!revision(value?.revision)||((value.document===null)!==(value.revision===0)))throw Error();
    return {revision:value.revision,document:value.document===null?null:parseBackup(JSON.stringify(value.document))};
   }catch{throw new RegistryClientFailure('UNAVAILABLE');}
  },
  async write(profileId:string,prepared:PreparedDocumentWrite,signal?:AbortSignal):Promise<{revision:number;replayed:boolean}>{
   const command=prepareDocumentWrite(prepared.document,prepared.expectedRevision,prepared.operationId);
   const {value}=await call('/profiles/'+id(profileId)+'/document',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal},true);
   if(!revision(value?.revision)||value.revision!==command.expectedRevision+1||typeof value.replayed!=='boolean')throw new RegistryClientFailure('UNKNOWN_OUTCOME');
   return {revision:value.revision,replayed:value.replayed};
  }
 };
}
