import assert from 'node:assert/strict';
import express from 'express';
import path from 'node:path';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {DATA_KEY,makeBackup} from '../src/utils/backup';
import {visualFixture,VISUAL_TIME} from './visualFixture';
const app=express(),dist=path.resolve('dist');app.use(express.static(dist));app.get('*',(_q,r)=>r.sendFile(path.join(dist,'index.html')));
const server=await new Promise<ReturnType<express.Express['listen']>>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
const origin='http://127.0.0.1:'+(server.address()as any).port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
const axe=await readFile('node_modules/axe-core/axe.min.js','utf8'),checks:any[]=[];
try{
 for(const width of [320,390,800,1440])for(const theme of ['light','dark']as const){
  const context=await browser.newContext({viewport:{width,height:900},locale:'es-ES',timezoneId:'Europe/Madrid',serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await context.addInitScript(({key,value})=>localStorage.setItem(key,value),{key:DATA_KEY,value:JSON.stringify(makeBackup(visualFixture(theme)))});
  const page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(VISUAL_TIME));await page.goto(origin+'/app');
  await page.getByLabel('Seleccionar periodo contable',{exact:true}).waitFor();
  const before=await page.evaluate(key=>localStorage.getItem(key),DATA_KEY);
  for(const name of ['Inicio','Movimientos','Presupuestos']){
   await page.getByRole('navigation',{name:'Navegación principal'}).filter({visible:true}).getByRole('button',{name:new RegExp('^(?:\\d+\\s*)?'+name+'(?:\\s*\\d+)?$')}).click();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.addScriptTag({content:axe});
   const violations=await page.evaluate(async()=>{const result=await (window as any).axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return result.violations.map((v:any)=>({id:v.id,targets:v.nodes.map((n:any)=>n.target)}));});
   checks.push({width,theme,module:name,violations});
   assert.deepEqual(violations,[],JSON.stringify({width,theme,module:name,violations}));
  }
  await page.getByRole('navigation',{name:'Navegación principal'}).filter({visible:true}).getByRole('button',{name:'Inicio',exact:true}).click();
  await page.locator('.home-actions > button').first().click();
  const dialog=page.getByRole('dialog',{name:'Movimiento',exact:true});await dialog.waitFor();
  assert.ok(await dialog.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.height<=innerHeight;}));
  await page.addScriptTag({content:axe});
  const modalViolations=await page.evaluate(async()=>(await (window as any).axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map((v:any)=>({id:v.id,targets:v.nodes.map((n:any)=>n.target)})));
  assert.deepEqual(modalViolations,[]);checks.push({width,theme,module:'Nuevo movimiento',violations:modalViolations});
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  const card=page.locator('.home-kpis [role=button]').first();await card.focus();await page.keyboard.press('Enter');
  await page.getByRole('navigation',{name:'Navegación principal'}).filter({visible:true}).getByRole('button',{name:'Presupuestos',exact:true}).getAttribute('aria-current').then(v=>assert.equal(v,'page'));
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),DATA_KEY),before);assert.deepEqual(errors,[]);
  await context.close();
 }
 await mkdir('ci-artifacts/redesign',{recursive:true});await writeFile('ci-artifacts/redesign/accessibility.json',JSON.stringify({passed:true,checks,keyboardCards:true,financialDataUnchanged:true},null,2)+'\n');
 console.log(JSON.stringify({passed:true,surfaces:checks.length,keyboardCards:true,financialDataUnchanged:true}));
}finally{await browser.close();await new Promise<void>(r=>server.close(()=>r()));}
