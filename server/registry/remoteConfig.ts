import {readFileSync} from 'node:fs';
import {X509Certificate} from 'node:crypto';
import {developmentRuntimeLease} from '../neon/libpq';
import {strictRegistryPool} from './libpq';
import {registryWithTransport} from './service';
import {configuredRegistry} from './config';
import {developmentIssuer} from './activation';
import {readMobilePreview} from '../mobilePreview';

/** Local development server -> approved Neon development branch. Production
 * and arbitrary remote targets remain refused; there is one runtime secret. */
export async function configuredApplicationRegistry(env:Record<string,string|undefined>){
 if(env.FINANZAS_REGISTRY_MODE!=='neon-development')return configuredRegistry(env);
 try{
  const preview=readMobilePreview(env);
  if(env.NODE_ENV==='production'||env.AUTH0_ENABLED!=='true'||env.AUTH0_DEVELOPMENT_APPROVED!=='true'||env.AUTH0_ISSUER_BASE_URL?.replace(/\/$/,'')!==developmentIssuer.slice(0,-1)||(!preview&&env.AUTH0_BASE_URL!=='http://localhost:3000'))throw Error();
  const ca=env.FINANZAS_REGISTRY_CA_FILE!,executable=env.FINANZAS_REGISTRY_PSQL!;
  new X509Certificate(readFileSync(ca));
  const lease=await developmentRuntimeLease(env.FINANZAS_REGISTRY_RUNTIME_URL??'',{cliFile:env.FINANZAS_NEON_CLI!,profile:env.FINANZAS_NEON_PROFILE!});
  const pool=strictRegistryPool(lease.connection,ca,executable,lease.refresh);
  return {...registryWithTransport(pool),close:()=>pool.end()};
 }catch{throw Error('REGISTRY_CONFIGURATION_REFUSED');}
}
