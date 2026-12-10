import {readFile,writeFile,appendFile,lstat} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readAuthConfig} from '../server/identity/config';
import {readDevelopmentWitness,developmentWitnessPipe,identityFingerprint} from '../server/identity/developmentWitness';
import {prepareProfileActivation} from '../server/registry/activation';
import {activationImplementationHash,activationPreflight,activationObservation,activationSchemaObservation,schemaObservationHash,classifyActivation,executeProfileActivation,assertGeneralGateClosed,type ActivationPlan} from '../server/registry/activationExecutor';
import {reviewedProfileActivation,requireProfileActivationApproval} from '../server/registry/activationApproval';
import {reviewedProfileClients,psqlLauncher,type ProfileSecretConnections} from '../server/neon/libpq';
import {sha256} from '../server/neon/approval';
import {sqlFile} from '../server/neon/plans';
import {verifyFinancialPrivileges} from '../server/registry/migration';
import {runtimeTarget} from '../server/neon/runtimeTarget';
const exec=promisify(execFile),repo=fileURLToPath(new URL('../',import.meta.url));
const childEnvironment=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SystemRoot|WINDIR|TEMP|TMP|COMSPEC|PATHEXT|HOME|USERPROFILE|APPDATA|LOCALAPPDATA)$/i.test(k)));
const approvalFile=path.join(repo,'server/registry/activationApproval.ts');
const approvedFingerprint='50e6496863154ae0e2e61ced1691111752f182e05ccd838a8c6c2c5619d45897';
const artifactPath=path.join(repo,'ci-artifacts/neon/profile-activation-current.json');
async function transportMaterial(){const executable=process.env.FINANZAS_REGISTRY_PSQL!,ca=process.env.FINANZAS_REGISTRY_CA_FILE!;
 const cli=process.env.FINANZAS_NEON_CLI!,profile=process.env.FINANZAS_NEON_PROFILE!;
 if(!path.isAbsolute(executable)||!path.isAbsolute(ca)||!path.isAbsolute(cli)||profile!=='finanzas-7b2a1-windows-20261203')throw Error('TRANSPORT_REFUSED');
 return {executable,ca,cli,profile,node:process.execPath,nodeHash:createHash('sha256').update(await readFile(process.execPath)).digest('hex'),cliHash:sha256(await readFile(cli,'utf8')),executableHash:createHash('sha256').update(await readFile(executable)).digest('hex'),caHash:sha256(await readFile(ca,'utf8'))};}
