import {savePlanning,planningScope} from '../src/utils/planning';
import './webStorageBrowserPrelude.mjs';
import { savePersonalPlanning, selectPlanningArea } from './browserNavigation';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { chromium, type Page } from 'playwright-core';
import { DATA_KEY, RECOVERY_PREFIX, makeBackup, type FinanceData } from '../src/utils/backup';
import { STORAGE_LOCK } from '../src/utils/financeStore';

const fixture = (theme: 'light' | 'dark' = 'dark'): FinanceData => ({ theme, transactions: [], budgetPlans: [], contacts: [], loans: [], wallets: [{ id:'bank',name:'BANCO FICTICIO',type:'BANK',initialBalance:1000,color:'#fff' }],
  budgetGroups: [
    {code:'I',name:'Ingresos ficticios',type:'INGRESO',partidas:[{code:'i',name:'Sueldo ficticio',groupCode:'I',groupName:'Ingresos ficticios',type:'INGRESO',keywords:[]}]},
    {code:'G',name:'Gastos ficticios',type:'GASTO',partidas:[{code:'g',name:'Comida ficticia',groupCode:'G',groupName:'Gastos ficticios',type:'GASTO',keywords:[]},{code:'r',name:'Alquiler ficticio',groupCode:'G',groupName:'Gastos ficticios',type:'GASTO',keywords:[]}]},
  ] });
