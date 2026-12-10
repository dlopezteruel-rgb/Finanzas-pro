import {readFile} from 'node:fs/promises';
import {sha256,requireStageBAuthorization} from '../neon/approval';
import {registryChecksum} from '../neon/plans';
import {financialChecksum} from './migration';
import {bindRegistrySql} from './libpq';
import {developmentIssuer,prepareProfileActivation} from './activation';
import {identityFingerprint,type WitnessSession} from '../identity/developmentWitness';

export type ActivationPlan=ReturnType<typeof prepareProfileActivation>&{identity:WitnessSession};
type Query=(sql:string)=>Promise<string>;
type Journal=(entry:Record<string,unknown>)=>Promise<void>;
export async function activationImplementationHash(){
 const files=['./activation.ts','./activationExecutor.ts','./libpq.ts','./migration.ts','../identity/developmentWitness.ts','../identity/router.ts','../neon/libpq.ts','../neon/metadata.ts','../neon/approval.ts','../neon/runtimeTarget.ts','../neon/privileges.ts','../neon/plans.ts','../../scripts/neon/Initialize-Secrets.ps1','../../scripts/registryActivation.operator.ts','../../server.ts','../../../neon-readonly-review/execute-profile-window.ps1'];
 const hashes:Record<string,string>={};for(const file of files)hashes[file]=sha256(await readFile(new URL(file,import.meta.url),'utf8'));
 return sha256(JSON.stringify(hashes));
}
export const activationSchemaObservation=`BEGIN READ ONLY;
SELECT json_build_object(
 'policies',(SELECT json_agg(x ORDER BY x.table_name,x.policy_name) FROM (SELECT c.relname AS table_name,p.polname AS policy_name,p.polcmd,p.polpermissive,ARRAY(SELECT CASE WHEN r=0 THEN 'PUBLIC' ELSE r::regrole::text END FROM unnest(p.polroles) r ORDER BY 1) AS roles,pg_get_expr(p.polqual,p.polrelid) AS qualifier,pg_get_expr(p.polwithcheck,p.polrelid) AS check_expression FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='finanzas') x),
 'triggers',(SELECT json_agg(x ORDER BY x.table_name,x.trigger_name) FROM (SELECT c.relname AS table_name,t.tgname AS trigger_name,t.tgenabled,pg_get_triggerdef(t.oid,true) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='finanzas' AND NOT t.tgisinternal) x),
 'functions',(SELECT json_agg(x ORDER BY x.name) FROM (SELECT p.proname AS name,p.proowner::regrole::text AS owner,pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='finanzas') x));
COMMIT;`;
export function schemaObservationHash(text:string){try{return sha256(JSON.stringify(JSON.parse(text.trim())));}catch{throw Error('SCHEMA_OBSERVATION_REFUSED');}}
export function assertGeneralGateClosed(){try{requireStageBAuthorization();}catch(e:any){if(e.code==='STAGE_B_NOT_AUTHORIZED')return;throw e;}throw Error('GENERAL_GATE_MUST_STAY_CLOSED');}
export function validateActivationPlan(plan:ActivationPlan){
 if(!plan||![plan.userId,plan.profileId,plan.operationId,plan.identity?.sessionReference].every(v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v))||plan.sha256!==sha256(plan.sql)||plan.recoverySha256!==sha256(plan.recovery)||plan.identity.issuer!==developmentIssuer||!plan.identity.emailVerified)throw Error('ACTIVATION_PLAN_REFUSED');
}
/** Read-only preflight: exact migration ledger, owners, forced RLS, trigger and
 * resolver definition must match the reviewed schema before any association. */
