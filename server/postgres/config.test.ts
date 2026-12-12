import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {rootCertificates} from 'node:tls';
import {randomBytes,createHash} from 'node:crypto';
import {Client,type Pool} from 'pg';
import {readDatabaseConfig,DatabaseFailure,requireLocal} from './config';
import {direct,runtimePool,safeFailure,withActor} from './database';
import {commitProfileMetadata} from './metadata';
test('7B.2A server-only configuration and remote hard block',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'finanzas-pg-config-'));t.after(()=>rm(dir,{recursive:true,force:true}));await writeFile(dir+'/ca.crt',rootCertificates[0]);const secret=randomBytes(24).toString('hex');
 const fixture=()=>({FINANZAS_DB_TARGET:'local-test',FINANZAS_DB_CA_FILE:dir+'/ca.crt',FINANZAS_DB_ADMIN_URL:`postgresql://neondb_owner:${secret}-admin@127.0.0.1:5432/neondb`,FINANZAS_DB_MIGRATOR_URL:`postgresql://finanzas_migrator:${secret}-migrator@127.0.0.1:5432/neondb`,FINANZAS_DB_RUNTIME_URL:`postgresql://finanzas_runtime:${secret}-runtime@127.0.0.1:5432/neondb`});
 await t.test('missing configuration fails without leaking variables',()=>{assert.throws(()=>readDatabaseConfig({}),e=>e instanceof DatabaseFailure&&e.message==='DATABASE_CONFIGURATION');});
 await t.test('TLS remains verify-full and channel binding is enabled with supported prefer semantics',()=>{const env=fixture();env.FINANZAS_DB_RUNTIME_URL+='?sslmode=require&channel_binding=prefer';const c=readDatabaseConfig(env);assert.equal((c.connections.runtime.ssl as any).rejectUnauthorized,true);assert.equal(typeof(c.connections.runtime.ssl as any).checkServerIdentity,'function');assert.equal(c.connections.runtime.enableChannelBinding,true);assert.equal(c.connections.runtime.connectionString,undefined);});
 for(const role of ['ADMIN','MIGRATOR','RUNTIME'])await t.test(`${role} credential role is fixed`,()=>{const e=fixture()as Record<string,string>;e['FINANZAS_DB_'+role+'_URL']=`postgresql://wrong:${secret}@127.0.0.1/neondb`;assert.throws(()=>readDatabaseConfig(e));});
 await t.test('administrative and runtime credentials cannot reuse a password',()=>{const e=fixture();e.FINANZAS_DB_RUNTIME_URL=e.FINANZAS_DB_RUNTIME_URL.replace(secret+'-runtime',secret+'-admin');assert.throws(()=>readDatabaseConfig(e));});
 await t.test('non-loopback local URLs are refused',()=>{const e=fixture();e.FINANZAS_DB_RUNTIME_URL=e.FINANZAS_DB_RUNTIME_URL.replace('127.0.0.1','example.invalid');assert.throws(()=>readDatabaseConfig(e));});
 await t.test('TLS query overrides, arbitrary options, schemes, fragments and missing password are refused',()=>{for(const value of ['?sslmode=disable','?sslmode=no-verify','?channel_binding=require','?channel_binding=disable','?sslrootcert=untrusted','?options=-c%20role=neondb_owner','#fragment']){const e=fixture();e.FINANZAS_DB_RUNTIME_URL+=value;assert.throws(()=>readDatabaseConfig(e));}for(const value of [`postgresql://finanzas_runtime@127.0.0.1/neondb`,`http://finanzas_runtime:${secret}-runtime@127.0.0.1/neondb`]){const e=fixture();e.FINANZAS_DB_RUNTIME_URL=value;assert.throws(()=>readDatabaseConfig(e));}});
 await t.test('invalid CA and database names fail closed',async()=>{await writeFile(dir+'/bad-ca','not a certificate');const e=fixture();e.FINANZAS_DB_CA_FILE=dir+'/bad-ca';assert.throws(()=>readDatabaseConfig(e));e.FINANZAS_DB_CA_FILE=dir+'/ca.crt';e.FINANZAS_DB_RUNTIME_URL=e.FINANZAS_DB_RUNTIME_URL.replace('neondb','otherdb');assert.throws(()=>readDatabaseConfig(e));});
 const remote=()=>{const e:Record<string,string>=fixture();e.FINANZAS_DB_TARGET='neon-development';e.FINANZAS_DB_BRANCH='development';for(const k of Object.keys(e))if(k.endsWith('_URL'))e[k]=e[k].replace('127.0.0.1:5432','fictional-example.neon.tech');return e;};
 await t.test('production branch declaration is refused',()=>{const e=remote();e.FINANZAS_DB_BRANCH='production';assert.throws(()=>readDatabaseConfig(e));});
 await t.test('Neon dry configuration is validated but EVERY connection is blocked before transport',async()=>{const c=readDatabaseConfig(remote());let calls=0;const original=Client.prototype.connect;Client.prototype.connect=function(){calls++;throw Error('REMOTE_TRANSPORT_MUST_NOT_RUN');}as any;try{assert.throws(()=>requireLocal(c));assert.throws(()=>runtimePool(c));await assert.rejects(direct(c,'admin'),e=>e instanceof DatabaseFailure&&e.code==='REMOTE_BLOCKED');assert.equal(calls,0);}finally{Client.prototype.connect=original;}});
 await t.test('a forged local target label cannot authorize remote endpoints or disabled TLS',()=>{const c=readDatabaseConfig(remote());c.target='local-test';assert.throws(()=>requireLocal(c));const local=readDatabaseConfig(fixture());local.connections.runtime.ssl=false;assert.throws(()=>runtimePool(local));});
 await t.test('migration and admin pooled Neon endpoints are refused',()=>{for(const role of ['ADMIN','MIGRATOR']){const e=remote();e['FINANZAS_DB_'+role+'_URL']=e['FINANZAS_DB_'+role+'_URL'].replace('fictional-example','fictional-example-pooler');assert.throws(()=>readDatabaseConfig(e));}});
 await t.test('database exceptions cannot expose diagnostics or passwords',()=>{for(const code of ['23505','40001','40P01','ECONNREFUSED']){const e=safeFailure({code,message:secret,connectionString:fixture().FINANZAS_DB_RUNTIME_URL});assert.equal(e.message.includes(secret),false);assert.equal(JSON.stringify(e).includes(secret),false);}});
 await t.test('browser owner IDs cannot reach metadata operation or transport',async()=>{let calls=0;const p={connect:()=>{calls++;throw Error();}}as unknown as Pool;await assert.rejects(withActor(p,'invalid',async()=>true));await assert.rejects(commitProfileMetadata(p,'11111111-1111-4111-8111-111111111111',{profileId:'33333333-3333-4333-8333-333333333333',operationId:'44444444-4444-4444-8444-444444444444',expectedRevision:0,label:'FICTIONAL',ownerId:'forged'}as any));assert.equal(calls,0);});
 await t.test('original CI checks remain byte-identical around the reviewed additional browser and sync checks',async()=>{
   let workflow = await readFile('.github/workflows/ci.yml', 'utf8');
   const railwayLogin = '      - name: Formulario de acceso y privacidad del piloto Railway\n        run: node --import tsx --test scripts/railwayLogin.browser.ts\n';
   const manifest = JSON.parse(await readFile('docs/phase-5g-protected-files.json', 'utf8'));
   assert.ok(workflow.includes(railwayLogin));
   workflow = workflow.replace(railwayLogin, '');
   assert.equal(createHash('sha256').update(workflow).digest('hex'), manifest.railwayLoginWorkflowReview.previousWorkflowSHA256);
   const earlierAdditions = [
     '      - name: Sincronización explícita y recuperación de respuestas perdidas\n        run: node --import tsx scripts/registryClient.integration.ts && node --import tsx scripts/registrySync.integration.ts\n',
     '      - name: Diseño adaptable y sincronización revisada\n        run: node --import tsx scripts/redesign.browser.ts && node --import tsx scripts/registrySync.browser.ts\n',
     '      - name: Interfaz compacta, edición directa y menú plegable\n        run: node --import tsx scripts/compactInterface.browser.ts\n',
   ];
   for (const step of earlierAdditions) {
     assert.ok(workflow.includes(step));
     workflow = workflow.replace(step, '');
   }
   const postgresJob = workflow.indexOf('\n  postgres:\n');
   assert.ok(postgresJob > 0);
   assert.equal(createHash('sha256').update(workflow.slice(0, postgresJob)).digest('hex'), 'c5240356c8cecc290982aaf85e413e13f3a09df629ef1d5246435fcf7e853556');
 });
 await t.test('no PostgreSQL adapter is mounted in Express or financial React entrypoints',async()=>{for(const file of ['server.ts','src/App.tsx','src/app/Root.tsx','src/utils/useFinanceData.ts'])assert.equal(/(?:from\s*|import\s*\()['"][^'"]*postgres\//.test(await readFile(file,'utf8')),false);assert.equal((await readFile('server/identity/router.ts','utf8')).includes('financialAccess:false'),true);});
});
