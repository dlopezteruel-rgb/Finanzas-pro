import {createHash} from 'node:crypto';
import type {RegistryPool,RegistryConnection} from './transport';
import {assertRuntime} from '../postgres/privileges';
import {requireLocal,type DatabaseConfig} from '../postgres/config';
import {runtimePool} from '../postgres/database';
import {parseBackup,MAX_BACKUP_BYTES,type Backup} from '../../src/utils/backup';

export type RegistryCode='INVALID_REQUEST'|'SESSION_REQUIRED'|'UNPROVISIONED'|'RESOURCE_DENIED'|'CONFLICT'|'UNAVAILABLE';
export class RegistryFailure extends Error {constructor(readonly code:RegistryCode){super(code);}}
export interface ExternalIdentity {issuer:string;subject:string;expiresAtMs:number}
export interface RegistrySession extends ExternalIdentity {userId:string;authorizationEpoch:number}
export interface DocumentWrite {operationId:string;expectedRevision:number;document:unknown}
export interface RegistryBackend {
 sessionBinding(identity:ExternalIdentity):Promise<{userId:string;authorizationEpoch:number}|null>;
 profiles(session:RegistrySession):Promise<Array<{id:string;label:string;revision:number}>>;
 read(session:RegistrySession,profileId:string):Promise<{revision:number;document:Backup|null}>;
 receipt(session:RegistrySession,profileId:string,operationId:string):Promise<{revision:number}|null>;
 write(session:RegistrySession,profileId:string,input:DocumentWrite):Promise<{revision:number;replayed:boolean}>;
}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function identityValid(i:ExternalIdentity){
 if(!i||typeof i.issuer!=='string'||!/^https:\/\/[^\s]+\/$/.test(i.issuer)||typeof i.subject!=='string'||i.subject.length<1||i.subject.length>256||!Number.isFinite(i.expiresAtMs)||i.expiresAtMs<=Date.now())throw new RegistryFailure('SESSION_REQUIRED');
}
function idValid(id:string){if(typeof id!=='string'||!uuid.test(id))throw new RegistryFailure('INVALID_REQUEST');}
function canonical(value:any):string {if(value===null||typeof value!=='object')return JSON.stringify(value);if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';}
function safe(error:any){if(error instanceof RegistryFailure)return error;return new RegistryFailure(['40001','40P01','23505'].includes(error?.code)?'CONFLICT':'UNAVAILABLE');}

/** Local integration candidate only. No environment flag bypasses the remote transport gate. */
export function createLocalRegistry(config:DatabaseConfig):RegistryBackend&{close():Promise<void>}{
 requireLocal(config);const pool=runtimePool(config);return {...registryWithTransport(pool),close:()=>pool.end()};
}
export function registryWithTransport(pool:RegistryPool):RegistryBackend {
 return registryOperations(pool,false);
}

export type ReadOnlyRegistryBackend = Pick<RegistryBackend,'sessionBinding'|'profiles'|'read'>;

/** The deployed resolver locks the identity rows FOR SHARE. A SQL READ ONLY
 * transaction would reject its SELECT; expose only these fixed read operations. */
export function readOnlyRegistryWithTransport(pool:RegistryPool):ReadOnlyRegistryBackend {
 return registryOperations(pool,true);
}

async function assertReadRls(c:RegistryConnection):Promise<void>{
 const result=await c.query(`SELECT count(*)=5 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity
 AND pg_catalog.row_security_active(c.oid)) AS protected
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='finanzas' AND c.relname IN ('app_user','external_identity','profile_owner','profile','financial_document')`);
 if(result.rows[0]?.protected!==true)throw new RegistryFailure('UNAVAILABLE');
}

function registryOperations(pool:RegistryPool,readOnly:true):ReadOnlyRegistryBackend;
function registryOperations(pool:RegistryPool,readOnly:false):RegistryBackend;
function registryOperations(pool:RegistryPool,readOnly:boolean):ReadOnlyRegistryBackend | RegistryBackend {
 async function transaction<T>(identity:ExternalIdentity,session:RegistrySession|undefined,work:(c:RegistryConnection,binding:{userId:string;authorizationEpoch:number}|null)=>Promise<T>):Promise<T>{
  identityValid(identity);let c:RegistryConnection|undefined,broken=false;
  try{
   c=await pool.connect();await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');await assertRuntime(c);
   await c.query("SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='3s'");
   if(readOnly)await assertReadRls(c);
   const r=await c.query('SELECT * FROM finanzas.resolve_identity($1,$2)',[identity.issuer,identity.subject]);
   if((r.rowCount??0)>1)throw new RegistryFailure('UNAVAILABLE');
   const b=r.rowCount?{userId:r.rows[0].user_id,authorizationEpoch:Number(r.rows[0].authorization_epoch)}:null;
   if(b&&!Number.isSafeInteger(b.authorizationEpoch))throw new RegistryFailure('UNAVAILABLE');
   if(session){
    if(!b)throw new RegistryFailure('UNPROVISIONED');
    if(session.userId!==b.userId||session.authorizationEpoch!==b.authorizationEpoch)throw new RegistryFailure('SESSION_REQUIRED');
    await c.query("SELECT set_config('finanzas.actor_id',$1,true)",[b.userId]);
   }
   const value=await work(c,b);identityValid(identity);await c.query('COMMIT');return value;
  }catch(error){if(c)try{await c.query('ROLLBACK');}catch{broken=true;}throw safe(error);}
  finally{c?.release(broken);}
 }
 async function owner(c:RegistryConnection,id:string){idValid(id);const r=await c.query("SELECT id FROM finanzas.profile WHERE id=$1 AND status='active' FOR SHARE",[id]);if(r.rowCount!==1)throw new RegistryFailure('RESOURCE_DENIED');}
 // The pilot presents the version of the saved copy, which advances independently of profile metadata.
 const profileListing=readOnly
  ? `SELECT p.id,p.label,coalesce(d.revision,0) AS revision
     FROM finanzas.profile p LEFT JOIN finanzas.financial_document d ON d.profile_id=p.id
     WHERE p.status='active' ORDER BY p.id`
  : "SELECT id,label,revision FROM finanzas.profile WHERE status='active' ORDER BY id";
 const reads:ReadOnlyRegistryBackend={
  sessionBinding:i=>transaction(i,undefined,async(_c,b)=>b),
  profiles:s=>transaction(s,s,async c=>(await c.query(profileListing)).rows.map(r=>({...r,revision:Number(r.revision)}))),
  read:(s,id)=>transaction(s,s,async c=>{await owner(c,id);const r=await c.query('SELECT revision,document FROM finanzas.financial_document WHERE profile_id=$1',[id]);return r.rowCount?{revision:Number(r.rows[0].revision),document:parseBackup(JSON.stringify(r.rows[0].document))}:{revision:0,document:null};}),
 };
 if(readOnly)return Object.freeze(reads);
 return {
  ...reads,
  receipt:(s,id,operationId)=>transaction(s,s,async c=>{idValid(operationId);await owner(c,id);const r=await c.query("SELECT result_revision FROM finanzas.operation_receipt WHERE operation_id=$1 AND profile_id=$2 AND actor_id=$3 AND action='financial-operation'",[operationId,id,s.userId]);return r.rowCount?{revision:Number(r.rows[0].result_revision)}:null;}),
  write:async(s,id,input)=>{
   idValid(id);if(!input||Object.keys(input).sort().join()!=='document,expectedRevision,operationId')throw new RegistryFailure('INVALID_REQUEST');
   idValid(input.operationId);if(!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||input.expectedRevision>=Number.MAX_SAFE_INTEGER)throw new RegistryFailure('INVALID_REQUEST');
   let document:Backup;try{const text=JSON.stringify(input.document);if(Buffer.byteLength(text,'utf8')>MAX_BACKUP_BYTES)throw Error();document=parseBackup(text);}catch{throw new RegistryFailure('INVALID_REQUEST');}
   const fingerprint=createHash('sha256').update(canonical([s.userId,id.toLowerCase(),input.expectedRevision,document])).digest();
   return transaction(s,s,async c=>{
    await owner(c,id);
    const receipt=await c.query('SELECT actor_id,profile_id,action,fingerprint,result_revision FROM finanzas.operation_receipt WHERE operation_id=$1',[input.operationId]);
    if(receipt.rowCount){const r=receipt.rows[0];if(r.actor_id!==s.userId||r.profile_id!==id.toLowerCase()||r.action!=='financial-operation'||!r.fingerprint.equals(fingerprint))throw new RegistryFailure('CONFLICT');return {revision:Number(r.result_revision),replayed:true};}
    const next=input.expectedRevision+1;
    const result=input.expectedRevision===0
     ?await c.query('INSERT INTO finanzas.financial_document(profile_id,revision,document)VALUES($1,1,$2) ON CONFLICT DO NOTHING RETURNING revision',[id,document])
     :await c.query('UPDATE finanzas.financial_document SET document=$1,revision=revision+1,updated_at=now() WHERE profile_id=$2 AND revision=$3 RETURNING revision',[document,id,input.expectedRevision]);
    if(result.rowCount!==1)throw new RegistryFailure('CONFLICT');
    await c.query("INSERT INTO finanzas.operation_receipt(operation_id,actor_id,profile_id,action,fingerprint,result_revision)VALUES($1,$2,$3,'financial-operation',$4,$5)",[input.operationId,s.userId,id,fingerprint,next]);
    await c.query("INSERT INTO finanzas.authorization_event(operation_id,actor_id,profile_id,action,outcome)VALUES($1,$2,$3,'financial-operation','confirmed')",[input.operationId,s.userId,id]);
    return {revision:next,replayed:false};
   });
  }
 };
}
