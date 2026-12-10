import {createServer,connect} from 'node:net';
import {createHmac,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {developmentIssuer,type VerifiedDevelopmentIdentity} from '../registry/activation';

export interface WitnessSession extends VerifiedDevelopmentIdentity {sessionReference:string;lastPresentedAtMs?:number}
export interface IdentityObserver {verified(session:WitnessSession):void; revoked(reference:string):void}
const domain='finanzas-development-identity-witness-v1\n';
export const developmentWitnessPipe='\\\\.\\pipe\\finanzas-pro-development-activation';
export const identityFingerprint=(s:VerifiedDevelopmentIdentity)=>createHash('sha256').update(s.issuer+'\n'+s.subject).digest('hex');
const mac=(secret:string,value:string)=>createHmac('sha256',secret).update(domain+value).digest('hex');

/** Local operator channel only. It never accepts identity claims from a request,
 * exposes tokens, provisions users, or opens the administrative database gate. */
export async function startDevelopmentWitness(endpoint:string,secret:string){
 if(!/^[a-f0-9]{64,128}$/i.test(secret))throw Error('WITNESS_CONFIGURATION');
 const sessions=new Map<string,WitnessSession>();
 const revoked=new Map<string,number>();
 const observer:IdentityObserver={
  verified(s){for(const [id,until] of revoked)if(until<=Date.now())revoked.delete(id);
   if(revoked.has(s.sessionReference)||s.issuer!==developmentIssuer||!s.emailVerified||s.expiresAtMs<=Date.now())return;
   sessions.delete(s.sessionReference);sessions.set(s.sessionReference,Object.freeze({...s,lastPresentedAtMs:Date.now()}));
   while(sessions.size>32)sessions.delete(sessions.keys().next().value!);},
  revoked(reference){revoked.set(reference,sessions.get(reference)?.expiresAtMs??Date.now()+900000);sessions.delete(reference);}
 };
 const server=createServer(socket=>{
  let input='';socket.setTimeout(3000,()=>socket.destroy());socket.on('error',()=>{});
  socket.on('data',chunk=>{input+=chunk;if(input.length>2048){socket.destroy();return;}if(!input.includes('\n'))return;
   try{
    const request=JSON.parse(input);if(!/^[a-f0-9]{64}$/.test(request.challenge)||!/^[a-f0-9]{64}$/.test(request.fingerprint)||!/^[a-f0-9]{64}$/.test(request.proof))throw Error();
    const requestBody=JSON.stringify({challenge:request.challenge,fingerprint:request.fingerprint,reference:request.reference});
    if(!timingSafeEqual(Buffer.from(request.proof,'hex'),Buffer.from(mac(secret,requestBody),'hex')))throw Error();
    for(const [id,s] of sessions)if(s.expiresAtMs<=Date.now())sessions.delete(id);
    const candidates=[...sessions.values()].filter(s=>Date.now()-s.lastPresentedAtMs!<=60000&&identityFingerprint(s)===request.fingerprint&&(!request.reference||s.sessionReference===request.reference));
    const session=candidates.at(-1)??null;
    const payload=JSON.stringify({challenge:request.challenge,observedAt:Date.now(),session});
    socket.end(JSON.stringify({payload,mac:mac(secret,payload)})+'\n');
   }catch{socket.destroy();}
  });
 });
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(endpoint,()=>{server.off('error',reject);resolve();});});
 return {observer,close:()=>new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}

/** Challenge/response from the live server; saved or client-supplied JSON is not
 * a verified session. A second call immediately before mutation detects logout. */
export async function readDevelopmentWitness(endpoint:string,secret:string,fingerprint:string,reference?:string):Promise<WitnessSession>{
 const challenge=randomBytes(32).toString('hex');
 const raw=await new Promise<string>((resolve,reject)=>{
  const socket=connect(endpoint);let data='';const fail=()=>{socket.destroy();reject(Error('LIVE_IDENTITY_UNAVAILABLE'));};
  socket.setTimeout(3000,fail);socket.on('error',fail);socket.on('connect',()=>{const body={challenge,fingerprint,reference};socket.write(JSON.stringify({...body,proof:mac(secret,JSON.stringify(body))})+'\n');});
  socket.on('data',c=>{data+=c;if(data.length>8192)fail();});socket.on('end',()=>resolve(data));
 });
 try{
  const message=JSON.parse(raw),expected=mac(secret,message.payload);
  if(typeof message.mac!=='string'||!/^[a-f0-9]{64}$/.test(message.mac)||!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(message.mac,'hex')))throw Error();
  const p=JSON.parse(message.payload),s=p.session;
  if(p.challenge!==challenge||!Number.isSafeInteger(p.observedAt)||p.observedAt>Date.now()||Date.now()-p.observedAt>5000||!s||s.issuer!==developmentIssuer||s.emailVerified!==true||!Number.isSafeInteger(s.lastPresentedAtMs)||s.lastPresentedAtMs>Date.now()||Date.now()-s.lastPresentedAtMs>60000||!Number.isSafeInteger(s.expiresAtMs)||s.expiresAtMs<=Date.now()||identityFingerprint(s)!==fingerprint||typeof s.sessionReference!=='string'||reference&&s.sessionReference!==reference)throw Error();
  return Object.freeze(s);
 }catch{throw Error('LIVE_IDENTITY_REFUSED');}
}