export async function activationPreflight(){
 const source=await readFile(new URL('../postgres/migrations/002_financial_document.sql',import.meta.url),'utf8');
 if(sha256(source)!==financialChecksum)throw Error('MIGRATION_SOURCE_DRIFT');
 return `BEGIN READ ONLY; SET LOCAL statement_timeout='10s';
DO $check$ BEGIN
 IF current_user<>'finanzas_migrator' OR session_user<>'finanzas_migrator' OR current_database()<>'neondb' OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999 THEN RAISE EXCEPTION 'ACTIVATION_CONTEXT_REFUSED';END IF;
 IF (SELECT nspowner<>'finanzas_migrator'::regrole FROM pg_namespace WHERE nspname='finanzas') OR (SELECT count(*) FROM finanzas.schema_migrations)<>2 OR NOT EXISTS(SELECT 1 FROM finanzas.schema_migrations WHERE version='001_registry.sql' AND sha256='${registryChecksum}') OR NOT EXISTS(SELECT 1 FROM finanzas.schema_migrations WHERE version='002_financial_document.sql' AND sha256='${financialChecksum}') THEN RAISE EXCEPTION 'ACTIVATION_SCHEMA_REFUSED';END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='finanzas' AND c.relkind='r' AND c.relname<>'schema_migrations')<>8 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='finanzas' AND c.relkind='r' AND (c.relowner<>'finanzas_migrator'::regrole OR (c.relname<>'schema_migrations' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)))) THEN RAISE EXCEPTION 'ACTIVATION_RLS_REFUSED';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='finanzas.resolve_identity(text,text)'::regprocedure AND proowner='finanzas_migrator'::regrole AND prosecdef AND proconfig=ARRAY['search_path=pg_catalog'] AND prosrc=$resolver$${source.split('$$')[1]}$resolver$) OR EXISTS(SELECT 1 FROM pg_proc p,LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='finanzas.resolve_identity(text,text)'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE') THEN RAISE EXCEPTION 'ACTIVATION_RESOLVER_REFUSED';END IF;
 IF (SELECT count(*) FROM pg_policy WHERE polrelid='finanzas.financial_document'::regclass)<>2 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='finanzas.financial_document'::regclass AND tgname='financial_document_revision' AND tgenabled='O' AND tgfoid='finanzas.check_profile_revision()'::regprocedure) THEN RAISE EXCEPTION 'ACTIVATION_GUARDS_REFUSED';END IF;
END $check$; COMMIT;`;
}
export function activationObservation(plan:ActivationPlan){
 validateActivationPlan(plan);
 return bindRegistrySql(`BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY; SET LOCAL statement_timeout='10s'; SET LOCAL lock_timeout='5s';
SELECT pg_advisory_xact_lock(78234199421);
SELECT json_build_object(
 'identities',(SELECT count(*) FROM finanzas.external_identity WHERE issuer=$1 AND subject=$2),
 'matchingIdentity',(SELECT count(*) FROM finanzas.external_identity WHERE issuer=$1 AND subject=$2 AND user_id=$3),
 'users',(SELECT count(*) FROM finanzas.app_user WHERE id=$3),
 'activeUsers',(SELECT count(*) FROM finanzas.app_user WHERE id=$3 AND status='active' AND authorization_epoch=0),
 'profiles',(SELECT count(*) FROM finanzas.profile WHERE id=$4),
 'activeProfiles',(SELECT count(*) FROM finanzas.profile WHERE id=$4 AND status='active'),
 'owners',(SELECT count(*) FROM finanzas.profile_owner WHERE profile_id=$4 AND user_id=$3),
 'userProfiles',(SELECT count(*) FROM finanzas.profile_owner WHERE user_id=$3),
 'userIdentities',(SELECT count(*) FROM finanzas.external_identity WHERE user_id=$3),
 'events',(SELECT count(*) FROM finanzas.authorization_event WHERE operation_id=$5),
 'matchingEvents',(SELECT count(*) FROM finanzas.authorization_event WHERE operation_id=$5 AND actor_id=$3 AND profile_id=$4 AND action='write' AND outcome='confirmed'),
 'documents',(SELECT count(*) FROM finanzas.financial_document WHERE profile_id=$4)); COMMIT;`,[plan.identity.issuer,plan.identity.subject,plan.userId,plan.profileId,plan.operationId]);
}
export function classifyActivation(text:string):'confirmed'|'absent'|'unresolved'{
 try{
  const rows=text.split(/\r?\n/).filter(s=>s.startsWith('{'));if(rows.length!==1)return 'unresolved';
  const r=JSON.parse(rows[0]);
  const keys=['identities','matchingIdentity','users','activeUsers','profiles','activeProfiles','owners','userProfiles','userIdentities','events','matchingEvents','documents'];
  if(Object.keys(r).sort().join()!==keys.sort().join()||keys.some(k=>!Number.isSafeInteger(r[k])||r[k]<0))return 'unresolved';
  if(keys.every(k=>r[k]===0))return 'absent';
  if(keys.filter(k=>k!=='documents').every(k=>r[k]===1))return 'confirmed';
  return 'unresolved';
 }catch{return 'unresolved';}
}
/** No retry, new identifiers, cleanup or implicit recovery on a lost response. */
export async function executeProfileActivation(plan:ActivationPlan,query:Query,liveIdentity:()=>Promise<WitnessSession>,journal:Journal,expectedSchemaHash:string){
 validateActivationPlan(plan);assertGeneralGateClosed();
 const fresh=async()=>{const s=await liveIdentity();if(identityFingerprint(s)!==identityFingerprint(plan.identity)||s.sessionReference!==plan.identity.sessionReference||s.expiresAtMs!==plan.identity.expiresAtMs||s.expiresAtMs<=Date.now()||!s.emailVerified)throw Error('LIVE_IDENTITY_CHANGED');};
 await fresh();await query(await activationPreflight());
 if(!/^[a-f0-9]{64}$/.test(expectedSchemaHash)||schemaObservationHash(await query(activationSchemaObservation))!==expectedSchemaHash)throw Error('ACTIVATION_SCHEMA_DRIFT');
 const observation=activationObservation(plan),before=classifyActivation(await query(observation));
 if(before!=='absent')throw Error('ACTIVATION_ALREADY_PRESENT_OR_CONFLICT');
 await journal({state:'prepared',operationId:plan.operationId,userId:plan.userId,profileId:plan.profileId,activationHash:plan.sha256,recoveryHash:plan.recoverySha256});
 await fresh();
 await journal({state:'submission-started'});
 let acknowledged=false;
 try{await query(plan.sql);acknowledged=true;}catch{/* Verify original identifiers, never retry. */}
 let state:'confirmed'|'absent'|'unresolved'='unresolved',documents:number|null=null;try{const result=await query(observation);state=classifyActivation(result);if(state==='confirmed')documents=JSON.parse(result.trim()).documents;}catch{}
 // An empty observation after an unacknowledged submission cannot prove that a
 // delayed original writer will never commit. Preserve uncertainty, never retry.
 if(!acknowledged&&state==='absent')state='unresolved';
 await journal({state,acknowledged,documents,emptyProfile:documents===0});
 if(state!=='confirmed')throw Error(state==='absent'?'ACTIVATION_NOT_COMMITTED':'ACTIVATION_RESULT_UNKNOWN');
 if(documents!==0)throw Error('ACTIVATION_CONFIRMED_PROFILE_NOT_EMPTY');
 return {confirmed:true,acknowledged,operationId:plan.operationId,userId:plan.userId,profileId:plan.profileId,documents};
}
