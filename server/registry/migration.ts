import {readFile} from 'node:fs/promises';
import {sha256} from '../neon/approval';
import {registryChecksum} from '../neon/plans';
import {verifyPrivileges,type BackendTlsPolicy} from '../neon/privileges';

export const financialChecksum='3164873abf881da121f3c334e66a5caf79e9fcc04b4a77d668d4f83f14346ad0';
/** Reviewable local plan only; not added to the remote executor's allowlist. */
export async function financialMigrationPlan(){
 const source=await readFile(new URL('../postgres/migrations/002_financial_document.sql',import.meta.url),'utf8');
 if(sha256(source)!==financialChecksum||source.includes('$financial_source$'))throw Error('MIGRATION_SOURCE_DRIFT');
 return `BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='15s';
SELECT pg_advisory_xact_lock(78234199421);
DO $context$ BEGIN
 IF current_user<>'finanzas_migrator' OR session_user<>'finanzas_migrator' OR current_database()<>'neondb' OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999 THEN RAISE EXCEPTION 'MIGRATION_CONTEXT_REFUSED'; END IF;
 IF (SELECT nspowner<>current_user::regrole FROM pg_namespace WHERE nspname='finanzas') OR to_regclass('finanzas.schema_migrations') IS NULL THEN RAISE EXCEPTION 'SCHEMA_REFUSED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM finanzas.schema_migrations WHERE version='001_registry.sql' AND sha256='${registryChecksum}') OR EXISTS(SELECT 1 FROM finanzas.schema_migrations WHERE NOT(version='001_registry.sql' AND sha256='${registryChecksum}' OR version='002_financial_document.sql' AND sha256='${financialChecksum}')) THEN RAISE EXCEPTION 'MIGRATION_DRIFT'; END IF;
END $context$;
DO $migration$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM finanzas.schema_migrations WHERE version='002_financial_document.sql') THEN
  EXECUTE $financial_source$${source}$financial_source$;
  INSERT INTO finanzas.schema_migrations(version,sha256) VALUES('002_financial_document.sql','${financialChecksum}');
 END IF;
END $migration$;
DO $verify$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='finanzas.financial_document'::regclass AND relowner='finanzas_migrator'::regrole AND relrowsecurity AND relforcerowsecurity)
 OR has_table_privilege('finanzas_runtime','finanzas.financial_document','DELETE,UPDATE,TRUNCATE,REFERENCES,TRIGGER')
 OR NOT has_table_privilege('finanzas_runtime','finanzas.financial_document','SELECT')
 OR NOT has_table_privilege('finanzas_runtime','finanzas.financial_document','INSERT')
 OR has_column_privilege('finanzas_runtime','finanzas.financial_document','profile_id','UPDATE')
 OR NOT has_column_privilege('finanzas_runtime','finanzas.financial_document','document','UPDATE')
 OR NOT has_column_privilege('finanzas_runtime','finanzas.financial_document','revision','UPDATE')
 OR NOT has_column_privilege('finanzas_runtime','finanzas.financial_document','updated_at','UPDATE')
 THEN RAISE EXCEPTION 'FINANCIAL_PRIVILEGES_REFUSED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='finanzas.resolve_identity(text,text)'::regprocedure AND proowner='finanzas_migrator'::regrole AND prosecdef AND proconfig=ARRAY['search_path=pg_catalog'] AND prosrc=$resolver_body$${source.split('$$')[1]}$resolver_body$)
 OR EXISTS(SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='finanzas.resolve_identity(text,text)'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE')
 THEN RAISE EXCEPTION 'IDENTITY_RESOLVER_REFUSED'; END IF;
 IF (SELECT count(*) FROM pg_policy WHERE polrelid='finanzas.financial_document'::regclass)<>2
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='finanzas.financial_document'::regclass AND tgname='financial_document_revision' AND tgenabled='O' AND tgfoid='finanzas.check_profile_revision()'::regprocedure)
 THEN RAISE EXCEPTION 'FINANCIAL_GUARDS_REFUSED'; END IF;
END $verify$;
COMMIT;\n`;
}

/** Narrow extension of the unchanged 001 diagnostic, never a global relaxation. */
export function verifyFinancialPrivileges(report:any,tls:BackendTlsPolicy='required'){
 const reject=()=>{throw Error('FINANCIAL_SCHEMA_REFUSED');};
 if(!Array.isArray(report?.domain)||!Array.isArray(report.columns)||!Array.isArray(report.executableDefiners))reject();
 if(report.executableDefiners.length!==1||report.executableDefiners[0]!=='finanzas.resolve_identity')reject();
 const tables=report.domain.filter((t:any)=>t.table==='financial_document');
 if(tables.length!==1)reject();const t=tables[0];
 if(t.owner!=='finanzas_migrator'||t.rls!==true||t.force!==true||t.runtimeSelect!==true||t.runtimeInsert!==true||t.runtimeUpdate!==false||t.runtimeDelete!==false)reject();
 const columns=report.columns.filter((c:any)=>c.table==='financial_document');
 if(columns.length!==4||new Set(columns.map((c:any)=>c.column)).size!==4)reject();
 for(const name of ['profile_id','revision','document','updated_at']){
  if(columns.filter((c:any)=>c.column===name&&c.update===(name!=='profile_id')).length!==1)reject();
 }
 verifyPrivileges({...report,executableDefiners:[],domain:report.domain.filter((t:any)=>t.table!=='financial_document'),columns:report.columns.filter((c:any)=>c.table!=='financial_document')},'finanzas_runtime',tls);
}

export const resolverDiagnostic=`SELECT json_build_object(
 'owner',p.proowner::regrole::text,'definer',p.prosecdef,'config',p.proconfig,
 'language',l.lanname,'body',p.prosrc,'arguments',pg_get_function_identity_arguments(p.oid),
 'publicExecute',EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))
 FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang WHERE p.oid='finanzas.resolve_identity(text,text)'::regprocedure;`;
export async function verifyResolver(report:any){
 const source=await readFile(new URL('../postgres/migrations/002_financial_document.sql',import.meta.url),'utf8');
 const body=source.split('$$')[1];
 if(sha256(source)!==financialChecksum||!report||report.owner!=='finanzas_migrator'||report.definer!==true||report.language!=='sql'||report.publicExecute!==false||JSON.stringify(report.config)!=='["search_path=pg_catalog"]'||report.arguments!=='p_issuer text, p_subject text'||report.body!==body)throw Error('IDENTITY_RESOLVER_REFUSED');
}
