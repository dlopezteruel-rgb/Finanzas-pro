import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {request as httpRequest} from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {readMobilePreview,mobilePreviewBoundary} from './mobilePreview';
import {readAuthConfig} from './identity/config';
import {createIdentityRouter} from './identity/router';
import {developmentIssuer} from './registry/activation';
import type {RegistryBackend} from './registry/service';

const origin='https://fictional-mobile-preview.trycloudflare.com';
const environment=()=>({NODE_ENV:'development',PORT:'3001',FINANZAS_MOBILE_PREVIEW:'true',FINANZAS_MOBILE_ORIGIN:origin,
 FINANZAS_MOBILE_EXPIRES_AT:new Date(Date.now()+3600000).toISOString(),AUTH0_ENABLED:'true',AUTH0_DEVELOPMENT_APPROVED:'true',
 AUTH0_BASE_URL:origin,AUTH0_ISSUER_BASE_URL:developmentIssuer,AUTH0_CLIENT_ID:'FICTIONAL_CLIENT_ID',
 AUTH0_CLIENT_SECRET:'FICTIONAL_SECRET_NOT_DEPLOYABLE',AUTH0_SESSION_SECRET:'a'.repeat(64),AUTH0_EMAIL_CONNECTION:'fixture-email'});

test('mobile preview is opt-in and accepts a bounded exact HTTPS origin',()=>{
 assert.equal(readMobilePreview({}),null);
 const c=readMobilePreview(environment())!;
 assert.equal(c.origin,origin);assert.equal(c.bind,'127.0.0.1');assert.equal(c.port,3001);assert.equal(Object.isFrozen(c),true);
});
for(const [name,overrides] of Object.entries({production:{NODE_ENV:'production'},port:{PORT:'3000'},flag:{FINANZAS_MOBILE_PREVIEW:'false'},
 noApproval:{AUTH0_DEVELOPMENT_APPROVED:''},witness:{FINANZAS_DEVELOPMENT_WITNESS:'true'},gemini:{GEMINI_API_KEY:'FICTIONAL'},google:{GOOGLE_API_KEY:'FICTIONAL'},
 originMismatch:{AUTH0_BASE_URL:'https://other.trycloudflare.com'},foreignIssuer:{AUTH0_ISSUER_BASE_URL:'https://other.invalid/'},
 arbitraryHost:{FINANZAS_MOBILE_ORIGIN:'https://example.com',AUTH0_BASE_URL:'https://example.com'},
 suffixAttack:{FINANZAS_MOBILE_ORIGIN:origin+'.evil.invalid',AUTH0_BASE_URL:origin+'.evil.invalid'},
 wildcard:{FINANZAS_MOBILE_ORIGIN:'https://*.trycloudflare.com',AUTH0_BASE_URL:'https://*.trycloudflare.com'},
 path:{FINANZAS_MOBILE_ORIGIN:origin+'/path',AUTH0_BASE_URL:origin+'/path'},basePath:{APP_BASE_PATH:'/other'},
 expired:{FINANZAS_MOBILE_EXPIRES_AT:'2000-01-01T00:00:00.000Z'},unbounded:{FINANZAS_MOBILE_EXPIRES_AT:'9999-01-01T00:00:00.000Z'}})){
 test('mobile preview fails closed: '+name,()=>assert.throws(()=>readMobilePreview({...environment(),...overrides}),/MOBILE_PREVIEW_CONFIGURATION_REFUSED/));
}

