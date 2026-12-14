import assert from 'node:assert/strict';
import type {Page} from 'playwright-core';
import type {FinanceData} from '../src/utils/backup';
import {saveSharedTransaction,splitExactly} from '../src/utils/sharedExpenses';
import {navigateModule,selectPlanningArea} from './browserNavigation';

export function withContactRows(data:FinanceData):FinanceData {
  data={...data,contacts:[
    {createdAt:'2026-11-01',id:'row-carlos',name:'Carlos Ruiz',phoneOrEmail:'carlos.ficticio@example.test',notes:'Compañero de piso / Viajes'},
    {createdAt:'2026-11-01',id:'row-elena',name:'Elena Gómez',phoneOrEmail:'+34 600 000 000',notes:'Amiga cenas y ocio'},
    {createdAt:'2026-11-01',id:'row-marcos',name:'Marcos Alonso',phoneOrEmail:'marcos.ficticio@example.test',notes:'Fútbol y planes deportivos'},
    ...data.contacts,
  ]};
  for(const [code,amount,description] of [['V.001.001',12345.68,'Cena restaurante viernes con amigos, descripción larga de prueba'],['P.003.001',50,'Compra de ropa y chaqueta compartida']] as const){
    const item=data.budgetGroups.flatMap(g=>g.partidas).find(p=>p.code===code)!;
    data=saveSharedTransaction(data,{type:'GASTO',code,categoryName:item.groupName,subcategoryName:item.name,amount,date:'2026-11-09',description,wallet:data.wallets[0].name,processed:true,splitInfo:splitExactly(amount,[data.contacts[0]],data.wallets[0].id)});
  }
  return data;
}

