import assert from 'node:assert/strict';
import express from 'express';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {startLab} from './postgres/lab';
import {fixtureClients} from './neon/localClient';
import {sqlFile,migrationPlan} from '../server/neon/plans';
import {financialMigrationPlan} from '../server/registry/migration';
import {createFixtures,newFixtures} from '../server/neon/fixtures';
import {configuredRegistry} from '../server/registry/config';
import {readAuthConfig} from '../server/identity/config';
import {createIdentityRouter} from '../server/identity/router';
import {createRegistryClient,prepareDocumentWrite} from '../src/app/registryClient';
import {makeBackup} from '../src/utils/backup';
const lab=await startLab(),checks:string[]=[];
let backend:ReturnType<typeof configuredRegistry>,server:ReturnType<express.Express['listen']>|undefined;
try{
 const {query}=await fixtureClients(lab),admin=query('admin'),migrator=query('migrator');
 await admin(await sqlFile('bootstrap'));
 await admin(`ALTER ROLE finanzas_migrator LOGIN PASSWORD '${lab.config.connections.migrator.password}';ALTER ROLE finanzas_runtime LOGIN PASSWORD '${lab.config.connections.runtime.password}';`);
 await migrator(await migrationPlan());await migrator(await financialMigrationPlan());
 const f=newFixtures();await migrator(createFixtures(f));
 backend=configuredRegistry({FINANZAS_REGISTRY_MODE:'local-test',FINANZAS_REGISTRY_RUNTIME_URL:`postgresql://finanzas_runtime:${lab.config.connections.runtime.password}@127.0.0.1:${lab.port}/neondb`,FINANZAS_REGISTRY_CA_FILE:lab.cert+'/ca.crt',FINANZAS_REGISTRY_PSQL:path.join(process.env.PG18_BIN!,'psql'+(process.platform==='win32'?'.exe':''))});
 const issuer='https://7b2a1-fixtures.invalid/',clientID='FICTIONAL_CLIENT_ID';
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk={...publicKey.export({format:'jwk'}),kid:'local',use:'sig',alg:'RS256'};
 let nonce='',subject=f.run+'-A';
 const json=(v:unknown)=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});
 const provider:typeof fetch=async input=>{
  const url=String(input);assert.ok(url.startsWith(issuer));
  if(url===issuer+'.well-known/openid-configuration')return json({issuer,authorization_endpoint:issuer+'authorize',token_endpoint:issuer+'token',jwks_uri:issuer+'jwks',end_session_endpoint:issuer+'logout',response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],token_endpoint_auth_methods_supported:['client_secret_post'],code_challenge_methods_supported:['S256']});
  if(url===issuer+'jwks')return json({keys:[jwk]});
  if(url===issuer+'token'){
   const now=Math.floor(Date.now()/1000),encode=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString('base64url');
   const body=encode({alg:'RS256',kid:'local'})+'.'+encode({iss:issuer,aud:clientID,sub:subject,nonce,iat:now,exp:now+900,auth_time:now,email_verified:true});
   return json({access_token:'FICTIONAL_UNUSED',token_type:'Bearer',expires_in:900,id_token:body+'.'+sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')});
  }throw Error('UNEXPECTED_PROVIDER_REQUEST');
 };
 const app=express();server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const origin='http://127.0.0.1:'+(server!.address()as any).port;
 app.use(createIdentityRouter(readAuthConfig({AUTH0_ENABLED:'true',AUTH0_DEVELOPMENT_APPROVED:'true',AUTH0_BASE_URL:origin,AUTH0_ISSUER_BASE_URL:issuer,AUTH0_CLIENT_ID:clientID,AUTH0_CLIENT_SECRET:'FICTIONAL_SECRET_ONLY',AUTH0_CLIENT_AUTH_METHOD:'client_secret_post',AUTH0_SESSION_SECRET:'a'.repeat(64),AUTH0_EMAIL_CONNECTION:'fixture'}),provider,backend));
 const cookies=new Map<string,string>();
 const request:typeof fetch=async(input,options={})=>{
  const headers=new Headers(options.headers);headers.set('cookie',[...cookies].map(([k,v])=>k+'='+v).join('; '));
  if(options.method==='PUT'||options.method==='POST')headers.set('origin',origin);
  const response=await fetch(origin+String(input),{...options,headers,redirect:'manual'});
  for(const cookie of response.headers.getSetCookie()){const pair=cookie.split(';')[0],at=pair.indexOf('=');if(/Max-Age=0/.test(cookie)||!pair.slice(at+1))cookies.delete(pair.slice(0,at));else cookies.set(pair.slice(0,at),pair.slice(at+1));}
  return response;
 };
 async function login(){
  const r=await request('/api/identity/login',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'method=email'});
  assert.equal(r.status,302);const authorize=new URL(r.headers.get('location')!);nonce=authorize.searchParams.get('nonce')!;
  const callback=await request('/api/identity/callback?code=FICTIONAL&state='+encodeURIComponent(authorize.searchParams.get('state')!));
  assert.equal(callback.headers.get('location'),'/access');
 }
 const client=createRegistryClient('/',request);
 await assert.rejects(client.profiles(),(e:any)=>e.code==='SESSION_REQUIRED');
 await login();assert.deepEqual((await client.profiles()).map(p=>p.id),[f.p]);
 const projection=await(await request('/api/identity/session')).json();assert.equal(projection.emailVerified,true);assert.equal(projection.financialAccess,false);
 checks.push('signed identity -> server cookie -> strict libpq -> owner profiles');
 const command=prepareDocumentWrite(makeBackup({theme:'light',budgetGroups:[],transactions:[],budgetPlans:[],contacts:[],loans:[],wallets:[]}),0,randomUUID());
 assert.deepEqual(await client.write(f.p,command),{revision:1,replayed:false});
 assert.deepEqual(await client.write(f.p,command),{revision:1,replayed:true});
 assert.deepEqual(await client.receipt(f.p,command.operationId),{revision:1});
 assert.equal(await client.receipt(f.p,randomUUID()),null);
 assert.equal((await client.read(f.p)).revision,1);checks.push('browser client save/read/idempotency through the complete local stack');
 await assert.rejects(client.read(f.q),(e:any)=>e.code==='RESOURCE_DENIED');
 const logout=await request('/api/identity/logout',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:''});assert.equal(logout.status,302);
 await assert.rejects(client.profiles(),(e:any)=>e.code==='SESSION_REQUIRED');checks.push('logout invalidates profile access');
 subject=f.run+'-B';cookies.clear();await login();assert.deepEqual((await client.profiles()).map(p=>p.id),[f.q]);
 await assert.rejects(client.read(f.p),(e:any)=>e.code==='RESOURCE_DENIED');checks.push('second user cannot read first user document');
 await assert.rejects(client.receipt(f.p,command.operationId),(e:any)=>e.code==='RESOURCE_DENIED');checks.push('receipts confirm committed writes and remain isolated by owner');
 await migrator(`UPDATE finanzas.app_user SET authorization_epoch=authorization_epoch+1 WHERE id='${f.b}';`);
 await assert.rejects(client.profiles(),(e:any)=>e.code==='SESSION_REQUIRED');checks.push('server-side revocation invalidates existing authenticated cookie');
 await mkdir('ci-artifacts/registry',{recursive:true});await writeFile('ci-artifacts/registry/full-stack.json',JSON.stringify({passed:true,checks,fixtureOnly:true,remoteOperations:0,financialAccess:false},null,2)+'\n');
 console.log(JSON.stringify({passed:true,checks}));
}finally{if(server)await new Promise<void>(r=>server!.close(()=>r()));await backend?.close();await lab.stop();}
