import express,{type Request} from 'express';
import {RegistryFailure,type RegistryBackend,type RegistrySession} from './service';
import {MAX_BACKUP_BYTES} from '../../src/utils/backup';
/** resolveSession must read verified server session state, never request JSON/headers. */
export function createRegistryRouter(backend:RegistryBackend|undefined,origin:string,resolveSession:(req:Request)=>RegistrySession|'unprovisioned'|null){
 const router=express.Router();
 router.use((_req,res,next)=>{res.set({'Cache-Control':'no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff'});next();});
 router.use((req,res,next)=>{
  if(!backend)return res.status(503).json({error:'REGISTRY_UNAVAILABLE'});
  const session=resolveSession(req);if(!session)return res.status(401).json({error:'SESSION_REQUIRED'});
  if(session==='unprovisioned')return res.status(403).json({error:'UNPROVISIONED'});
  res.locals.registrySession=session;
  if(req.method!=='GET'&&(req.headers.origin!==origin||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return res.status(403).json({error:'REQUEST_REJECTED'});
  next();
 });
 router.get('/profiles',async(_req,res,next)=>{try{res.json({profiles:await backend!.profiles(res.locals.registrySession),financialAccess:false});}catch(e){next(e);}});
 router.get('/profiles/:id/operations/:operationId',async(req,res,next)=>{try{res.json({receipt:await backend!.receipt(res.locals.registrySession,req.params.id as string,req.params.operationId as string)});}catch(e){next(e);}});
 router.get('/profiles/:id/document',async(req,res,next)=>{try{res.json(await backend!.read(res.locals.registrySession,req.params.id as string));}catch(e){next(e);}});
 router.put('/profiles/:id/document',(req,res,next)=>{if(!req.is('application/json'))return res.status(415).json({error:'INVALID_REQUEST'});next();},express.json({limit:MAX_BACKUP_BYTES+65536,strict:true}),async(req,res,next)=>{try{res.json(await backend!.write(res.locals.registrySession,req.params.id as string,req.body));}catch(e){next(e);}});
 router.use((error:unknown,_req:Request,res:express.Response,_next:express.NextFunction)=>{
  const code=error instanceof RegistryFailure?error.code:'UNAVAILABLE';const status={INVALID_REQUEST:400,SESSION_REQUIRED:401,UNPROVISIONED:403,RESOURCE_DENIED:404,CONFLICT:409,UNAVAILABLE:503}[code];
  if((error as any)?.type==='entity.parse.failed'||(error as any)?.type==='entity.too.large')return res.status(400).json({error:'INVALID_REQUEST'});
  res.status(status).json({error:code});
 });return router;
}
