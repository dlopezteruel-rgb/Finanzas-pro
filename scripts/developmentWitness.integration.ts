import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {startDevelopmentWitness,readDevelopmentWitness,identityFingerprint} from '../server/identity/developmentWitness';
import {developmentIssuer} from '../server/registry/activation';
const endpoint=process.platform==='win32'?'\\\\.\\pipe\\finanzas-witness-test-'+randomUUID():path.join(tmpdir(),'finanzas-'+randomUUID()+'.sock');
const secret='a'.repeat(64),witness=await startDevelopmentWitness(endpoint,secret);
const session={issuer:developmentIssuer,subject:'auth0|FICTIONAL_WITNESS',emailVerified:true,expiresAtMs:Date.now()+120000,sessionReference:randomUUID()},fingerprint=identityFingerprint(session);
try{
 await assert.rejects(readDevelopmentWitness(endpoint,secret,fingerprint),/LIVE_IDENTITY_REFUSED/);
 witness.observer.verified({...session,emailVerified:false});
 await assert.rejects(readDevelopmentWitness(endpoint,secret,fingerprint),/LIVE_IDENTITY_REFUSED/);
 witness.observer.verified(session);
 const observed=await readDevelopmentWitness(endpoint,secret,fingerprint);assert.deepEqual({...observed,lastPresentedAtMs:undefined},{...session,lastPresentedAtMs:undefined});assert.ok(observed.lastPresentedAtMs!<=Date.now());
 await assert.rejects(readDevelopmentWitness(endpoint,'b'.repeat(64),fingerprint),/LIVE_IDENTITY_REFUSED/);
 await assert.rejects(readDevelopmentWitness(endpoint,secret,'0'.repeat(64)),/LIVE_IDENTITY_REFUSED/);
 await assert.rejects(readDevelopmentWitness(endpoint,secret,fingerprint,randomUUID()),/LIVE_IDENTITY_REFUSED/);
 const originalNow=Date.now,staleAt=Date.now()+61000;Date.now=()=>staleAt;
 try{await assert.rejects(readDevelopmentWitness(endpoint,secret,fingerprint),/LIVE_IDENTITY_REFUSED/);}finally{Date.now=originalNow;}
 assert.deepEqual((await readDevelopmentWitness(endpoint,secret,fingerprint)).lastPresentedAtMs,observed.lastPresentedAtMs);
 witness.observer.revoked(session.sessionReference);
 witness.observer.verified(session);
 await assert.rejects(readDevelopmentWitness(endpoint,secret,fingerprint),/LIVE_IDENTITY_REFUSED/);
 witness.observer.verified({...session,sessionReference:randomUUID(),expiresAtMs:Date.now()-1});
 await assert.rejects(readDevelopmentWitness(endpoint,secret,fingerprint),/LIVE_IDENTITY_REFUSED/);
 console.log(JSON.stringify({passed:true,checks:10,credentials:'fictional-only',remoteOperations:0}));
}finally{await witness.close();}
