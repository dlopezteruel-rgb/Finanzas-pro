import test from 'node:test';
import assert from 'node:assert/strict';
import {isAdminOperation,allowedAdminSql,adminPreflightPlan,sqlFile} from './plans';
import {stageBCommand} from './remote';
import {verifyPrivileges,verifyProvisionedRoles} from './privileges';

test('bootstrap and pre-bootstrap inventory require only admin credentials; later operations do not',()=>{
  for(const operation of ['connect-admin','inspect-bootstrap','bootstrap'])assert.equal(isAdminOperation(operation),true);
  for(const operation of ['migrate','fixtures','connect-diagnostics','cleanup-fixtures','invalid'])assert.equal(isAdminOperation(operation),false);
});
test('admin SQL allowlist separates connect, inventory and write authorizations exactly',async()=>{
  const inventory=await sqlFile('bootstrap-preflight'),bootstrap=await sqlFile('bootstrap');
  assert.equal(await allowedAdminSql('connect-admin',adminPreflightPlan),true);
  assert.equal(await allowedAdminSql('connect-admin',inventory),false);
  assert.equal(await allowedAdminSql('connect-admin',bootstrap),false);
  assert.equal(await allowedAdminSql('inspect-bootstrap',inventory),true);
  assert.equal(await allowedAdminSql('inspect-bootstrap',bootstrap),false);
  assert.equal(await allowedAdminSql('bootstrap',bootstrap),true);
  assert.equal(await allowedAdminSql('bootstrap',inventory),true);
  assert.equal(await allowedAdminSql('bootstrap',bootstrap+'\nDROP SCHEMA public;'),false);
  assert.equal(await allowedAdminSql('unknown' as any,adminPreflightPlan),false);
});
test('inventory remains read-only, contains no passwords and tolerates absent restricted roles',async()=>{
  const sql=await sqlFile('bootstrap-preflight');
  assert.match(sql,/BEGIN READ ONLY;/);
  assert.doesNotMatch(sql.replace(/'(?:''|[^'])*'/g,"''"),/\b(CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|GRANT|REVOKE|rolpassword|pg_authid)\b/i);
  assert.doesNotMatch(sql,/'finanzas_(runtime|migrator)'::regrole/);
  assert.match(sql,/otherSessionCount/);
});
test('new inventory and bootstrap paths still deny before any HTTP or credential access',async()=>{
  let fetches=0;const original=globalThis.fetch;
  globalThis.fetch=async()=>{fetches++;throw Error();};
  try{
    for(const operation of ['inspect-bootstrap','bootstrap'])await assert.rejects(stageBCommand(['--operation',operation,'--secrets','nonexistent']),/NEON_STAGE_B_NOT_AUTHORIZED/);
    assert.equal(fetches,0);
  }finally{globalThis.fetch=original;}
});
const report=()=>({login:'finanzas_runtime',role:'finanzas_runtime',database:'neondb',serverVersion:'180007',ssl:{enabled:true},roles:['finanzas_runtime','finanzas_migrator'].map(name=>({name,superuser:false,bypassrls:false,createDb:false,createRole:false,replication:false,inherit:false})),memberships:[],runtimeDdl:{databaseCreate:false,temp:false,publicCreate:false},runtimeOwnership:{databases:0,schemas:0,objects:0,functions:0},executableDefiners:[],domain:['registry_state','app_user','external_identity','profile','profile_owner','authorization_event','operation_receipt','schema_migrations'].map(table=>({table,owner:'finanzas_migrator',rls:true,force:true,runtimeDelete:false,runtimeUpdate:false,runtimeSelect:!['registry_state','schema_migrations'].includes(table),runtimeInsert:['authorization_event','operation_receipt'].includes(table)})),columns:[{table:'profile',column:'label',update:true},{table:'profile',column:'revision',update:true}]});
test('proxy backend observation never relaxes role, membership or DDL verification',()=>{
  const r=report();verifyPrivileges(r);
  r.ssl.enabled=false;assert.throws(()=>verifyPrivileges(r));
  verifyPrivileges(r,'finanzas_runtime','observe-neon-proxy');
  for(const change of [{ssl:{}},{roles:[]},{memberships:[{start:'finanzas_runtime',role:'neon_superuser'}]},{runtimeDdl:{databaseCreate:true,temp:false,publicCreate:false}},{domain:[]}])assert.throws(()=>verifyPrivileges({...r,...change},'finanzas_runtime','observe-neon-proxy'));
  assert.throws(()=>verifyPrivileges(r,'finanzas_runtime','invalid' as any));
});
test('pre-migration guard refuses missing logins, role escalation and runtime DDL before schema writes',()=>{
  const r={login:'neondb_owner',role:'neondb_owner',database:'neondb',databaseOwner:'neondb_owner',serverVersion:'180007',roles:report().roles.map(role=>({...role,login:true})),memberships:[],restrictedPrivileges:[{name:'finanzas_migrator',connect:true,databaseCreate:true},{name:'finanzas_runtime',connect:true,databaseCreate:false,temp:false,publicCreate:false,ownedDatabases:0,ownedSchemas:0,ownedObjects:0,ownedFunctions:0}]};
  verifyProvisionedRoles(r);
  for(const change of [{roles:[]},{memberships:[{start:'finanzas_migrator',role:'neon_superuser'}]},{roles:r.roles.map(v=>({...v,login:false}))},{restrictedPrivileges:[]},{restrictedPrivileges:r.restrictedPrivileges.map(v=>({...v,temp:true}))},{restrictedPrivileges:r.restrictedPrivileges.map(v=>({...v,ownedObjects:null}))}])assert.throws(()=>verifyProvisionedRoles({...r,...change}));
});