const nav=async(page:Page,name:string)=>{await page.getByRole('navigation',{name:'Navegación principal'}).filter({visible:true}).getByRole('button',{name:new RegExp('^'+name)}).first().click();if(name==='Presupuestos')await page.getByRole('tab',{name:'Planificación financiera',exact:true}).click();};
const editor=(page:Page)=>page.getByRole('region',{name:'Planificación financiera'});
const raw=(page:Page)=>page.evaluate(async key=>(await window.__fixtureStorage.getItem(key)),DATA_KEY);
const saved=async(page:Page)=>JSON.parse((await raw(page))!);
async function fill(page:Page,savings='600'){
 await selectPlanningArea(page,'Ingresos');await editor(page).getByLabel('Previsto INGRESO Sueldo ficticio',{exact:true}).fill('3000');
 await selectPlanningArea(page,'Gastos');await editor(page).getByLabel('Previsto GASTO Comida ficticia',{exact:true}).fill('200');
 await editor(page).getByLabel('Previsto GASTO Alquiler ficticio',{exact:true}).fill('2000');await editor(page).getByLabel('Ahorro objetivo (€)',{exact:true}).fill(savings);
}
test('Planificación personal: guardado automático, recuperación y compatibilidad', {timeout:180000}, async t=>{
  const listener=createServer();await new Promise<void>(r=>listener.listen(0,'127.0.0.1',r));const port=(listener.address() as {port:number}).port;await new Promise<void>(r=>listener.close(()=>r()));
  const server=spawn(process.execPath,['--import','tsx','server.ts'],{env:{...process.env,PORT:String(port),NODE_ENV:'production'},stdio:'pipe'});let log='';server.stdout.on('data',c=>log+=c);server.stderr.on('data',c=>log+=c);t.after(()=>{server.kill()});
  const url=`http://127.0.0.1:${port}/app`;let ready=false;for(let i=0;i<100;i++){if(server.exitCode!==null)throw new Error(log);try{if((await fetch(url)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,100))}assert.ok(ready,log);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});t.after(()=>browser.close());
  async function setup(mobile=false,theme:'dark'|'light'='dark',initial=fixture(theme)) {
    const context=await browser.newContext(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1280,height:1000}});
    await context.addInitScript(({key,value})=>{if(localStorage.getItem(key)===null)localStorage.setItem(key,value)}, {key:DATA_KEY,value:JSON.stringify(makeBackup(initial))});
    const page=await context.newPage();page.setDefaultTimeout(7000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await nav(page,'Presupuestos');await page.getByRole('tab',{name:'Planificación financiera',exact:true}).click();
    await editor(page).getByLabel('Mes de planificación').fill('2028-02');
    return {page,context,close:async()=>{await context.close();assert.deepEqual(errors,[])}};
  }

  await t.test('leer, plegar y navegar no escribe; no hay aprobación ni borrador',async()=>{
    const s=await setup();try{const {page}=s,before=await raw(page);assert.equal(await page.getByRole('button',{name:/Guardar borrador|Revisar y aprobar/}).count(),0);await editor(page).getByRole('button',{name:'Contraer todos',exact:true}).click();await editor(page).getByRole('button',{name:'Desplegar todos',exact:true}).click();await nav(page,'Cuentas');assert.equal(await raw(page),before);}finally{await s.close()}
  });
  for(const mobile of [false,true])for(const theme of ['dark','light'] as const)await t.test(`edición directa y recarga ${mobile?'móvil':'escritorio'} ${theme}`,async()=>{
    const s=await setup(mobile,theme);try{const {page}=s;await fill(page);await savePersonalPlanning(page);const result=await saved(page);assert.equal(result.planningMonths.find((m:any)=>m.monthYear==='2028-02').savingsCents,60000);assert.equal(result.planningMonths[0].approval,undefined);assert.equal(result.budgetPlans.find((p:any)=>p.code==='i').plannedAmount,3000);assert.equal(result.budgetPlans.find((p:any)=>p.code==='r').plannedAmount,2000);assert.deepEqual(result.transactions,[]);assert.equal(await page.getByRole('dialog').count(),0);await page.reload();await nav(page,'Presupuestos');await editor(page).getByLabel('Mes de planificación').fill('2028-02');assert.equal(await editor(page).getByLabel('Ahorro objetivo (€)',{exact:true}).inputValue(),'600');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);}finally{await s.close()}
  });
  await t.test('cambio de mes guarda sin diálogo y deja intacto el mes siguiente',async()=>{
    const s=await setup();try{const {page}=s;await editor(page).getByLabel('Previsto GASTO Comida ficticia',{exact:true}).fill('215.45');await editor(page).getByLabel('Mes de planificación').fill('2028-03');await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('.planning-period-bar input')?.value==='2028-03');assert.equal((await saved(page)).budgetPlans.find((p:any)=>p.monthYear==='2028-02'&&p.code==='g').plannedAmount,215.45);assert.equal(await editor(page).getByLabel('Previsto GASTO Comida ficticia',{exact:true}).inputValue(),'0');assert.equal(await page.getByRole('dialog').count(),0);}finally{await s.close()}
  });
  await t.test('valor inválido conserva el dato guardado y se puede recuperar',async()=>{
    const s=await setup();try{const {page}=s;const field=editor(page).getByLabel('Previsto GASTO Comida ficticia',{exact:true});await field.fill('12.34');await savePersonalPlanning(page);const before=await raw(page);await field.fill('1,234');await field.press('Tab');await page.waitForTimeout(850);assert.equal(await raw(page),before);assert.equal(await field.getAttribute('aria-invalid'),'true');await editor(page).getByRole('button',{name:'Recuperar valores guardados',exact:true}).click();assert.equal(await field.inputValue(),'12.34');assert.equal(await raw(page),before);}finally{await s.close()}
  });
  await t.test('escrituras en cola guardan la última edición sin bloquear el campo',async()=>{
    const s=await setup();try{const {page}=s;await page.evaluate(async lock=>{let entered!:()=>void;const ready=new Promise<void>(r=>entered=r);(window as any).held=navigator.locks.request(lock,async()=>{entered();await new Promise<void>(r=>(window as any).releasePlan=r)});await ready;},STORAGE_LOCK);const field=editor(page).getByLabel('Previsto GASTO Comida ficticia',{exact:true});await field.fill('10');await field.press('Tab');await page.locator('.planning-save-state[data-save-state="saving"]').waitFor();assert.equal(await field.isEnabled(),true);await field.fill('20');await field.fill('37.89');await page.evaluate(()=>(window as any).releasePlan());await savePersonalPlanning(page);assert.equal((await saved(page)).budgetPlans.find((p:any)=>p.code==='g').plannedAmount,37.89);assert.equal(await field.inputValue(),'37.89');}finally{await s.close()}
  });
  await t.test('resumen anual vacío y parcial permite consultar meses sin escribir',async()=>{
    const s=await setup();try{const {page}=s,before=await raw(page);await editor(page).getByRole('button',{name:'Ver resumen anual',exact:true}).click();const table=editor(page).getByRole('table',{name:'Previsiones mensuales guardadas',exact:true});assert.equal(await table.locator('tbody tr').count(),12);assert.match(await editor(page).innerText(),/Cobertura 0\/12/);assert.equal(await raw(page),before);await fill(page);await savePersonalPlanning(page);assert.match(await editor(page).innerText(),/Cobertura 1\/12/);const planned=await raw(page);await table.locator('time[datetime="2028-01"]').click();assert.equal(await editor(page).getByLabel('Mes de planificación').inputValue(),'2028-01');assert.equal(await raw(page),planned);}finally{await s.close()}
  });
  await t.test('exportar, cancelar importación y restaurar conserva el plan personal y su recuperación',async()=>{
    const source=await setup(),target=await setup();try{
      await fill(source.page);await savePersonalPlanning(source.page);const plan=await saved(source.page);
      await source.page.getByRole('button',{name:'Opciones y datos',exact:true}).click();const download=source.page.waitForEvent('download');await source.page.getByRole('button',{name:'Exportar JSON',exact:true}).click();const content=await readFile((await (await download).path())!,'utf8');assert.deepEqual(JSON.parse(content).planningMonths,plan.planningMonths);
      const original=await raw(target.page),importFile=()=>target.page.locator('input[type=file]').setInputFiles({name:'plan-personal-ficticio.json',mimeType:'application/json',buffer:Buffer.from(content)});
      await importFile();let modal=target.page.getByRole('dialog');await modal.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await raw(target.page),original);
      await importFile();modal=target.page.getByRole('dialog');await modal.getByRole('button',{name:'Confirmar sustitución',exact:true}).click();await modal.waitFor({state:'hidden'});const imported=await saved(target.page);assert.deepEqual(imported.budgetPlans,plan.budgetPlans);assert.deepEqual(imported.planningMonths,plan.planningMonths);assert.equal(imported.planningMonths[0].approval,undefined);
      const prior=await source.page.evaluate(async prefix=>(await window.__fixtureStorage.entries()).find(([k])=>k.startsWith(prefix))![1],RECOVERY_PREFIX);await source.page.locator('input[type=file]').setInputFiles({name:'copia-anterior-ficticia.json',mimeType:'application/json',buffer:Buffer.from(prior)});modal=source.page.getByRole('dialog');await modal.getByRole('button',{name:'Confirmar sustitución',exact:true}).click();await modal.waitFor({state:'hidden'});assert.equal((await saved(source.page)).budgetPlans.length,0);assert.deepEqual((await saved(source.page)).wallets,plan.wallets);
    }finally{await source.close();await target.close()}
  });
  await t.test('un margen negativo se guarda directamente sin aprobación ni cambios bancarios',async()=>{
    const s=await setup();try{const {page}=s,before=await saved(page);await fill(page,'900');await savePersonalPlanning(page);const result=await saved(page);assert.equal(result.planningMonths[0].savingsCents,90000);assert.equal(result.planningMonths[0].approval,undefined);assert.match(await page.locator('.planning-overview .planning-totals').innerText(),/-100,00/);assert.deepEqual(result.transactions,before.transactions);assert.deepEqual(result.wallets,before.wallets);assert.equal(await page.getByRole('dialog').count(),0);}finally{await s.close()}
  });
  await t.test('Enter repetido y pérdida de foco bajo bloqueo realizan una sola escritura',async()=>{
    const s=await setup();try{const {page}=s;await page.evaluate(async({lock,key})=>{const set=window.__fixtureIo.setItem;(window as any).planWrites=0;window.__fixtureIo.setItem=function(k,v){if(k===key)(window as any).planWrites++;return set.call(this,k,v)};let entered!:()=>void;const ready=new Promise<void>(r=>entered=r);(window as any).held=navigator.locks.request(lock,async()=>{entered();await new Promise<void>(r=>(window as any).releasePlan=r)});await ready;},{lock:STORAGE_LOCK,key:DATA_KEY});const field=editor(page).getByLabel('Previsto GASTO Comida ficticia',{exact:true});await field.fill('23.45');await field.press('Enter');await page.locator('.planning-save-state[data-save-state="saving"]').waitFor();await field.press('Enter');await field.press('Tab');assert.equal(await page.evaluate(()=>(window as any).planWrites),0);await page.evaluate(()=>(window as any).releasePlan());await page.locator('.planning-save-state[data-save-state="saved"]').waitFor();assert.equal((await saved(page)).budgetPlans.find((p:any)=>p.code==='g').plannedAmount,23.45);assert.equal(await page.evaluate(()=>(window as any).planWrites),1);assert.equal(await page.evaluate(async prefix=>(await window.__fixtureStorage.keys()).filter(k=>k.startsWith(prefix)).length,RECOVERY_PREFIX),1);}finally{await s.close()}
  });
  for(const failure of ['quota','recovery','verification','locks'] as const)await t.test(`fallo ${failure}: conserva campos y permite reintentar`,async()=>{
    const s=await setup();try{const {page}=s,before=await raw(page);await page.evaluate(({key,prefix,failure})=>{const original=window.__fixtureIo.setItem,get=window.__fixtureIo.getItem,request=navigator.locks.request.bind(navigator.locks);(window as any).failPlan=true;window.__fixtureIo.setItem=function(k,v){if((window as any).failPlan&&((failure==='quota'&&k===key)||(failure==='recovery'&&k.startsWith(prefix))))throw new DOMException('Cuota simulada','QuotaExceededError');return original.call(this,k,v)};window.__fixtureIo.getItem=function(k){if((window as any).failPlan&&failure==='verification'&&k.startsWith(prefix))return '{}';return get.call(this,k)};navigator.locks.request=((...args:any[])=>{if((window as any).failPlan&&failure==='locks')return Promise.reject(new Error('Web Locks denegado'));return(request as any)(...args)}) as typeof navigator.locks.request;},{key:DATA_KEY,prefix:RECOVERY_PREFIX,failure});const field=editor(page).getByLabel('Previsto GASTO Comida ficticia',{exact:true});await field.fill('45.67');await field.press('Tab');await page.locator('.planning-save-state[data-save-state="error"]').waitFor();assert.equal(await raw(page),before);assert.equal(await field.inputValue(),'45.67');await page.evaluate(()=>(window as any).failPlan=false);await editor(page).getByRole('button',{name:'Reintentar',exact:true}).click();await page.locator('.planning-save-state[data-save-state="saved"]').waitFor();assert.equal((await saved(page)).budgetPlans.find((p:any)=>p.code==='g').plannedAmount,45.67);}finally{await s.close()}
  });
  await t.test('autoguarda una partida fuera del catálogo al plegar y conserva su código tras recargar', async () => {
    const initial = fixture();
    initial.budgetPlans = [{ monthYear: '2028-02', type: 'GASTO', code: 'old', plannedAmount: 15 }];
    const session = await setup(false, 'dark', initial);
    const { page } = session;
    const field = editor(page).getByLabel('Previsto GASTO Partida histórica 1', { exact: true });
    try {
      await selectPlanningArea(page, 'Gastos');
      assert.equal(Number(await field.inputValue()), 15);
      await field.fill('25,50');
      await editor(page).getByRole('button', { name: 'Fuera del catálogo', exact: true }).click();
      await page.locator('.planning-save-state[data-save-state="saved"]').waitFor();
      await page.reload();
      await nav(page, 'Presupuestos');
      await editor(page).getByLabel('Mes de planificación').fill('2028-02');
      await selectPlanningArea(page, 'Gastos');
      if (!(await field.isVisible())) {
        await editor(page).getByRole('button', { name: 'Fuera del catálogo', exact: true }).click();
      }
      assert.equal(Number((await field.inputValue()).replace(',', '.')), 25.5);
      const plans = (await saved(page)).budgetPlans.filter((p: any) => p.monthYear === '2028-02' && p.code === 'old');
      assert.equal(plans.length, 1);
      assert.equal(plans[0].plannedAmount, 25.5);
    } finally {
      await session.close();
    }
  });
  await t.test('un gasto y un ingreso históricos con el mismo código conservan importes independientes', async () => {
    const initial=fixture();initial.budgetPlans=[{monthYear:'2028-02',type:'GASTO',code:'old',plannedAmount:15},{monthYear:'2028-02',type:'INGRESO',code:'old',plannedAmount:40}];
    const s=await setup(false,'dark',initial),{page}=s;
    try{
      await selectPlanningArea(page,'Gastos');const expense=editor(page).getByLabel(/^Previsto GASTO Partida histórica \d+$/);await expense.fill('25,50');await expense.press('Tab');await page.locator('.planning-save-state[data-save-state="saved"]').waitFor();
      await page.reload();await nav(page,'Presupuestos');await editor(page).getByLabel('Mes de planificación').fill('2028-02');
      await selectPlanningArea(page,'Ingresos');const income=editor(page).getByLabel(/^Previsto INGRESO Partida histórica \d+$/);assert.equal(Number(await income.inputValue()),40);await income.fill('50');await income.press('Tab');await page.locator('.planning-save-state[data-save-state="saved"]').waitFor();
      await page.reload();await nav(page,'Presupuestos');await editor(page).getByLabel('Mes de planificación').fill('2028-02');await selectPlanningArea(page,'Gastos');assert.equal(Number((await expense.inputValue()).replace(',','.')),25.5);
      const plans=(await saved(page)).budgetPlans.filter((p:any)=>p.monthYear==='2028-02'&&p.code==='old');assert.equal(plans.length,2);assert.equal(plans.find((p:any)=>p.type==='GASTO').plannedAmount,25.5);assert.equal(plans.find((p:any)=>p.type==='INGRESO').plannedAmount,50);
    }finally{await s.close();}
  });
  await t.test('conserva fotografías históricas sin crear nuevas aprobaciones',async()=>{
    const initial=fixture();const legacy=savePlanning(initial,'2028-02',[{type:'INGRESO',code:'i',amountCents:300000},{type:'GASTO',code:'g',amountCents:20000}],60000,planningScope(initial,'2028-02'),true);const photo=legacy.planningMonths![0].approval;const s=await setup(false,'dark',legacy);try{await editor(s.page).getByLabel('Previsto GASTO Comida ficticia',{exact:true}).fill('333');await savePersonalPlanning(s.page);assert.deepEqual((await saved(s.page)).planningMonths[0].approval,photo);assert.equal(await s.page.getByRole('button',{name:/aprobar|aprobación/i}).count(),0);}finally{await s.close()}
  });
  await t.test('otra pestaña no es sobrescrita por una edición local obsoleta',async()=>{
    const s=await setup();try{const {page,context}=s,field=editor(page).getByLabel('Previsto GASTO Comida ficticia',{exact:true});await field.fill('invalid');const other=await context.newPage();await other.goto(url);await nav(other,'Presupuestos');await editor(other).getByLabel('Mes de planificación').fill('2028-02');await editor(other).getByLabel('Previsto GASTO Comida ficticia',{exact:true}).fill('99');await savePersonalPlanning(other);const before=await raw(other);await field.fill('22');await field.press('Tab');await page.locator('.planning-save-state[data-save-state="error"]').waitFor();assert.equal(await raw(page),before);assert.equal(await field.inputValue(),'22');}finally{await s.close()}
  });
});
