import {NeonFailure} from './approval';

/** Validate existing restricted logins BEFORE migration can commit a schema. */
export function verifyProvisionedRoles(report:any):void {
  const reject=()=>{throw new NeonFailure('TARGET_REFUSED');};
  if(!report||report.login!=='neondb_owner'||report.role!=='neondb_owner'||report.database!=='neondb'||report.databaseOwner!=='neondb_owner'||!/^18\d{4}$/.test(report.serverVersion)||!Array.isArray(report.roles)||!Array.isArray(report.memberships)||!Array.isArray(report.restrictedPrivileges))reject();
  for(const name of ['finanzas_migrator','finanzas_runtime']){
    const roles=report.roles.filter((r:any)=>r.name===name),privileges=report.restrictedPrivileges.filter((r:any)=>r.name===name);
    if(roles.length!==1||roles[0].login!==true||['superuser','bypassrls','createDb','createRole','replication','inherit'].some(k=>roles[0][k]!==false)||report.memberships.some((m:any)=>m.start===name)||privileges.length!==1||privileges[0].connect!==true)reject();
    const p=privileges[0];
    if(name==='finanzas_migrator'&&p.databaseCreate!==true)reject();
    if(name==='finanzas_runtime'&&(['databaseCreate','temp','publicCreate'].some(k=>p[k]!==false)||['ownedDatabases','ownedSchemas','ownedObjects','ownedFunctions'].some(k=>p[k]!==0)))reject();
  }
}

export type BackendTlsPolicy = 'required' | 'observe-neon-proxy';
/** Backend TLS is a separate observation from mandatory client libpq TLS.
 * Only the Neon runner opts into proxy observations; local tests remain strict. */
export function verifyPrivileges(report: any, expectedLogin = 'finanzas_runtime', backendTls:BackendTlsPolicy='required'): void {
  const reject = () => { throw new NeonFailure('TARGET_REFUSED'); };
  if (!['required','observe-neon-proxy'].includes(backendTls) || !report || report.login !== expectedLogin || report.role !== expectedLogin || report.database !== 'neondb' || !/^18\d{4}$/.test(report.serverVersion) || typeof report.ssl?.enabled !== 'boolean' || backendTls==='required'&&report.ssl.enabled!==true || !Array.isArray(report.roles) || !Array.isArray(report.memberships)) reject();
  for (const name of ['finanzas_runtime','finanzas_migrator']) {
    const matches = report.roles.filter((r: any) => r.name === name);
    if (matches.length !== 1 || ['superuser','bypassrls','createDb','createRole','replication','inherit'].some(k => matches[0][k] !== false) || report.memberships.some((m: any) => m.start === name)) reject();
  }
  if (['databaseCreate','temp','publicCreate'].some(k => report.runtimeDdl?.[k] !== false) || ['databases','schemas','objects','functions'].some(k => Number(report.runtimeOwnership?.[k]) !== 0) || !Array.isArray(report.executableDefiners) || report.executableDefiners.length) reject();
  const domain = ['registry_state','app_user','external_identity','profile','profile_owner','authorization_event','operation_receipt','schema_migrations'];
  if (!Array.isArray(report.domain) || report.domain.length !== domain.length || new Set(report.domain.map((r: any) => r.table)).size !== domain.length || !Array.isArray(report.columns)) reject();
  for (const name of domain) {
    const t = report.domain.find((r: any) => r.table === name);
    if (!t || t.owner !== 'finanzas_migrator' || name !== 'schema_migrations' && (t.rls !== true || t.force !== true) || t.runtimeDelete !== false || t.runtimeUpdate !== false) reject();
    if (t.runtimeSelect !== !['registry_state','schema_migrations'].includes(name) || t.runtimeInsert !== ['authorization_event','operation_receipt'].includes(name)) reject();
  }
  for (const c of report.columns) if (c.update !== (c.table === 'profile' && ['label','revision'].includes(c.column))) reject();
  for (const column of ['label','revision']) if (report.columns.filter((c: any) => c.table === 'profile' && c.column === column && c.update === true).length !== 1) reject();
}
