import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectRuntimeUri,runtimeTarget} from '../neon/runtimeTarget';
import {metadataEnvironment} from '../neon/metadata';
import {configuredApplicationRegistry} from './remoteConfig';
import {inspectProfileConnections,reviewedProfileClients} from '../neon/libpq';
const uri=`postgresql://finanzas_runtime:FICTIONAL@${runtimeTarget.pooledHost}/neondb?sslmode=require&channel_binding=require`;
test('development runtime accepts exactly the approved pooled host and restricted role',()=>{
 const c=inspectRuntimeUri(uri);assert.equal(c.user,'finanzas_runtime');assert.equal(c.host,runtimeTarget.pooledHost);assert.equal(Object.isFrozen(c),true);
 for(const candidate of [uri.replace('finanzas_runtime','finanzas_migrator'),uri.replace('finanzas_runtime','neondb_owner'),uri.replace('-pooler',''),uri.replace('damp-queen','another-host'),uri.replace('/neondb','/postgres'),uri.replace('sslmode=require','sslmode=disable'),uri.replace('channel_binding=require','channel_binding=prefer'),uri+'&options=-crole%3Dneondb_owner',uri+'&sslmode=require',uri+'#fragment'])assert.throws(()=>inspectRuntimeUri(candidate),/NEON_CONFIGURATION/);
});
test('metadata subprocess receives no application or database secret',()=>{
 const e=metadataEnvironment({PATH:'fixture',APPDATA:'fixture',AUTH0_CLIENT_SECRET:'SECRET',FINANZAS_REGISTRY_RUNTIME_URL:uri,GOOGLE_API_KEY:'SECRET',PGPASSWORD:'SECRET',NODE_OPTIONS:'injection',NEON_API_KEY:'SECRET'});
 assert.deepEqual(e,{PATH:'fixture',APPDATA:'fixture'});
});
test('remote startup stays disabled by default and refuses production and foreign identity configuration',async()=>{
 assert.equal(await configuredApplicationRegistry({}),undefined);
 for(const env of [{NODE_ENV:'production'},{AUTH0_ENABLED:'true',AUTH0_DEVELOPMENT_APPROVED:'true',AUTH0_ISSUER_BASE_URL:'https://other.invalid/',AUTH0_BASE_URL:'http://localhost:3000'},{}])await assert.rejects(configuredApplicationRegistry({...env,FINANZAS_REGISTRY_MODE:'neon-development'}),/REGISTRY_CONFIGURATION_REFUSED/);
});
test('profile operator accepts only two direct restricted connections',()=>{
 const urls={migratorDirect:uri.replace('finanzas_runtime','finanzas_migrator').replace('-pooler',''),runtimeDirect:uri.replace('-pooler','')};
 const parsed=inspectProfileConnections(runtimeTarget,urls);assert.equal(parsed.migratorDirect.user,'finanzas_migrator');assert.equal(parsed.runtimeDirect.user,'finanzas_runtime');
 for(const candidate of [{...urls,adminDirect:uri},{...urls,migratorDirect:uri},{...urls,runtimeDirect:urls.runtimeDirect.replace('finanzas_runtime','neondb_owner')},{...urls,runtimeDirect:urls.runtimeDirect+'&options=-crole%3Dneondb_owner'}])assert.throws(()=>inspectProfileConnections(runtimeTarget,candidate),/NEON_CONFIGURATION/);
});
test('closed profile gate refuses before metadata or credential inspection',async()=>{
 let launched=false;
 await assert.rejects(reviewedProfileClients(null as any,'not-read',async()=>{launched=true;return '';},{cliFile:'not-run',profile:'not-used'}),/PROFILE_ACTIVATION_NOT_AUTHORIZED/);
 assert.equal(launched,false);
});
