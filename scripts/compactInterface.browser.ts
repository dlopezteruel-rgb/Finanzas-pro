import {withContactRows,checkWorkspaceRefinements,checkPlanningFolding} from "./workspaceRefinementChecks";
import './webStorageBrowserPrelude.mjs';
import {waitForStoredCondition} from './asyncStorageCondition';
import assert from 'node:assert/strict';
import express from 'express';
import path from 'node:path';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {DATA_KEY,makeBackup,parseSnapshot} from '../src/utils/backup';
import {visualFixture,VISUAL_TIME} from './visualFixture';
import {navigateModule} from './browserNavigation';

const app=express(),dist=path.resolve('dist');app.use(express.static(dist));app.get('*',(_q,r)=>r.sendFile(path.join(dist,'index.html')));
const server=await new Promise<ReturnType<express.Express['listen']>>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
const origin='http://127.0.0.1:'+(server.address()as any).port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true});
const axe=await readFile('node_modules/axe-core/axe.min.js','utf8'),checks:unknown[]=[];
await mkdir('ci-artifacts/compact',{recursive:true});
try{
 for(const width of (process.env.COMPACT_WIDTHS??'320,390,800,1280,1440').split(',').map(Number))for(const theme of ['light','dark']as const){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<768,hasTouch:width<768,locale:'es-ES',timezoneId:'Europe/Madrid',serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await context.addInitScript(({key,value})=>{if(!localStorage.getItem(key))localStorage.setItem(key,value);},{key:DATA_KEY,value:JSON.stringify(makeBackup(withContactRows(visualFixture(theme))))});
  const page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
  await page.clock.setFixedTime(new Date(VISUAL_TIME));await page.goto(origin+'/app');
  await page.getByLabel('Seleccionar periodo contable',{exact:true}).waitFor();
  if(process.env.COMPACT_WIDE_FONT==='1')await page.addStyleTag({content:':root{--font-ui:Verdana,sans-serif}'});
  const saved=()=>page.evaluate(async key=>window.__fixtureStorage.getItem(key),DATA_KEY);
  const before=await saved();
  const screen=async(label:string)=>{
   await page.evaluate(()=>window.scrollTo(0,0));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`overflow ${width} ${theme} ${label}`);
   await page.addScriptTag({content:axe});
   const violations=await page.evaluate(async()=>(await (window as any).axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map((v:any)=>({id:v.id,targets:v.nodes.map((n:any)=>n.target)})));
   checks.push({width,theme,label,violations});
   await page.screenshot({path:`ci-artifacts/compact/${width}-${theme}-${label}.png`});
   assert.deepEqual(violations,[],JSON.stringify({width,theme,label,violations}));
  };
  await page.locator('.compact-bars').waitFor();
  await screen('inicio');
  const firstChart=(await page.locator('.compact-bars').boundingBox())!;
  assert.ok(firstChart.y<600,`First chart is visible immediately: ${JSON.stringify({width,theme,firstChart})}`);
  assert.ok(await page.locator('.home-kpis strong').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1&&el.clientHeight<=parseFloat(getComputedStyle(el).lineHeight)+1)),`KPI amounts remain complete on one line: ${width} ${theme}`);
  await page.locator('.compact-chart .context-hint button').first().click();
  const tip=page.getByRole('tooltip');await tip.waitFor();const tipBox=(await tip.boundingBox())!;
  assert.ok(tipBox.x>=0&&tipBox.x+tipBox.width<=width&&tipBox.y>=0&&tipBox.y+tipBox.height<=900,'Touch/keyboard help fits the screen');
  await page.keyboard.press('Escape');await tip.waitFor({state:'hidden'});
  if(width>=768){
   const expanded=(await page.locator('.app-main').boundingBox())!.width;
   await page.getByRole('button',{name:'Contraer menú',exact:true}).click();
   assert.ok((await page.locator('.app-main').boundingBox())!.width>expanded+80);
   await page.reload();await page.getByRole('button',{name:'Ampliar menú',exact:true}).waitFor();
   await navigateModule(page,'Cuentas');await page.locator('.wallets-view').waitFor();
   await page.getByRole('button',{name:'Ampliar menú',exact:true}).click();
  }
  for(const name of ['Movimientos','Presupuestos','Cuentas','Contactos','Deudas','Asistente']){
   await navigateModule(page,name,'catalog');await page.locator('#app-content').waitFor();
   if(name==='Presupuestos'){
    await page.locator('.compact-budget-row').first().waitFor();
    const contained=await page.locator('.compact-budget-family').evaluateAll(families=>families.every(family=>{
     const bounds=family.getBoundingClientRect();return [...family.querySelectorAll('button')].every(button=>{const box=button.getBoundingClientRect();return box.left>=bounds.left-1&&box.right<=bounds.right+1;});
    }));assert.equal(contained,true,'Every row action fits inside its family without overlapping a neighbour');
   }
   await screen(name.toLowerCase());
   await page.getByRole('button',{name:'Ayuda de esta pantalla',exact:true}).click();
   const help=page.getByRole('dialog',{name:'Ayuda de esta pantalla',exact:true});await help.waitFor();assert.ok((await help.innerText()).length>80);
   await page.keyboard.press('Escape');await help.waitFor({state:'hidden'});
  }
  await checkWorkspaceRefinements(page,width,screen);
  assert.equal(await saved(),before,'Navigation and presentation never write financial data');
  await navigateModule(page,'Presupuestos','catalog');
  assert.equal(await page.getByText('Gestionar familias y partidas',{exact:true}).count(),0);
  const row=page.locator('[data-partida="GASTO:V.001.001"]');await row.waitFor();
  await row.locator('.compact-amount').click();const input=row.getByRole('textbox');await input.fill('321,45');await row.getByRole('button',{name:'Guardar',exact:true}).click();
  await row.locator('.compact-amount').waitFor();assert.match(await row.locator('.compact-amount').innerText(),/321,45/);
  const after=parseSnapshot((await saved())!);assert.equal(after.budgetPlans.find(p=>p.code==='V.001.001'&&p.monthYear==='2026-11')?.plannedAmount,321.45);
  const beforeCancel=await saved();await row.locator('.compact-amount').click();await row.getByRole('textbox').fill('999');await row.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await saved(),beforeCancel,'Cancel must preserve the committed amount');
  await row.getByRole('button',{name:/Editar partida/}).click();
  const editor=page.getByRole('dialog').last();await editor.getByLabel('Nombre del catálogo',{exact:true}).fill('Compra semanal de prueba');await editor.getByRole('button',{name:'Guardar catálogo',exact:true}).click();await editor.waitFor({state:'hidden'});
  assert.match(await row.innerText(),/Compra semanal de prueba/);
  await page.reload();await navigateModule(page,'Presupuestos','catalog');await page.locator('[data-partida="GASTO:V.001.001"]').waitFor();assert.match(await page.locator('[data-partida="GASTO:V.001.001"]').innerText(),/Compra semanal de prueba/);assert.match(await page.locator('[data-partida="GASTO:V.001.001"] .compact-amount').innerText(),/321,45/);
  await page.getByRole('button',{name:'Contraer todos',exact:true}).click();assert.equal(await page.locator('.compact-partida-row').count(),0);
  await page.getByRole('button',{name:'Desplegar todos',exact:true}).click();
  await page.getByRole('button',{name:'+ Grupo',exact:true}).click();
  let form=page.getByRole('dialog',{name:'Crear familia',exact:true});await form.getByLabel('Nombre del catálogo',{exact:true}).fill('Grupo de prueba');await form.getByRole('button',{name:'Guardar catálogo',exact:true}).click();await form.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'+ Partida: Grupo de prueba',exact:true}).click();form=page.getByRole('dialog',{name:'Crear partida',exact:true});await form.getByLabel('Nombre del catálogo',{exact:true}).fill('Partida de prueba');await form.getByRole('button',{name:'Guardar catálogo',exact:true}).click();await form.waitFor({state:'hidden'});
  let newGroup=parseSnapshot((await saved())!).budgetGroups.find(g=>g.name==='Grupo de prueba')!;assert.equal(newGroup.partidas.length,1);
  await page.getByRole('button',{name:'Más opciones: Partida de prueba',exact:true}).click();await page.getByRole('button',{name:'Duplicar partida Partida de prueba',exact:true}).click();
  await waitForStoredCondition(page,async key=>{const value=await window.__fixtureStorage.getItem(key);return JSON.parse(value!).budgetGroups.find((g:any)=>g.name==='Grupo de prueba')?.partidas.length===2;},DATA_KEY);
  newGroup=parseSnapshot((await saved())!).budgetGroups.find(g=>g.name==='Grupo de prueba')!;assert.equal(newGroup.partidas.length,2);
  await page.getByRole('button',{name:'Renombrar familia Grupo de prueba',exact:true}).click();form=page.getByRole('dialog').last();await form.getByLabel('Nombre del catálogo',{exact:true}).fill('Grupo renombrado');await form.getByRole('button',{name:'Guardar catálogo',exact:true}).click();await form.waitFor({state:'hidden'});
  assert.equal(parseSnapshot((await saved())!).budgetGroups.find(g=>g.code===newGroup.code)?.name,'Grupo renombrado');
  await page.getByRole('tab',{name:'Planificación financiera',exact:true}).click();await page.getByRole('region',{name:'Planificación financiera',exact:true}).waitFor();await checkPlanningFolding(page);await screen('planificacion');
  await page.goto(origin+'/');await page.locator('.landing-live-preview').waitFor();await screen('landing');
  assert.deepEqual(errors,[]);await context.close();console.log(`OK ${width} ${theme}: navigation, help, persistence, direct edit and landing`);
 }
 await writeFile('ci-artifacts/compact/results.json',JSON.stringify({passed:true,checks},null,2)+'\n');
}finally{await browser.close();await new Promise<void>(r=>server.close(()=>r()));}
