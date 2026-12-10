import assert from 'node:assert/strict';
import express from 'express';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createIdentityRouter} from '../server/identity/router';
import {readAuthConfig} from '../server/identity/config';
import type {RegistryBackend} from '../server/registry/service';
const issuer='https://identity-fixture.invalid/',clientID='FICTIONAL_CLIENT_ID',userId=randomUUID();
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'fixture-key',use:'sig',alg:'RS256'};
const bindings=new Map([['fictional-user',userId]]);
let nonce='',subject='fictional-user',calls=0;const checks:string[]=[];
const json=(value:unknown)=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
const transport:typeof fetch=async(input)=>{
 const url=String(input);assert.ok(url.startsWith(issuer));
 if(url===issuer+'.well-known/openid-configuration')return json({issuer,authorization_endpoint:issuer+'authorize',token_endpoint:issuer+'token',jwks_uri:issuer+'jwks',end_session_endpoint:issuer+'logout',response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],token_endpoint_auth_methods_supported:['client_secret_basic'],code_challenge_methods_supported:['S256']});
 if(url===issuer+'jwks')return json({keys:[jwk]});
 if(url===issuer+'token'){
  const now=Math.floor(Date.now()/1000),encode=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString('base64url');
  const body=encode({alg:'RS256',kid:'fixture-key'})+'.'+encode({iss:issuer,aud:clientID,sub:subject,nonce,iat:now,exp:now+900,auth_time:now,email_verified:true});
  return json({access_token:'FICTIONAL_UNUSED',token_type:'Bearer',expires_in:900,id_token:body+'.'+sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')});
 }throw Error('UNEXPECTED_FIXTURE_URL');
};
const backend:RegistryBackend={
 sessionBinding:async i=>{assert.equal(i.issuer,issuer);const bound=bindings.get(i.subject);return bound?{userId:bound,authorizationEpoch:7}:null;},
 profiles:async s=>{calls++;assert.equal(s.subject,subject);assert.equal(s.userId,bindings.get(s.subject));assert.equal(s.authorizationEpoch,7);assert.ok(s.expiresAtMs>Date.now());return [{id:randomUUID(),label:'FICTITIOUS',revision:0}];},
 receipt:async()=>null,read:async()=>({revision:0,document:null}),write:async()=>({revision:1,replayed:false})
};
const app=express(),server=await new Promise<ReturnType<typeof app.listen>>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));}),origin='http://127.0.0.1:'+(server.address()as any).port;
const witnessed:any[]=[],revoked:string[]=[];
app.use(createIdentityRouter(readAuthConfig({AUTH0_ENABLED:'true',AUTH0_DEVELOPMENT_APPROVED:'true',AUTH0_BASE_URL:origin,AUTH0_ISSUER_BASE_URL:issuer,AUTH0_CLIENT_ID:clientID,AUTH0_CLIENT_SECRET:'FICTIONAL_SECRET_ONLY',AUTH0_SESSION_SECRET:'a'.repeat(64),AUTH0_EMAIL_CONNECTION:'fixture-email'}),transport,backend,{verified:s=>{witnessed.push(s);},revoked:r=>{revoked.push(r);}}));
const cookies=new Map<string,string>();
async function request(path:string,options:RequestInit={}){
 const headers=new Headers(options.headers);headers.set('cookie',[...cookies].map(([k,v])=>k+'='+v).join('; '));
 const r=await fetch(origin+path,{...options,headers,redirect:'manual'});
 for(const cookie of r.headers.getSetCookie()){const pair=cookie.split(';')[0],at=pair.indexOf('=');if(/Max-Age=0/.test(cookie)||!pair.slice(at+1))cookies.delete(pair.slice(0,at));else cookies.set(pair.slice(0,at),pair.slice(at+1));}return r;
}
async function login(){
 const redirect=await request('/api/identity/login',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:'method=email'});
 assert.equal(redirect.status,302);const authorize=new URL(redirect.headers.get('location')!);nonce=authorize.searchParams.get('nonce')!;assert.ok(nonce);
 const callback=await request('/api/identity/callback?code=FICTIONAL_CODE&state='+encodeURIComponent(authorize.searchParams.get('state')!));
 assert.ok([302,303].includes(callback.status));assert.equal(callback.headers.get('location')?.includes('authError'),false);
}
try{
 assert.equal((await request('/api/identity/registry/profiles',{headers:{'x-user-id':userId}})).status,401);assert.equal(calls,0);checks.push('browser-supplied actor cannot authenticate');
 await login();
 assert.equal(witnessed.length,0); // Callback is not evidence that the browser presented its session cookie.
 const session=await(await request('/api/identity/session')).json();assert.equal(session.status,'authenticated');assert.equal(session.financialAccess,false);
 assert.equal(witnessed.at(-1).subject,subject);assert.equal(witnessed.at(-1).sessionReference,session.session.sessionReference);assert.equal(witnessed.at(-1).emailVerified,true);
 const r=await request('/api/identity/registry/profiles');assert.equal(r.status,200);assert.equal(calls,1);assert.equal(r.headers.get('cache-control'),'no-store');checks.push('signed OIDC callback binds internal user and epoch to server cookie');
 const cookie=[...cookies.entries()].find(([k])=>k==='finanzasAuth');assert.ok(cookie);const original=cookie[1];cookies.set(cookie[0],original.slice(0,-5)+'XXXXX');
 assert.equal((await request('/api/identity/registry/profiles')).status,401);assert.equal(calls,1);checks.push('tampered session cookie rejected before registry');
 cookies.clear();subject='unprovisioned-user';await login();const unprovisioned=await request('/api/identity/registry/profiles');assert.equal(unprovisioned.status,403);assert.equal((await unprovisioned.json()).error,'UNPROVISIONED');assert.equal(calls,1);checks.push('authenticated but unprovisioned subject is distinguished from a missing session');
 bindings.set('unprovisioned-user',randomUUID());assert.equal((await request('/api/identity/registry/profiles')).status,403);assert.equal(calls,1);await login();assert.equal((await request('/api/identity/registry/profiles')).status,200);assert.equal(calls,2);checks.push('activation after login requires a fresh verified session before profile access');
 cookies.clear();subject='third-unprovisioned-user';await login();assert.equal((await request('/api/identity/registry/profiles')).status,403);assert.equal(calls,2);checks.push('activating one identity does not bind a third identity');
 await request('/api/identity/session');
 const lastReference=witnessed.at(-1).sessionReference;
 const logout=await request('/api/identity/logout',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:''});assert.equal(logout.status,302);assert.ok(revoked.includes(lastReference));
 assert.equal((await(await request('/api/identity/session')).json()).status,'signed-out');checks.push('local operator witness observes only verified server identity and revokes on logout');
 await mkdir('ci-artifacts/registry',{recursive:true});await writeFile('ci-artifacts/registry/identity-integration.json',JSON.stringify({passed:true,checks,fixtureProvider:true,realAuth0SessionTested:false},null,2)+'\n');console.log(JSON.stringify({passed:true,checks}));
}finally{await new Promise<void>(r=>server.close(()=>r()));}