test('HTTPS proxy: exact host, secure PKCE session, registry, logout, spoofing and expiry',async t=>{
 const env=environment(),config=readMobilePreview(env)!,{privateKey,publicKey}=await generateKeyPair('RS256');
 const jwk={...await exportJWK(publicKey),kid:'mobile-fixture',alg:'RS256',use:'sig'};
 let authorization:URLSearchParams,now=Date.now(),profileReads=0;
 const issuer=developmentIssuer,profileId=randomUUID(),userId=randomUUID();
 const backend:RegistryBackend={sessionBinding:async()=>({userId,authorizationEpoch:1}),
  profiles:async()=>{profileReads++;return [{id:profileId,label:'Fictional mobile test',revision:1}];},
  receipt:async()=>null,read:async()=>({revision:1,document:null}),write:async()=>({revision:2,replayed:false})};
 const transport:typeof fetch=async(input,init)=>{
  const url=String(input);
  if(url===issuer+'.well-known/openid-configuration')return Response.json({issuer,authorization_endpoint:issuer+'authorize',token_endpoint:issuer+'oauth/token',jwks_uri:issuer+'jwks',end_session_endpoint:issuer+'oidc/logout',id_token_signing_alg_values_supported:['RS256'],response_types_supported:['code'],subject_types_supported:['public'],token_endpoint_auth_methods_supported:['client_secret_basic'],code_challenge_methods_supported:['S256']});
  if(url===issuer+'jwks')return Response.json({keys:[jwk]});
  if(url===issuer+'oauth/token'){
   const body=new URLSearchParams(init?.body as string);assert.equal(body.get('redirect_uri'),origin+'/api/identity/callback');
   assert.equal(createHash('sha256').update(body.get('code_verifier')!).digest('base64url'),authorization.get('code_challenge'));
   const seconds=Math.floor(Date.now()/1000);
   const id=await new SignJWT({nonce:authorization.get('nonce'),email_verified:true,auth_time:seconds}).setProtectedHeader({alg:'RS256',kid:'mobile-fixture'}).setIssuer(issuer).setAudience(env.AUTH0_CLIENT_ID).setSubject('auth0|fictional-mobile').setIssuedAt(seconds).setExpirationTime(seconds+600).sign(privateKey);
   return Response.json({token_type:'Bearer',access_token:'FICTIONAL_UNUSED',id_token:id,expires_in:600});
  }
  throw Error('Unexpected provider request');
 };
 const app=express();app.set('trust proxy','loopback');app.use(mobilePreviewBoundary(config,()=>now));
 app.use(createIdentityRouter(readAuthConfig(env),transport,backend));app.get('/',(req,res)=>res.json({secure:req.secure}));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise<void>(r=>server.close(()=>r())));
 const local='http://127.0.0.1:'+(server.address() as any).port,jar=new Map<string,string>();
 const request=async(route:string,init:RequestInit={})=>{
  const headers=new Headers({host:config.hostname,'x-forwarded-proto':'https',cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')});
  new Headers(init.headers).forEach((value,key)=>headers.set(key,value));
  const r=await new Promise<Response>((resolve,reject)=>{
   const req=httpRequest(local+route,{method:init.method,headers:Object.fromEntries(headers)},res=>{
    const chunks:Buffer[]=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);res.on('end',()=>{
     const responseHeaders=new Headers();for(let i=0;i<res.rawHeaders.length;i+=2)responseHeaders.append(res.rawHeaders[i],res.rawHeaders[i+1]);
     resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:responseHeaders}));
    });
   });req.on('error',reject);req.end(init.body);
  });
  for(const cookie of r.headers.getSetCookie()){const pair=cookie.split(';')[0],at=pair.indexOf('=');if(/Max-Age=0/.test(cookie)||!pair.slice(at+1))jar.delete(pair.slice(0,at));else jar.set(pair.slice(0,at),pair.slice(at+1));}
  return r;
 };
 assert.equal((await(await request('/')).json()).secure,true);
 const spoofedHeaders:Record<string,string>[]=[{host:'evil.invalid'},{'x-forwarded-proto':'http'},{'x-forwarded-proto':'https, http'},{'x-forwarded-host':'evil.invalid'},{forwarded:'host=evil.invalid;proto=https'}];
 for(const headers of spoofedHeaders)assert.equal((await request('/',{headers})).status,421);
 assert.equal((await request('/api/identity/registry/profiles')).status,401);assert.equal(profileReads,0);
 const post=(route:string,requestOrigin=origin)=>request(route,{method:'POST',headers:{origin:requestOrigin,'content-type':'application/x-www-form-urlencoded'},body:'method=email'});
 assert.equal((await post('/api/identity/login','https://evil.invalid')).status,403);
 const login=await post('/api/identity/login');assert.equal(login.status,302);
 authorization=new URL(login.headers.get('location')!).searchParams;
 assert.equal(authorization.get('redirect_uri'),origin+'/api/identity/callback');assert.equal(authorization.get('code_challenge_method'),'S256');
 const callback=await request('/api/identity/callback?code=FICTIONAL&state='+encodeURIComponent(authorization.get('state')!));
 assert.equal(callback.headers.get('location'),'/access');
 const cookie=callback.headers.getSetCookie().find(c=>c.startsWith('__Host-finanzasAuth='));assert.ok(cookie);
 for(const attribute of ['Secure','HttpOnly','Path=/','SameSite=Lax'])assert.ok(cookie.includes(attribute),attribute);
 assert.equal(/Domain=/i.test(cookie),false);
 assert.equal((await(await request('/api/identity/session')).json()).status,'authenticated');
 assert.equal((await request('/api/identity/registry/profiles')).status,200);assert.equal(profileReads,1);
 const logout=await post('/api/identity/logout');assert.equal(logout.status,302);
 const logoutURL=new URL(logout.headers.get('location')!);assert.equal(logoutURL.origin,new URL(issuer).origin);
 assert.equal(logoutURL.searchParams.get('returnTo')??logoutURL.searchParams.get('post_logout_redirect_uri'),origin+'/access');
 assert.equal((await request('/api/identity/registry/profiles')).status,401);assert.equal(profileReads,1);
 now=config.expiresAt;assert.equal((await request('/')).status,410);
});
