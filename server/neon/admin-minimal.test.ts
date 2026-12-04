import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectAdminConnection, inspectConnectionStrings, reviewedAdminClient} from './libpq';
import {stageBCommand} from './remote';
import {controlPlaneRequestPlan} from './validation';
import type {ReviewedTarget} from './approval';

const target: ReviewedTarget = {projectId:'fixture-project',branchId:'br-fictional-dev',branchName:'development',endpointId:'ep-fictional-endpoint',directHost:'ep-fictional-endpoint.c-2.eu-central-1.aws.neon.tech',pooledHost:'ep-fictional-endpoint-pooler.c-2.eu-central-1.aws.neon.tech',database:'neondb',region:'aws-eu-central-1'};
const adminDirect=`postgresql://neondb_owner:FICTIONAL@${target.directHost}/neondb?sslmode=verify-full&channel_binding=require`;

test('admin-only accepts one fictional credential; full validation still rejects it',()=>{
  assert.equal(inspectAdminConnection(target,{adminDirect}).user,'neondb_owner');
  assert.throws(()=>inspectConnectionStrings(target,{adminDirect} as any));
});
test('admin-only rejects excess credentials and unsafe destinations or authentication options',()=>{
  for(const input of [{},{adminDirect,runtimeDirect:adminDirect},{adminDirect:adminDirect.replace(target.directHost,target.pooledHost)},{adminDirect:adminDirect.replace('neondb_owner','finanzas_runtime')},{adminDirect:adminDirect.replace('/neondb','/postgres')},{adminDirect:adminDirect.replace('channel_binding=require','channel_binding=prefer')},{adminDirect:adminDirect+'&sslmode=disable'},{adminDirect:adminDirect+'&options=-crole%3Dother'},{adminDirect:adminDirect.replace('FICTIONAL','')}])
    assert.throws(()=>inspectAdminConnection(target,input as any));
});
test('admin-only gate refuses before reading secret properties, launching clients or fetching',async()=>{
  let calls=0;
  const secret={get adminDirect(): string {calls++;throw Error('MUST_NOT_READ');}};
  const original=globalThis.fetch;
  globalThis.fetch=async()=>{calls++;throw Error('MUST_NOT_FETCH');};
  try{
    assert.throws(()=>reviewedAdminClient(target,secret,'fictional-ca',async()=>{calls++;return '';}),/NEON_STAGE_B_NOT_AUTHORIZED/);
    await assert.rejects(stageBCommand(['--operation','connect-admin','--secrets','nonexistent','--psql','nonexistent']),/NEON_STAGE_B_NOT_AUTHORIZED/);
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});
test('metadata request plan addresses only the selected endpoint',()=>{
  assert.deepEqual(controlPlaneRequestPlan(target),[
    'https://console.neon.tech/api/v2/projects/fixture-project',
    'https://console.neon.tech/api/v2/projects/fixture-project/branches/br-fictional-dev',
    'https://console.neon.tech/api/v2/projects/fixture-project/endpoints/ep-fictional-endpoint',
  ]);
});
