import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {metadataCommand,metadataEnvironment,normalizeMetadata} from './metadata';
import {authorizeConfiguredTarget,isAttestedTarget} from './attestation';
import {controlPlaneRequestPlan} from './validation';
import type {ReviewedTarget} from './approval';

const target:ReviewedTarget={projectId:'fixture-project',branchId:'br-fictional-dev',branchName:'development',endpointId:'ep-fictional',directHost:'ep-fictional.c-2.eu-central-1.aws.neon.tech',pooledHost:'ep-fictional-pooler.c-2.eu-central-1.aws.neon.tech',database:'neondb',region:'aws-eu-central-1'};
const source={cliFile:path.resolve('fictional-cli.js'),profile:'fictional-profile'};
const responses=()=>[{project:{id:target.projectId,region_id:target.region,owner:'PRIVATE'}},{branch:{id:target.branchId,project_id:target.projectId,name:'development',default:false}},{endpoint:{id:target.endpointId,project_id:target.projectId,branch_id:target.branchId,host:target.directHost,type:'read_write'}}];

test('CLI only builds the three exact GET routes with explicit profile and no shell arguments',()=>{
  for(const url of controlPlaneRequestPlan(target)){
    const args=metadataCommand(target,source,url);
    assert.deepEqual(args,['--use-system-ca',source.cliFile,'api',url.slice('https://console.neon.tech/api/v2'.length),'--method','GET','--profile','fictional-profile','--output','json']);
  }
  for(const url of ['https://console.neon.tech/api/v2/projects','https://attacker.invalid/projects',controlPlaneRequestPlan(target)[0]+'/connection_uri'])assert.throws(()=>metadataCommand(target,source,url));
  assert.throws(()=>metadataCommand(target,{...source,profile:'--api-key=PRIVATE'},controlPlaneRequestPlan(target)[0]));
  assert.throws(()=>metadataCommand(target,{...source,cliFile:'relative.js'},controlPlaneRequestPlan(target)[0]));
});
test('CLI authentication cannot inherit API key, host override, Node injection or database secrets',()=>{
  const env=metadataEnvironment({PATH:'safe',NEON_API_KEY:'PRIVATE',NEON_API_HOST:'evil',NODE_OPTIONS:'--require evil',PGPASSWORD:'PRIVATE',npm_config_strict_ssl:'false'});
  assert.deepEqual(env,{PATH:'safe'});
  assert.throws(()=>metadataEnvironment({NODE_TLS_REJECT_UNAUTHORIZED:'0'}));
});
test('normalization rejects cross-project, missing, stale and pooled endpoint evidence; does not mint permission',()=>{
  const [p,b,e]=responses();
  const proof=normalizeMetadata(target,p,b,e,new Date().toISOString());
  assert.equal(JSON.stringify(proof).includes('PRIVATE'),false);
  assert.equal(isAttestedTarget(target),false);
  assert.throws(()=>normalizeMetadata(target,p,b,{endpoints:[e.endpoint]},new Date().toISOString()));
  assert.throws(()=>normalizeMetadata(target,p,{branch:{...b.branch,project_id:undefined}},e,new Date().toISOString()));
  assert.throws(()=>normalizeMetadata(target,p,b,{endpoint:{...e.endpoint,project_id:'other'}},new Date().toISOString()));
  assert.throws(()=>normalizeMetadata(target,p,b,{endpoint:{...e.endpoint,host:target.pooledHost}},new Date().toISOString()));
  assert.throws(()=>normalizeMetadata(target,p,b,e,new Date(Date.now()-301000).toISOString()));
});
test('CLI source never bypasses stage B or reads source properties before denial',async()=>{
  let reads=0;
  const untouched={get cliFile():string{reads++;throw Error();},get profile():string{reads++;throw Error();}};
  await assert.rejects(authorizeConfiguredTarget('connect-admin',untouched),/NEON_STAGE_B_NOT_AUTHORIZED/);
  assert.equal(reads,0);
});
