import type {RequestHandler} from 'express';
import {readAuthConfig} from './identity/config';
import {developmentIssuer} from './registry/activation';

type Environment=Record<string,string|undefined>;
/** A temporary HTTPS bridge to this Windows development server, never a
 * production deployment or a permission to provision database resources. */
export function readMobilePreview(env:Environment,now=Date.now()){
 if(!env.FINANZAS_MOBILE_PREVIEW)return null;
 try{
  const origin=env.FINANZAS_MOBILE_ORIGIN??'',url=new URL(origin),auth=readAuthConfig(env);
  const expiresAt=Date.parse(env.FINANZAS_MOBILE_EXPIRES_AT??'');
  if(env.FINANZAS_MOBILE_PREVIEW!=='true'||env.NODE_ENV!=='development'||env.PORT!=='3001'||
   env.APP_BASE_PATH&&env.APP_BASE_PATH!=='/'||!auth.ready||auth.issuer!==developmentIssuer||
   auth.origin!==origin||env.AUTH0_BASE_URL!==origin||origin!==url.origin||url.protocol!=='https:'||
   !/^[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com$/.test(url.hostname)||
   url.port||url.username||url.password||!Number.isFinite(expiresAt)||expiresAt<=now||expiresAt>now+12*60*60*1000||
   env.GEMINI_API_KEY||env.GOOGLE_API_KEY||env.FINANZAS_DEVELOPMENT_WITNESS==='true')throw Error();
  return Object.freeze({origin,hostname:url.hostname,expiresAt,port:3001,bind:'127.0.0.1' as const});
 }catch{throw Error('MOBILE_PREVIEW_CONFIGURATION_REFUSED');}
}
export type MobilePreview=NonNullable<ReturnType<typeof readMobilePreview>>;

/** Only the local tunnel may deliver the exact public HTTPS origin. Forwarded
 * identity is never used to bind a user or select a financial profile. */
export function mobilePreviewBoundary(config:MobilePreview,now=Date.now):RequestHandler{
 return (req,res,next)=>{
  res.set({'X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin'});
  if(now()>=config.expiresAt)return void res.status(410).send('La prueba temporal ha terminado.');
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'')||
   req.headers.host!==config.hostname||req.headers['x-forwarded-proto']!=='https'||
   req.headers['x-forwarded-host']&&req.headers['x-forwarded-host']!==config.hostname||req.headers.forwarded)
   return void res.status(421).send('Origen no permitido.');
  next();
 };
}
