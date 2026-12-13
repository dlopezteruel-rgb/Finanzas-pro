import type { Page, Locator } from 'playwright-core';
/** Navigate through the same accessible controls a user sees, including mobile More. */
export async function navigateModule(page: Page, name: string, budget:'planning'|'catalog'='planning') {
  const navigation = page.getByRole('navigation', { name: 'Navegación principal' }).filter({ visible: true });
  await navigation.waitFor({ state: 'visible' });
  const button = navigation.getByRole('button', { name: new RegExp(`^(?:\\d+\\s*)?${name}(?:\\s*\\d+)?$`) });
  if (['Contactos', 'Deudas', 'Asistente'].includes(name) && await button.count() === 0) {
    await navigation.getByRole('button', { name: /^Más(?:\s*\d+)?$/ }).click();
    await page.getByRole('dialog', { name: 'Más opciones', exact: true }).getByRole('button', { name: new RegExp(`^${name}(?:\\s*\\d+)?$`) }).click();
  } else await button.first().click();
  // Regression journeys which edit a plan explicitly open its tab. The product
  // now opens the compact items screen by default; dedicated tests cover that.
  if(name==='Presupuestos'&&budget==='planning')await page.getByRole('tab',{name:'Planificación financiera',exact:true}).click();
}

/** Select the visible planning area through its public keyboard/touch control. */
export async function selectPlanningArea(page: Page, name: 'Gastos' | 'Ingresos' | 'Multiperiodo') {
  const planningTab=page.getByRole('tab',{name:'Planificación financiera',exact:true});
  if(await planningTab.getAttribute('aria-selected')!=='true')await planningTab.click();
  const tabs = page.getByRole('tablist', {name: 'Áreas de planificación', exact: true});
  await tabs.waitFor();
  const tab = tabs.getByRole('tab', {name: new RegExp(`^${name}(?: · Revisar importes)?$`)});
  if(name==='Multiperiodo'){await page.locator('.planning-automation-strip').scrollIntoViewIfNeeded();const carry=page.locator('.planning-carry-history');if(await carry.count()&&await carry.getAttribute('open')===null)await carry.locator('summary').click();return;}
  await tab.click();
}

/** Legacy regression fixtures now explicitly choose their intended movement category. */
export async function chooseMovementPartida(target:Page|Locator){
  const page='page' in target?target.page():target;
  const dialog=page.getByRole('dialog',{name:'Movimiento',exact:true});if(!await dialog.count())return;
  const trigger=dialog.getByRole('button',{name:'Seleccionar partida presupuestaria',exact:false});
  if(!['Selecciona una partida','Ver todas las categorías'].includes((await trigger.innerText()).trim()))return;
  await trigger.click();const options=dialog.getByRole('listbox').getByRole('option'),restaurant=options.filter({hasText:/Comer fuera/}).first();
  if(await restaurant.count())await restaurant.click();else if(await options.count())await options.first().click();else await page.keyboard.press('Escape');
}

/** A real guarded finance commit for stale-tab tests; UI theme/language must never be revision generators. */
export async function concurrentFinancialEdit(page:Page,expectConflict=false){
  await navigateModule(page,'Cuentas');
  await page.getByRole('button',{name:'Nueva Cuenta',exact:true}).click();
  const form=page.getByRole('dialog',{name:'Cartera',exact:true});
  const name=`Cuenta de concurrencia ${crypto.randomUUID().slice(0,8)}`;
  await form.getByLabel('Nombre de la cuenta',{exact:true}).fill(name);
  await form.locator('button[type=submit]').click();
  if(expectConflict){
    const error=form.getByRole('alert');await error.waitFor();
    if(!/Otra pestaña/.test(await error.innerText()))throw Error('A real stale financial edit must be rejected by the original revision guard.');
    if(await form.getByLabel('Nombre de la cuenta',{exact:true}).inputValue()!==name)throw Error('The rejected edit must preserve its fields.');
    await page.keyboard.press('Escape');await form.waitFor({state:'hidden'});
  }else await form.waitFor({state:'hidden'});
}

/** Wait for the public automatic-save acknowledgement; never patch finance storage. */
export async function savePersonalPlanning(page:Page){
  await page.locator('.personal-planning').getByRole('heading',{name:'Planificación financiera',exact:true}).click();
  await page.locator('.planning-save-state[data-save-state="saved"]').waitFor();
}
