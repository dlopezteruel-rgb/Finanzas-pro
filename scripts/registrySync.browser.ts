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
try{
 for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),profile=randomUUID();
  const backup=makeBackup(visualFixture('light'));let writes=0,revision=0,operation='';
  await context.addInitScript(({key,value})=>{if(localStorage.getItem(key)===null)localStorage.setItem(key,value);},{key:DATA_KEY,value:JSON.stringify(backup)});
  await context.route('**/api/identity/registry/**',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.method()==='PUT'){writes++;const body=request.postDataJSON();operation=body.operationId;assert.equal(body.expectedRevision,0);revision=1;await route.abort('failed');return;}
   const body=url.pathname.endsWith('/profiles')?{profiles:[{id:profile,label:'Perfil de prueba',revision:0}],financialAccess:false}:url.pathname.includes('/operations/')?{receipt:{revision:1}}:{revision,document:revision?backup:null};
   await route.fulfill({json:body});
  });
  const page=await context.newPage();await page.goto(origin+'/app');
  await page.getByRole('button',{name:'Sincronización',exact:true}).click();
  const markerBefore=await page.evaluate(key=>localStorage.getItem(key),DATA_KEY);
  const databaseSnapshot=()=>page.evaluate(async()=>{
   const names=await indexedDB.databases(),result:any[]=[];
   for(const info of names){const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(info.name!);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    for(const name of db.objectStoreNames){const rows=await new Promise<unknown[]>((resolve,reject)=>{const r=db.transaction(name,'readonly').objectStore(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});result.push({db:info.name,store:name,rows});}db.close();}
   return JSON.stringify(result);
  });
  const dataBefore=await databaseSnapshot();
  const dialog=page.getByRole('dialog',{name:'Sincronización',exact:true});
  await dialog.getByRole('button',{name:'Conectar perfiles'}).click();await dialog.getByLabel('Perfil financiero').selectOption(profile);
  assert.equal(writes,0);await dialog.getByRole('button',{name:'Revisar envío',exact:true}).click();await dialog.getByText('Copia preparada.',{exact:false}).waitFor();assert.equal(writes,0);
  await page.addScriptTag({content:await readFile('node_modules/axe-core/axe.min.js','utf8')});
  const issues=await page.evaluate(async()=>(await (window as any).axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map((v:any)=>v.id));assert.deepEqual(issues,[]);
  assert.ok(await dialog.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1));
  await dialog.getByRole('button',{name:'Enviar esta copia',exact:true}).click();await dialog.getByRole('button',{name:'Comprobar envío pendiente'}).waitFor();assert.equal(writes,1);assert.ok(operation);
  await page.reload();await page.getByRole('button',{name:'Sincronización',exact:true}).click();await dialog.getByRole('button',{name:'Conectar perfiles'}).click();await dialog.getByLabel('Perfil financiero').selectOption(profile);
  assert.equal(await dialog.getByRole('button',{name:'Revisar envío',exact:true}).isDisabled(),true);
  await dialog.getByRole('button',{name:'Comprobar envío pendiente'}).click();await dialog.getByText('Guardado confirmado.',{exact:true}).waitFor();assert.equal(writes,1);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),DATA_KEY),markerBefore);
  assert.equal(await databaseSnapshot(),dataBefore);
  await context.close();
 }
 console.log(JSON.stringify({passed:true,widths:[390,1440],explicitUpload:true,lostResponseReloadRecovery:true,noDuplicateUpload:true,localDataUnchanged:true}));
}finally{await browser.close();await new Promise<void>(r=>server.close(()=>r()));}
