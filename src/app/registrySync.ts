import {createRegistryClient,prepareDocumentWrite,RegistryClientFailure,type PreparedDocumentWrite} from './registryClient';

export interface PendingSync {operationId:string;expectedRevision:number}
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
/** Only operation identifiers persist here. Financial snapshots stay in memory.
 * An ambiguous write is reconciled by receipt, never automatically repeated. */
export function createRegistrySync(client:ReturnType<typeof createRegistryClient>,store:Store){
 const key=(profile:string)=>'finanzas:pending-sync:v1:'+profile;
 function pending(profile:string):PendingSync|null{
  const raw=store.getItem(key(profile));if(raw===null)return null;
  const value=JSON.parse(raw);
  if(!value||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.operationId)||!Number.isSafeInteger(value.expectedRevision)||value.expectedRevision<0)throw Error('PENDING_SYNC_INVALID');
  return {operationId:value.operationId,expectedRevision:value.expectedRevision};
 }
 return {
  pending,
  async upload(profile:string,prepared:PreparedDocumentWrite){
   if(pending(profile))throw new RegistryClientFailure('UNKNOWN_OUTCOME');
   const command=prepareDocumentWrite(prepared.document,prepared.expectedRevision,prepared.operationId);
   const marker=JSON.stringify({operationId:command.operationId,expectedRevision:command.expectedRevision});
   const clear=()=>{if(store.getItem(key(profile))===marker)store.removeItem(key(profile));};
   store.setItem(key(profile),marker);
   if(store.getItem(key(profile))!==marker)throw Error('PENDING_SYNC_UNAVAILABLE');
   try{const result=await client.write(profile,command);clear();return result;}
   catch(error){
    if(error instanceof RegistryClientFailure&&['INVALID_REQUEST','SESSION_REQUIRED','UNPROVISIONED','RESOURCE_DENIED','REQUEST_REJECTED','CONFLICT'].includes(error.code))clear();
    throw error;
   }
  },
  async reconcile(profile:string){
   const marker=pending(profile);if(!marker)return null;
   const result=await client.receipt(profile,marker.operationId);
   if(result){if(result.revision!==marker.expectedRevision+1)throw Error('RECEIPT_MISMATCH');if(pending(profile)?.operationId===marker.operationId)store.removeItem(key(profile));}
   return result;
  }
 };
}
