import {randomBytes} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readMobilePreview} from '../server/mobilePreview';
import {requireStageBAuthorization} from '../server/neon/approval';
import {reviewedProfileActivation} from '../server/registry/activationApproval';

// Invoke only through the Windows launcher: it verifies both existing private
// files. No credentials, account tokens or private configuration are copied.
try{
 if(process.platform!=='win32'||process.env.FINANZAS_REGISTRY_MODE!=='neon-development')throw Error();
 let stageBClosed=false;
 try{requireStageBAuthorization();}catch(e){stageBClosed=(e as {code?:string}).code==='STAGE_B_NOT_AUTHORIZED';}
 if(!stageBClosed||reviewedProfileActivation()!==null)throw Error();
 Object.assign(process.env,{NODE_ENV:'development',PORT:'3001',APP_BASE_PATH:'/',FINANZAS_MOBILE_PREVIEW:'true',
  AUTH0_BASE_URL:process.env.FINANZAS_MOBILE_ORIGIN,AUTH0_SESSION_SECRET:randomBytes(32).toString('hex'),
  GEMINI_API_KEY:'',GOOGLE_API_KEY:'',FINANZAS_DEVELOPMENT_WITNESS:''});
 const config=readMobilePreview(process.env)!;
 if(!existsSync(new URL('../dist/index.html',import.meta.url)))throw Error();
 if(process.argv.includes('--check-only'))console.log(JSON.stringify({ready:true,origin:config.origin,expiresAt:new Date(config.expiresAt).toISOString(),stageB:'closed',profileActivation:'closed',paidAssistant:false}));
 else await import('../server');
}catch{
 console.error('MOBILE_PREVIEW_START_REFUSED');process.exitCode=1;
}