export async function checkWorkspaceRefinements(page:Page,width:number,screen:(label:string)=>Promise<void>){
  await navigateModule(page,'Presupuestos','catalog');
  for(const type of ['Gastos','Ingresos']){
    await page.locator('.compact-heading').getByRole('button',{name:type,exact:true}).click();
    const count=await page.locator('.compact-budget-family').count();assert.ok(count>0);
    await page.getByRole('button',{name:'Contraer todos',exact:true}).click();
    assert.equal(await page.locator('.compact-partida-row:visible').count(),0);
    assert.equal(await page.locator('.compact-budget-family:visible').count(),count);
    await page.getByRole('button',{name:'Desplegar todos',exact:true}).click();
    const row=page.locator('.compact-partida-row').first(),code=(await row.getAttribute('data-partida'))!.split(':')[1];
    const group=row.locator('xpath=ancestor::section[1]'),total=await group.locator('.compact-family-row .compact-planned').innerText();
    const filter=page.getByRole('searchbox',{name:'Filtrar grupos o partidas',exact:true});await filter.fill(code);
    assert.equal(await page.locator('.compact-partida-row').count(),1);
    assert.equal(await page.locator('.compact-family-row .compact-planned').innerText(),total,'Search does not recalculate group totals');
    assert.equal(await page.locator('.compact-partida-row').evaluate(el=>getComputedStyle(el).backgroundColor===getComputedStyle(el.closest('section')!.querySelector('.compact-family-row')!).backgroundColor),false);
    await filter.fill('zz-sin-coincidencias-zz');await page.getByRole('status').getByText('Sin coincidencias',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Limpiar filtro',exact:true}).click();assert.equal(await page.locator('.compact-budget-family').count(),count);
  }
  await page.locator('.compact-heading').getByRole('button',{name:'Gastos',exact:true}).click();
  await navigateModule(page,'Contactos');await page.getByRole('button',{name:'Detalle de Carlos Ruiz',exact:true}).click();
  const first=(await page.locator('[data-contact-id="row-carlos"]').boundingBox())!,second=(await page.locator('[data-contact-id="row-elena"]').boundingBox())!;
  assert.ok(second.y>=first.y+first.height,'Each contact has its own full-width row');
  assert.ok(second.height<150,'Closed contacts do not stretch to match expanded details');
  assert.equal(await page.locator('.contact-money:visible').evaluateAll(nodes=>nodes.every(el=>{const style=getComputedStyle(el),box=el.getBoundingClientRect();return style.whiteSpace==='nowrap'&&box.height<35&&box.right<=innerWidth;})),true,'Currency amounts remain on one line and inside the screen');
  await screen('contactos-detalle');
  await page.getByTitle('Editar importe de la deuda',{exact:true}).first().click();await page.getByRole('dialog',{name:'Corregir deuda',exact:true}).waitFor();await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Saldar deuda',exact:true}).first().click();await page.getByRole('dialog',{name:'Liquidación',exact:true}).waitFor();await page.keyboard.press('Escape');
  await navigateModule(page,'Movimientos');const toolbar=page.locator('.movement-toolbar');
  assert.ok((await toolbar.boundingBox())!.height<=(width>=1280?116:width>=768?165:255),'Filters form a compact toolbar');
  const results=await page.locator('.transactions-view').getAttribute('data-ledger-results');
  await page.getByLabel('Buscar movimientos',{exact:true}).fill('Cena restaurante');assert.equal(await page.locator('.transactions-view').getAttribute('data-ledger-results'),'1');
  await page.getByLabel('Buscar movimientos',{exact:true}).fill('');assert.equal(await page.locator('.transactions-view').getAttribute('data-ledger-results'),results);
  const opener=toolbar.getByRole('button',{name:'Gráficos de Movimientos',exact:true});await opener.click();
  const panel=page.getByRole('dialog',{name:'Gráficos de Movimientos',exact:true});await panel.waitFor();await panel.locator('.finance-chart:visible').waitFor();
  assert.equal(await panel.locator('.finance-chart:visible').count(),1);
  await panel.locator('.chart-filter-settings>summary').click();
  await panel.getByLabel('Granularidad de gráficos',{exact:true}).selectOption('week');
  await panel.locator('.chart-filter-settings>summary').click();
  await panel.getByRole('button',{name:'Balance',exact:true}).click();assert.equal(await panel.locator('[data-chart-preset="balance"] .finance-chart').isVisible(),true);
  await panel.getByRole('button',{name:'Distribución',exact:true}).click();await panel.locator('[data-chart-preset="distribution"] svg').waitFor();
  assert.equal(await panel.locator('.finance-chart:visible').count(),1);
  await screen('graficos-lateral');
  const bounds=(await panel.boundingBox())!;assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1);
  await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
  assert.equal(await opener.evaluate(el=>el===document.activeElement),true,'Closing returns focus to the charts button');
  assert.equal(await page.locator('#root').evaluate(el=>(el as HTMLElement).inert),false,'Closing releases the application');
  await opener.click();await panel.waitFor();assert.equal(await panel.getByLabel('Granularidad de gráficos',{exact:true}).inputValue(),'week');assert.equal(await panel.getByRole('button',{name:'Distribución',exact:true}).getAttribute('aria-pressed'),'true');
  await panel.getByRole('button',{name:'Cerrar',exact:true}).click();
}

export async function checkPlanningFolding(page:Page){
  for(const type of ['Gastos','Ingresos'] as const){
    await selectPlanningArea(page,type);
    const block=page.locator('.planning-card:visible').filter({has:page.getByRole('button',{name:'Contraer todos',exact:true})});
    const count=await block.locator('.planning-family:visible').count();assert.ok(count>0);
    await block.getByRole('button',{name:'Desplegar todos',exact:true}).click();
    const input=block.getByRole('textbox').first(),original=await input.inputValue();await input.fill('567,89');
    await block.getByRole('button',{name:'Contraer todos',exact:true}).click();
    assert.equal(await block.locator('.planning-family:visible').count(),count,'Collapse all preserves every group heading');
    assert.equal(await block.locator('.planning-family-content:visible').count(),0);
    assert.equal(await block.locator('.planning-block-content').isVisible(),true);
    await block.getByRole('button',{name:'Desplegar todos',exact:true}).click();assert.equal(await input.inputValue(),'567,89','Collapse preserves the unsaved draft');await input.fill(original);
  }
}
