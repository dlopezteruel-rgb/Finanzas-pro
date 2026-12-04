import {NeonFailure,type ReviewedTarget} from './approval';

/** Owner-approved development runtime only. This does not open administrative stage B. */
export const runtimeTarget:Readonly<ReviewedTarget>=Object.freeze({
 projectId:'gentle-sea-32953783',branchId:'br-floral-firefly-bhltjf40',branchName:'development',
 endpointId:'ep-damp-queen-bhfd9dyw',directHost:'ep-damp-queen-bhfd9dyw.c-10.eu-central-1.aws.neon.tech',
 pooledHost:'ep-damp-queen-bhfd9dyw-pooler.c-10.eu-central-1.aws.neon.tech',database:'neondb',region:'aws-eu-central-1'
});

export function inspectRuntimeUri(value:string){
 try{
  const u=new URL(value);
  if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!==runtimeTarget.pooledHost||u.hash||u.pathname!=='/neondb'||u.port&&u.port!=='5432'||decodeURIComponent(u.username)!=='finanzas_runtime'||!u.password)throw Error();
  if(u.searchParams.getAll('sslmode').length!==1||!['require','verify-full'].includes(u.searchParams.get('sslmode')!)||u.searchParams.getAll('channel_binding').length!==1||u.searchParams.get('channel_binding')!=='require')throw Error();
  for(const [key] of u.searchParams)if(!['sslmode','channel_binding'].includes(key))throw Error();
  return Object.freeze({host:runtimeTarget.pooledHost,port:5432,user:'finanzas_runtime',database:'neondb' as const,password:decodeURIComponent(u.password)});
 }catch{throw new NeonFailure('CONFIGURATION');}
}
