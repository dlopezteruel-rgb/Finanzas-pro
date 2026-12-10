import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegistryClient,prepareDocumentWrite} from '../src/app/registryClient';
import {createRegistrySync} from '../src/app/registrySync';
import {makeBackup} from '../src/utils/backup';
const values=new Map<string,string>(),store={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);},removeItem:(k:string)=>{values.delete(k);}};
const profile=randomUUID(),document=makeBackup({theme:'light',budgetGroups:[],transactions:[],budgetPlans:[],contacts:[],loans:[],wallets:[]});
let writes=0,mode='lost',receipt:any=null,uploadedOperation='';
const client=createRegistryClient('/',async(_url,options)=>{
 if(options?.method==='PUT'){assert.equal(_url,'/api/identity/registry/profiles/'+profile+'/document');writes++;uploadedOperation=JSON.parse(String(options.body)).operationId;if(mode==='lost')throw Error('connection lost');if(mode==='rejected')return Response.json({error:'REQUEST_REJECTED'},{status:403});if(mode==='conflict')return new Response('{}',{status:409});return Response.json({revision:1,replayed:false});}
 return Response.json({receipt:String(_url)==='/api/identity/registry/profiles/'+profile+'/operations/'+uploadedOperation?receipt:null});
});
const prepared=prepareDocumentWrite(document,0),sync=createRegistrySync(client,store);
await assert.rejects(sync.upload(profile,prepared),(e:any)=>e.code==='UNKNOWN_OUTCOME');
assert.equal(writes,1);assert.deepEqual(Object.keys(JSON.parse([...values.values()][0])).sort(),['expectedRevision','operationId']);
const reloaded=createRegistrySync(client,store);
await assert.rejects(reloaded.upload(profile,prepared));assert.equal(writes,1);
assert.equal(await reloaded.reconcile(profile),null);assert.ok(reloaded.pending(profile));
receipt={revision:2};await assert.rejects(reloaded.reconcile(profile));assert.ok(reloaded.pending(profile));
assert.equal(await client.receipt(profile,randomUUID()),null);assert.ok(reloaded.pending(profile));assert.equal(await client.receipt(randomUUID(),uploadedOperation),null);assert.ok(reloaded.pending(profile));
receipt={revision:1};assert.deepEqual(await reloaded.reconcile(profile),receipt);assert.equal(reloaded.pending(profile),null);assert.equal(writes,1);
mode='conflict';await assert.rejects(sync.upload(profile,prepared),(e:any)=>e.code==='CONFLICT');assert.equal(sync.pending(profile),null);
mode='rejected';await assert.rejects(sync.upload(profile,prepared),(e:any)=>e.code==='REQUEST_REJECTED');assert.equal(sync.pending(profile),null);
const broken=createRegistrySync(client,{...store,setItem:()=>{throw Error('disk full');}});const before=writes;await assert.rejects(broken.upload(profile,prepared));assert.equal(writes,before);
console.log(JSON.stringify({passed:true,checks:['lost response survives reload','no financial data persisted in pending marker','no duplicate upload','missing receipt stays pending','wrong receipt rejected','confirmed receipt clears pending','CAS conflict requires review','storage failure prevents upload']}));
