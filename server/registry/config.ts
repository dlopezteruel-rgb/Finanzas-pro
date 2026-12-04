import {readFileSync} from 'node:fs';
import {X509Certificate} from 'node:crypto';
import {localTestConnection} from '../neon/libpq';
import {strictRegistryPool} from './libpq';
import {registryWithTransport} from './service';

/** Local integration only. Accepts ONE runtime credential, never an owner or
 * migrator URI. A remote hostname or production mode cannot enable this path. */
export function configuredRegistry(env:Record<string,string|undefined>){
 if(!env.FINANZAS_REGISTRY_MODE)return undefined;
 try{
  if(env.FINANZAS_REGISTRY_MODE!=='local-test'||env.NODE_ENV==='production')throw Error();
  const uri=new URL(env.FINANZAS_REGISTRY_RUNTIME_URL??'');
  if(!['postgresql:','postgres:'].includes(uri.protocol)||!['127.0.0.1','localhost'].includes(uri.hostname)||uri.hash||uri.search||uri.pathname!=='/neondb'||decodeURIComponent(uri.username)!=='finanzas_runtime'||!uri.password)throw Error();
  const ca=env.FINANZAS_REGISTRY_CA_FILE!,executable=env.FINANZAS_REGISTRY_PSQL!;
  new X509Certificate(readFileSync(ca));
  const connection=localTestConnection({host:uri.hostname,port:uri.port?Number(uri.port):5432,user:'finanzas_runtime',database:'neondb',password:decodeURIComponent(uri.password)});
  const pool=strictRegistryPool(connection,ca,executable);
  return {...registryWithTransport(pool),close:()=>pool.end()};
 }catch{throw Error('REGISTRY_CONFIGURATION_REFUSED');}
}