async function main(){
const auth=readAuthConfig(process.env);
if(!auth.ready||auth.origin!=='http://localhost:3000'||auth.issuer!== 'https://dev-irvclpwjfkwujlel.us.auth0.com/'||process.platform!=='win32')throw Error('OPERATOR_CONFIGURATION_REFUSED');
const live=(reference?:string)=>readDevelopmentWitness(developmentWitnessPipe,auth.secret,approvedFingerprint,reference);
assertGeneralGateClosed();
const mode=process.argv[2];
if(mode==='prepare'){
 if(reviewedProfileActivation()!==null)throw Error('PROFILE_GATE_MUST_BE_CLOSED');
 const identity=await live(),plan={...prepareProfileActivation(identity),identity};
 const closedApprovalSource=await readFile(approvalFile,'utf8');
 const reference=JSON.parse(await readFile(path.join(repo,'ci-artifacts/neon/activation-schema-reference.json'),'utf8'));
 if(reference.fixtureOnly!==true||reference.schemaHash!==schemaObservationHash(reference.schemaObservation))throw Error('SCHEMA_REFERENCE_REFUSED');
 const transport=await transportMaterial();
 const artifact={preparedAt:new Date().toISOString(),target:runtimeTarget,plan,implementationHash:await activationImplementationHash(),
  readHashes:[sha256(await activationPreflight()),sha256(activationObservation(plan)),sha256(await sqlFile('privileges')),sha256(activationSchemaObservation)],schemaHash:reference.schemaHash,transport,transportHash:sha256(JSON.stringify(transport)),
  closedApprovalSource,closedApprovalHash:sha256(closedApprovalSource),executed:false};
 const artifactText=JSON.stringify(artifact,null,2)+'\n';
 await writeFile(artifactPath,artifactText,{flag:'wx',flush:true});
 console.log(JSON.stringify({prepared:true,artifact:artifactPath,artifactHash:sha256(artifactText),activationHash:plan.sha256,recoveryHash:plan.recoverySha256,implementationHash:artifact.implementationHash,identityFingerprint:identityFingerprint(identity)}));
}else if(mode==='execute'||mode==='reconcile'){
 const policy=requireProfileActivationApproval();
 const artifact=JSON.parse(await readFile(artifactPath,'utf8')),plan:ActivationPlan=artifact.plan;
 if(policy.operation!==(mode==='execute'?'activate-profile':'reconcile-profile')||JSON.stringify(artifact.target)!==JSON.stringify(runtimeTarget)||artifact.executed!==false||artifact.implementationHash!==policy.implementationHash||await activationImplementationHash()!==policy.implementationHash||plan.sha256!==policy.activationHash||plan.recoverySha256!==policy.recoveryHash||identityFingerprint(plan.identity)!==policy.identityFingerprint||plan.identity.sessionReference!==policy.sessionReference||JSON.stringify(policy.readHashes)!==JSON.stringify(artifact.readHashes)||sha256(artifact.closedApprovalSource)!==policy.closedApprovalHash||artifact.schemaHash!==policy.schemaHash||artifact.transportHash!==policy.transportHash||sha256(JSON.stringify(await transportMaterial()))!==policy.transportHash)throw Error('REVIEWED_ARTIFACT_MISMATCH');
 const journalPath=artifactPath+'.journal.jsonl';
 let ownsWindow=false;
 try{
  if(mode==='execute'){
   await writeFile(journalPath,JSON.stringify({at:new Date().toISOString(),state:'claimed',pid:process.pid,operationId:plan.operationId,userId:plan.userId,profileId:plan.profileId,target:runtimeTarget,activationHash:plan.sha256,implementationHash:policy.implementationHash})+'\n',{flag:'wx',flush:true});
   ownsWindow=true;
  }else{
   const first=JSON.parse((await readFile(journalPath,'utf8')).split('\n')[0]);
   if(first.state!=='claimed'||first.operationId!==plan.operationId||first.userId!==plan.userId||first.profileId!==plan.profileId||first.activationHash!==plan.sha256||first.implementationHash!==policy.implementationHash||JSON.stringify(first.target)!==JSON.stringify(runtimeTarget))throw Error('JOURNAL_REFUSED');
   ownsWindow=true;
  }
  const journal=async(entry:Record<string,unknown>)=>appendFile(journalPath,JSON.stringify({at:new Date().toISOString(),...entry})+'\n',{flush:true});
  if(mode==='execute')await live(plan.identity.sessionReference);
  const status=JSON.parse(await readFile(path.resolve(repo,'../neon-readonly-review/restricted-credentials-status.json'),'utf8'));
  if(!/^\.secrets\/neon-admin-owner-form-[a-f0-9]{32}\/restricted-connections-\d{8}\.json$/.test(status.secretPath))throw Error('PRIVATE_FILE_REFUSED');
  const secretPath=path.resolve(repo,path.dirname(status.secretPath),'profile-connections-20261210.json'),stat=await lstat(secretPath);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>32768)throw Error('PRIVATE_FILE_REFUSED');
  await exec('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(repo,'scripts/neon/Initialize-Secrets.ps1'),'-ValidateOnly','-ProfileOnly','-SecretPath',secretPath],{cwd:repo,windowsHide:true,env:childEnvironment});
  const urls:ProfileSecretConnections=JSON.parse((await readFile(secretPath,'utf8')).replace(/^\uFEFF/,''));
  const executable=process.env.FINANZAS_REGISTRY_PSQL!,ca=process.env.FINANZAS_REGISTRY_CA_FILE!;
  if(!path.isAbsolute(executable)||!path.isAbsolute(ca))throw Error('TRANSPORT_REFUSED');
  if(!/^psql \(PostgreSQL\) 18\./.test((await exec(executable,['--version'],{windowsHide:true,env:childEnvironment})).stdout))throw Error('PSQL18_REQUIRED');
  const clients=await reviewedProfileClients(urls,ca,psqlLauncher(executable),{cliFile:process.env.FINANZAS_NEON_CLI!,profile:process.env.FINANZAS_NEON_PROFILE!});
  const diagnostics=(await clients.runtime(await sqlFile('privileges'))).split(/\r?\n/).filter(s=>s.startsWith('{'));
  if(diagnostics.length!==1)throw Error('PRIVILEGE_OBSERVATION_REFUSED');
  verifyFinancialPrivileges(JSON.parse(diagnostics[0]),'observe-neon-proxy');
  await journal({state:'independent-target-and-privileges-verified',evidence:clients.evidence});
  if(mode==='reconcile'){
   await clients.migrator(await activationPreflight());
   if(schemaObservationHash(await clients.migrator(activationSchemaObservation))!==policy.schemaHash)throw Error('ACTIVATION_SCHEMA_DRIFT');
   const observed=classifyActivation(await clients.migrator(activationObservation(plan)));
   // Absence alone never proves that an interrupted writer cannot still commit.
   const state=observed==='confirmed'?'confirmed':'unresolved';
   await journal({state,mode:'read-only-reconciliation',operationId:plan.operationId});console.log(JSON.stringify({state,readOnly:true,operationId:plan.operationId}));return;
  }
  const result=await executeProfileActivation(plan,clients.migrator,()=>live(plan.identity.sessionReference),journal,policy.schemaHash);
  await writeFile(artifactPath+'.result.json',JSON.stringify({...result,completedAt:new Date().toISOString(),target:runtimeTarget,identityFingerprint:approvedFingerprint},null,2)+'\n',{flag:'wx',flush:true});
  console.log(JSON.stringify(result));
 }finally{
  if(ownsWindow){await writeFile(approvalFile,artifact.closedApprovalSource,{flush:true});
   if(sha256(await readFile(approvalFile,'utf8'))!==policy.closedApprovalHash)throw Error('GATE_RESTORE_FAILED');}
  assertGeneralGateClosed();
 }
}else throw Error('OPERATOR_MODE_REFUSED');
}
try{await main();}catch(error:any){
 const allowed=/^(PROFILE_ACTIVATION_NOT_AUTHORIZED|LIVE_IDENTITY_UNAVAILABLE|LIVE_IDENTITY_REFUSED|LIVE_IDENTITY_CHANGED|REVIEWED_ARTIFACT_MISMATCH|ACTIVATION_ALREADY_PRESENT_OR_CONFLICT|ACTIVATION_NOT_COMMITTED|ACTIVATION_RESULT_UNKNOWN|GATE_RESTORE_FAILED|NEON_[A-Z_]+)$/;
 console.error(JSON.stringify({passed:false,error:allowed.test(error?.message)?error.message:'PROFILE_OPERATOR_FAILED',sqlState:/^[A-Z0-9]{5}$/.test(error?.sqlState)?error.sqlState:undefined}));process.exitCode=1;
}
