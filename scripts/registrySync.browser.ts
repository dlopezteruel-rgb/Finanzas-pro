import assert from 'node:assert/strict';
import express from 'express';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright-core';
import {DATA_KEY,makeBackup} from '../src/utils/backup';
import {visualFixture} from './visualFixture';
import {readFile} from 'node:fs/promises';
const app=express(),dist=path.resolve('dist');app.use(express.static(dist));app.get('*',(_q,r)=>r.sendFile(path.join(dist,'index.html')));
const server=await new Promise<ReturnType<express.Express['listen']>>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
const origin='http://127.0.0.1:'+(server.address()as any).port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
let releaseHeld=()=>{};
try{
 for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),profile=randomUUID();
  const pilotCopy=makeBackup(visualFixture('light'));
  const backup=makeBackup({
   ...pilotCopy,
   transactions:[...pilotCopy.transactions,{...pilotCopy.transactions[0],id:randomUUID(),description:'Movimiento local de prueba'}],
   wallets:[...pilotCopy.wallets,{...pilotCopy.wallets[0],id:'local-only',name:'CARTERA LOCAL DE PRUEBA'}],
  });
  let writes=0,revision=0,operation='';let uploaded:typeof backup|null=null,profileFailure:{status:number;code:string}|null=null;
  let holdNext=false,documentDenied=false,readOnly=false,heldStarted=()=>{},heldFinished=()=>{};
  await context.addInitScript(({key,value})=>{if(localStorage.getItem(key)===null)localStorage.setItem(key,value);},{key:DATA_KEY,value:JSON.stringify(backup)});
  await context.addInitScript(()=>{const original=window.fetch;window.fetch=(input,init)=>original(input,(window as any).__ignoreProfileAbort&&String(input).endsWith('/registry/profiles')?{...init,signal:undefined}:init);});
  await context.route('**/api/identity/registry/**',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.pathname.endsWith('/profiles')&&holdNext){holdNext=false;heldStarted();await new Promise<void>(resolve=>{releaseHeld=resolve;});try{await route.fulfill({json:{profiles:[{id:profile,label:'Respuesta antigua',revision:0}],financialAccess:false}});}catch{}finally{heldFinished();}return;}
   if(url.pathname.endsWith('/profiles')&&profileFailure){await route.fulfill({status:profileFailure.status,json:{error:profileFailure.code}});return;}
   if(documentDenied&&url.pathname.endsWith('/document')){await route.fulfill({status:404,json:{error:'RESOURCE_DENIED'}});return;}
   if(request.method()==='PUT'){assert.equal(url.pathname,'/api/identity/registry/profiles/'+profile+'/document');writes++;const body=request.postDataJSON();operation=body.operationId;assert.equal(body.expectedRevision,0);const {exportedAt:sentTime,...sent}=body.document,{exportedAt:fixtureTime,...expected}=backup;assert.deepEqual(sent,expected);assert.ok(Date.parse(sentTime));uploaded=body.document;revision=1;await route.abort('failed');return;}
   const listing=url.pathname.endsWith('/profiles');
   const body=listing?{profiles:[{id:profile,label:'Perfil de prueba',revision}],financialAccess:false}:url.pathname.includes('/operations/')?{receipt:url.pathname==='/api/identity/registry/profiles/'+profile+'/operations/'+operation?{revision:1}:null}:{revision,document:uploaded};
   await route.fulfill({json:body,headers:listing&&readOnly?{'X-Finanzas-Registry-Mode':'read-only'}:{}});
  });
  await context.route('**/api/identity/session',route=>route.fulfill({json:{status:'authenticated',financialAccess:false,emailVerified:true,methods:{email:true,google:false,apple:false},session:{identity:{applicationSubject:null,issuer:'https://fixture.invalid/',providerSubject:'auth0|fixture',method:'unknown'},sessionReference:'fixture-session',issuedAtMs:Date.now()-10000,authenticatedAtMs:Date.now()-10000,expiresAtMs:Date.now()+600000}}}));
  const page=await context.newPage();await page.goto(origin+'/access');await page.getByRole('link',{name:'Continuar a mis perfiles',exact:true}).click();await page.getByRole('dialog',{name:'Sincronización',exact:true}).waitFor();assert.equal(new URL(page.url()).searchParams.has('profiles'),false);assert.equal(writes,0);
  // The verified access screen opens the profile dialog directly.
  const markerBefore=await page.evaluate(key=>localStorage.getItem(key),DATA_KEY);
  const databaseSnapshot=()=>page.evaluate(async()=>{
   const names=await indexedDB.databases(),result:any[]=[];
   for(const info of names){const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(info.name!);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    for(const name of db.objectStoreNames){const rows=await new Promise<unknown[]>((resolve,reject)=>{const r=db.transaction(name,'readonly').objectStore(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});result.push({db:info.name,store:name,rows});}db.close();}
   return JSON.stringify(result);
  });
  const dataBefore=await databaseSnapshot();
  const dialog=page.getByRole('dialog',{name:'Sincronización',exact:true});
  await dialog.getByLabel('Perfil financiero').selectOption(profile);
  assert.equal(writes,0);await dialog.getByRole('button',{name:'Revisar envío',exact:true}).click();await dialog.getByText('Copia preparada.',{exact:false}).waitFor();assert.equal(writes,0);
  await page.addScriptTag({content:await readFile('node_modules/axe-core/axe.min.js','utf8')});
  const issues=await page.evaluate(async()=>(await (window as any).axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map((v:any)=>v.id));assert.deepEqual(issues,[]);
  assert.ok(await dialog.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1));
  await dialog.getByRole('button',{name:'Enviar esta copia',exact:true}).click();await dialog.getByRole('button',{name:'Comprobar envío pendiente'}).waitFor();assert.equal(writes,1);assert.ok(operation);
  await page.reload();await page.getByRole('button',{name:'Sincronización',exact:true}).click();await dialog.getByLabel('Perfil financiero').selectOption(profile);
  assert.equal(await dialog.getByRole('button',{name:'Revisar envío',exact:true}).isDisabled(),true);
  await dialog.getByRole('button',{name:'Comprobar envío pendiente'}).click();await dialog.getByText('Guardado confirmado.',{exact:true}).waitFor();assert.equal(writes,1);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),DATA_KEY),markerBefore);
  assert.equal(await databaseSnapshot(),dataBefore);
  await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
  // Closing an outstanding read is safe; its late result cannot revive an old selection.
  await page.evaluate(()=>(window as any).__ignoreProfileAbort=true);holdNext=true;const started=new Promise<void>(resolve=>heldStarted=resolve),finished=new Promise<void>(resolve=>heldFinished=resolve);
  await page.getByRole('button',{name:'Sincronización',exact:true}).click();await started;assert.equal(await dialog.getByRole('button',{name:'Cerrar',exact:true}).isEnabled(),true);await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  profileFailure={status:503,code:'UNAVAILABLE'};await page.getByRole('button',{name:'Sincronización',exact:true}).click();await dialog.getByText('No se ha podido completar la comprobación. Tus datos locales se conservan.',{exact:true}).waitFor();const delivered=page.waitForResponse(r=>r.url().endsWith('/registry/profiles')&&r.status()===200);releaseHeld();await finished;await (await delivered).finished();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.evaluate(()=>(window as any).__ignoreProfileAbort=false);
  assert.equal(await dialog.getByLabel('Perfil financiero').count(),0);assert.equal(await dialog.getByRole('button',{name:'Revisar envío',exact:true}).count(),0);await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
  for(const [status,code,message,canLogin] of [[401,'SESSION_REQUIRED','Tu sesión ha caducado o no has iniciado sesión.',true],[403,'UNPROVISIONED','Esta cuenta aún no tiene un perfil activo. Si acabas de activarlo, vuelve a iniciar sesión.',true],[404,'RESOURCE_DENIED','No tienes acceso a este perfil. Conecta de nuevo para elegir otro.',false],[403,'REQUEST_REJECTED','La solicitud ha sido rechazada. Cierra esta ventana y vuelve a intentarlo.',false]] as const){
   profileFailure={status,code};await page.getByRole('button',{name:'Sincronización',exact:true}).click();await dialog.getByText(message,{exact:true}).waitFor();assert.equal(await dialog.getByRole('link',{name:'Iniciar sesión',exact:true}).count(),canLogin?1:0);assert.equal(await dialog.getByLabel('Perfil financiero').count(),0);assert.equal(writes,1);await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
  }
  profileFailure=null;holdNext=true;const timedStarted=new Promise<void>(resolve=>heldStarted=resolve);await page.getByRole('button',{name:'Sincronización',exact:true}).click();await timedStarted;
  await dialog.getByText('No se ha podido completar la comprobación. Tus datos locales se conservan.',{exact:true}).waitFor({timeout:20000});releaseHeld();await dialog.getByRole('button',{name:'Conectar perfiles'}).click();await dialog.getByLabel('Perfil financiero').selectOption(profile);
  await dialog.getByRole('button',{name:'Revisar envío',exact:true}).click();await dialog.getByText('Copia preparada.',{exact:false}).waitFor();documentDenied=true;await dialog.getByRole('button',{name:'Revisar copia del servidor',exact:true}).click();await dialog.getByText('No tienes acceso a este perfil. Conecta de nuevo para elegir otro.',{exact:true}).waitFor();assert.equal(await dialog.getByLabel('Perfil financiero').count(),0);assert.equal(await dialog.getByRole('button',{name:'Enviar esta copia',exact:true}).count(),0);assert.equal(writes,1);
  assert.equal(await databaseSnapshot(),dataBefore);
  documentDenied=false;readOnly=true;revision=2;uploaded=pilotCopy;
  const remoteBefore=JSON.stringify(uploaded);
  await dialog.getByRole('button',{name:'Conectar perfiles'}).click();
  await dialog.getByLabel('Perfil financiero').selectOption(profile);
  await dialog.getByText('Revisión 2',{exact:true}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:'Revisar envío',exact:true}).count(),0);
  await dialog.getByRole('button',{name:'Revisar copia del servidor'}).click();
  const preview=page.getByRole('dialog',{name:'Copia del servidor · Revisión 2',exact:true});
  await preview.waitFor();
  for(const [label,expected] of [['Movimientos','4'],['Carteras','3']]){
   const row=preview.locator('dl > div').filter({has:page.getByText(label,{exact:true})});
   assert.equal(await row.locator('dd').innerText(),expected);
  }
  await preview.getByRole('button',{name:'Cancelar',exact:true}).click();
  await preview.waitFor({state:'hidden'});
  assert.equal(writes,1);
  assert.equal(revision,2);
  assert.equal(JSON.stringify(uploaded),remoteBefore);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),DATA_KEY),markerBefore);
  assert.equal(await databaseSnapshot(),dataBefore);
  await context.close();
 }
 console.log(JSON.stringify({passed:true,widths:[390,1440],explicitUpload:true,uploadedDocumentUnchanged:true,lostResponseReloadRecovery:true,noDuplicateUpload:true,localDataUnchanged:true,accessToProfiles:true,distinctAccessErrors:true,cancelableProfileRead:true,staleResponseIgnored:true,readOnlyPreview:{revision:2,movements:4,wallets:3,cancelPreservesData:true}}));
}finally{releaseHeld();await browser.close();await new Promise<void>(r=>server.close(()=>r()));}
