import {mkdir} from 'node:fs/promises';
import {catalogAction} from './catalogActions';
import {waitForStoredCondition} from './asyncStorageCondition';
import './webStorageBrowserPrelude.mjs';
import { savePersonalPlanning,selectPlanningArea } from './browserNavigation';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { chromium, type Page } from 'playwright-core';
import { DATA_KEY, makeBackup, type FinanceData } from '../src/utils/backup';
import { STORAGE_LOCK } from '../src/utils/financeStore';
import { savePlanning, planningScope } from '../src/utils/planning';
import { textContrast } from './presentationChecks';
import { navigateModule } from './browserNavigation';

const fixture = (theme: 'dark' | 'light' = 'dark'): FinanceData => ({
  theme, transactions: [
    { id: 'income', type: 'INGRESO', code: 'i', amount: 1200, date: '2026-10-01', categoryName: 'Trabajo', subcategoryName: 'Salario de prueba', description: 'Ingreso ficticio', wallet: 'BANCO FICTICIO', processed: true },
    { id: 'expense', type: 'GASTO', code: 'g', amount: 250, date: '2026-10-01', categoryName: 'Vida diaria', subcategoryName: 'Gasto diario', description: 'Gasto ficticio', wallet: 'BANCO FICTICIO', processed: true },
    { id: 'pending', type: 'GASTO', code: 'g', amount: 400, date: '2026-10-01', categoryName: 'Vida diaria', subcategoryName: 'Gasto diario', description: 'Pendiente ficticio', wallet: 'BANCO FICTICIO', processed: false },
  ], budgetPlans: [], contacts: [], loans: [],
  wallets: [{ id: 'bank', name: 'BANCO FICTICIO', type: 'BANK', initialBalance: 1000, color: '#fff' }],
  budgetGroups: [
    { code: 'I', name: 'Trabajo', type: 'INGRESO', partidas: [{ code: 'i', name: 'Salario de prueba', groupCode: 'I', groupName: 'Trabajo', type: 'INGRESO', keywords: [] }] },
    { code: 'P', name: 'Ingresos puntuales', type: 'INGRESO', partidas: [{ code: 'p', name: 'Extra de prueba', groupCode: 'P', groupName: 'Ingresos puntuales', type: 'INGRESO', keywords: [] }] },
    { code: 'G', name: 'Vida diaria', type: 'GASTO', partidas: [{ code: 'g', name: 'Gasto diario', groupCode: 'G', groupName: 'Vida diaria', type: 'GASTO', keywords: [] }] },
    { code: 'R', name: 'Vivienda', type: 'GASTO', partidas: [{ code: 'r', name: 'Alquiler de prueba', groupCode: 'R', groupName: 'Vivienda', type: 'GASTO', keywords: [] }] },
  ],
});
const planner = (page: Page) => page.getByRole('region', { name: 'Planificación financiera', exact: true });
const tab = (page: Page, name: 'Planificación financiera' | 'Catálogo y detalle de partidas') => page.getByRole('tab', { name, exact: true });
const section = (page: Page, name: string) => planner(page).getByRole('region', { name, exact: true });
const input = (page: Page, name: string) => planner(page).getByRole('textbox', { name, exact: true });
const guard = (page: Page) => page.getByRole('dialog', { name: 'Cambios de planificación sin guardar', exact: true });
const snapshot = (page: Page) => page.evaluate(async () => Object.fromEntries((await window.__fixtureStorage.entries())));
const data = (page: Page) => page.evaluate(async key => JSON.parse((await window.__fixtureStorage.getItem(key))!), DATA_KEY);
async function fill(page: Page) {
  await selectPlanningArea(page,'Ingresos');
  await input(page, 'Previsto INGRESO Salario de prueba').fill('3000,00');
  await selectPlanningArea(page,'Gastos');
  await selectPlanningArea(page,'Gastos'); await input(page, 'Previsto GASTO Gasto diario').fill('200.00');
  await selectPlanningArea(page,'Gastos'); await input(page, 'Previsto GASTO Alquiler de prueba').fill('2000');
  await input(page, 'Ahorro objetivo (€)').fill('600');
}
test('3B UX: pestañas internas y plegado sin efectos financieros', { timeout: 180000 }, async t => {
  const listener = createServer(); await new Promise<void>(r => listener.listen(0, '127.0.0.1', r));
  const port = (listener.address() as { port: number }).port; await new Promise<void>(r => listener.close(() => r()));
  const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { env: { ...process.env, PORT: String(port), NODE_ENV: 'production' }, stdio: 'pipe' });
  let log = ''; server.stdout.on('data', c => log += c); server.stderr.on('data', c => log += c); t.after(() => { server.kill(); });
  const url = `http://127.0.0.1:${port}/app`; let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(log);
    try { if ((await fetch(url)).ok) { ready = true; break; } } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(ready, log);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] }); t.after(() => browser.close());
  async function setup(mobile = false, theme: 'dark' | 'light' = 'dark', initial = fixture(theme)) {
    const context = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 1000 } });
    await context.addInitScript(({ key, value }) => { (window as any).__name = (fn: unknown) => fn; if (localStorage.getItem(key) === null) localStorage.setItem(key, value); }, { key: DATA_KEY, value: JSON.stringify('version' in initial ? initial : makeBackup(initial)) });
    const page = await context.newPage(); page.setDefaultTimeout(7000);
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-10-31T12:00:00Z')); await page.goto(url); await page.getByRole('button', { name: /^(?:\d+\s*)?Presupuestos(?:\s*\d+)?$/ }).first().click();
    await tab(page, 'Planificación financiera').click(); await planner(page).waitFor(); // Count/fold assertions apply after the deferred editor is ready.
    return { page, context, close: async () => { await context.close(); assert.deepEqual(errors, []); } };
  }


  for(const mobile of [false,true])for(const theme of ['dark','light'] as const)await t.test(`planificación compacta, plegado y gráficos ${mobile?'390':'1280'} ${theme}`,async()=>{
    const s=await setup(mobile,theme),{page}=s;try{
      await fill(page);await savePersonalPlanning(page);
      const before=await snapshot(page);
      const strip=page.locator('.planning-automation-strip');assert.equal(await strip.getByRole('button').count(),4);assert.ok((await strip.boundingBox())!.y<(await page.locator('.planning-overview').boundingBox())!.y);
      for(const type of ['Gastos','Ingresos'] as const){await selectPlanningArea(page,type);const region=section(page,type);await region.getByRole('button',{name:'Contraer todos',exact:true}).click();assert.equal(await region.locator('.planning-family:visible').count(),2);assert.equal(await region.locator('.planning-family-content:visible').count(),0);await region.getByRole('button',{name:'Desplegar todos',exact:true}).click();}
      assert.deepEqual(await snapshot(page),before);
      const charts=page.locator('.planning-charts-always');await charts.locator('.modern-chart').first().waitFor();assert.equal(await charts.locator('.modern-chart').count(),2);assert.equal(await charts.locator(':scope > summary').count(),0);
      const comparison=charts.getByRole('region',{name:'Presupuesto y gasto real',exact:true});await comparison.getByRole('button',{name:'Líneas',exact:true}).click();assert.equal(await comparison.getByRole('button',{name:'Líneas',exact:true}).getAttribute('aria-pressed'),'true');await comparison.getByRole('button',{name:'Ver datos',exact:true}).click();assert.match(await comparison.getByRole('table').innerText(),/200,00.*250,00/s);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual(await snapshot(page),before);
      await mkdir('ci-artifacts/personal',{recursive:true});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:`ci-artifacts/personal/planning-${mobile?'390':'1280'}-${theme}.png`,fullPage:true,animations:'disabled'});
      await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await comparison.locator('.chart-line-stroke').first().evaluate(el=>getComputedStyle(el).animationName),'none');
    }finally{await s.close()}
  });
  for(const mobile of [false,true])await t.test(`acciones rápidas, edición, duplicado y traslado ${mobile?'móvil':'escritorio'}`,async()=>{
    const s=await setup(mobile),{page}=s;try{
      await tab(page,'Catálogo y detalle de partidas').click();
      await page.getByRole('button',{name:'Editar partida Gasto diario',exact:true}).click();const edit=page.getByRole('dialog',{name:'Editar partida',exact:true});const name=edit.getByLabel('Nombre del catálogo',{exact:true});await name.waitFor();assert.equal(await name.evaluate(el=>el===document.activeElement),true);await name.fill('Gasto ágil');await name.press('Enter');await edit.waitFor({state:'hidden'});
      await page.getByRole('button',{name:'Duplicar partida Gasto ágil',exact:true}).click();await page.getByRole('button',{name:'Ver partida Gasto ágil (Copia)',exact:true}).waitFor();
      const copied=(await data(page)).budgetGroups.flatMap((g:any)=>g.partidas).find((p:any)=>p.name==='Gasto ágil (Copia)');assert.ok(copied&&copied.code!=='g');
      await catalogAction(page,'Gasto ágil','Mover de paquete Gasto ágil');const move=page.getByRole('dialog',{name:'Mover partida',exact:true});await move.getByLabel('Paquete de destino',{exact:true}).selectOption('R');await move.getByRole('button',{name:'Mover',exact:true}).click();await move.waitFor({state:'hidden'});assert.ok((await data(page)).budgetGroups.find((g:any)=>g.code==='R').partidas.some((p:any)=>p.code==='g'));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    }finally{await s.close()}
  });
  await t.test('cambio de pestaña conserva importes y detalle sigue editable',async()=>{
    const s=await setup(),{page}=s;try{await fill(page);await tab(page,'Catálogo y detalle de partidas').click();await page.getByRole('button',{name:'Ver partida Gasto diario',exact:true}).click();const detail=page.getByRole('dialog',{name:'Detalle de partida',exact:true});await detail.getByTitle('Editar previsto').click();await detail.getByLabel('Previsto de la partida',{exact:true}).fill('350.01');await detail.getByRole('button',{name:'Guardar previsto de la partida'}).click();await detail.getByLabel('Previsto de la partida',{exact:true}).waitFor({state:'hidden'});await page.keyboard.press('Escape');await tab(page,'Planificación financiera').click();await selectPlanningArea(page,'Gastos');assert.equal(await input(page,'Previsto GASTO Gasto diario').inputValue(),'350.01');}finally{await s.close()}
  });
  await t.test('duplicar movimiento prepara una copia editable y cancelar no registra nada',async()=>{
    const s=await setup(),{page}=s;try{await navigateModule(page,'Movimientos');const before=await data(page);await page.getByRole('button',{name:'Duplicar: Gasto ficticio',exact:true}).click();const modal=page.getByRole('dialog',{name:'Movimiento',exact:true});await modal.getByLabel('Concepto',{exact:true}).waitFor();assert.equal(await modal.getByLabel('Concepto',{exact:true}).inputValue(),'Gasto ficticio');await page.keyboard.press('Escape');assert.deepEqual(await data(page),before);await page.getByRole('button',{name:'Duplicar: Gasto ficticio',exact:true}).click();await modal.getByLabel('Concepto',{exact:true}).fill('Copia de prueba');await modal.getByRole('button',{name:'Guardar Movimiento',exact:true}).click();await modal.waitFor({state:'hidden'});const after=await data(page),copy=after.transactions.find((t:any)=>t.description==='Copia de prueba');assert.ok(copy&&copy.id!=='expense');assert.equal(copy.processed,false);assert.equal(copy.amount,250);assert.deepEqual(after.transactions.find((t:any)=>t.id==='expense'),before.transactions.find((t:any)=>t.id==='expense'));}finally{await s.close()}
  });
});
