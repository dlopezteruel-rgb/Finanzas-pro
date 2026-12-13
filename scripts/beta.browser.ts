import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium, type Locator, type Page } from 'playwright-core';
import { parseBackup } from '../src/utils/backup';
import { chooseMovementPartida, navigateModule } from './browserNavigation';

const betaFile = path.resolve('build/beta/FinanZas-Beta.html');
const original = 'Alquiler mensual vivienda habitual';
const changed = 'Alquiler de prueba modificado';

async function visit<T>(origin: string, profile: string, width: number, run: (page: Page) => Promise<T>) {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM_PATH,
    viewport: { width, height: 900 }, isMobile: width < 768, hasTouch: width < 768,
    locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', acceptDownloads: true,
    args: ['--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND'],
  });
  const unexpected: string[] = [];
  try {
    context.setDefaultTimeout(12000);
    context.on('weberror', event => unexpected.push(event.error().message));
    context.on('console', message => {
      if (message.type() === 'error') unexpected.push(message.text());
    });
    await context.route('**/*', route => {
      const request = route.request();
      if (request.method() === 'GET' && request.isNavigationRequest() &&
          [origin + '/', origin + '/?profiles=1'].includes(request.url())) return route.continue();
      unexpected.push(request.url());
      return route.abort();
    });
    await context.routeWebSocket('**/*', socket => {
      unexpected.push(socket.url());
      return socket.close();
    });
    const page = await context.newPage();
    await page.goto(origin);
    const result = await run(page);
    await assertLocal(page);
    assert.deepEqual(unexpected, []);
    return result;
  } finally {
    await context.close();
  }
}

async function assertLocal(page: Page) {
  assert.equal(await page.getByRole('button', { name: 'Sincronización' }).count(), 0);
  assert.equal(await page.getByRole('dialog', { name: 'Sincronización' }).count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
}

async function checkFeedback(page: Page) {
  // Capture exactly what would be copied or shared, without using the system clipboard or share sheet.
  const sent = await page.evaluateHandle(() => {
    const messages: unknown[] = [];
    Object.defineProperties(navigator, {
      clipboard: { value: { writeText: messages.push.bind(messages) } },
      share: { value: messages.push.bind(messages) },
    });
    return messages;
  });
  const feedback = page.getByRole('button', { name: 'Comentarios', exact: true });
  await feedback.click();
  const comment = page.locator('#beta-comment');
  await comment.fill('Prueba local sin datos personales');
  await page.keyboard.press('Escape');
  await feedback.click();
  assert.equal(await comment.inputValue(), 'Prueba local sin datos personales');
  const expected = 'FinanZas Beta · Inicio · Sugerencia\nPrueba local sin datos personales';
  await page.getByRole('button', { name: 'Copiar comentario', exact: true }).click();
  await page.getByRole('button', { name: 'Compartir', exact: true }).click();
  assert.deepEqual(await sent.jsonValue(), [expected, { text: expected }]);
  await sent.dispose();
  await page.keyboard.press('Escape');
}

async function openCurrentMovements(page: Page, description: string) {
  await page.locator('.compact-bars').waitFor();
  await assertLocal(page);
  await navigateModule(page, 'Cuentas');
  await page.locator('.wallet-cards').getByRole('heading', { name: /^Openbank$/i }).waitFor();
  assert.equal(await page.locator('.wallet-cards > div').count(), 5);
  await navigateModule(page, 'Movimientos');
  // A toolbar can fit the viewport while its action buttons cover the wallet filter.
  const toolbar = page.locator('.movement-toolbar');
  await toolbar.scrollIntoViewIfNeeded();
  const overlapped = await toolbar.locator('input, button, select').evaluateAll(elements => {
    const boxes = elements.map(element => element.getBoundingClientRect());
    return boxes.some((rect, index) => boxes.slice(index + 1).some(other =>
      rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top));
  });
  assert.equal(overlapped, false, 'Los controles de movimientos deben tener espacio propio');
  await page.locator('.movement-period').selectOption('selected');
  await page.locator('.transactions-view[data-ledger-results="17"]').waitFor();
  await page.getByRole('button', { name: 'Editar movimiento ' + description, exact: true }).waitFor();
  await assertLocal(page);
}

async function editMovement(page: Page) {
  await page.getByRole('button', { name: 'Editar movimiento ' + original, exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Movimiento', exact: true });
  await form.getByLabel('Concepto', { exact: true }).fill(changed);
  await form.getByLabel('Importe Total (€)', { exact: true }).fill('123.45');
  await form.getByRole('button', { name: 'Guardar Cambios', exact: true }).click();
  await form.waitFor({ state: 'hidden' });
  const row = page.locator('[data-transaction-id]').filter({ hasText: changed });
  await row.waitFor();
  assert.match(await row.innerText(), /123,45/);
  assert.equal(await page.getByText(original, { exact: true }).count(), 0);
  await assertLocal(page);
}

async function downloadCopy(page: Page, button: Locator) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const buffer = await readFile(await download.path());
  const { exportedAt, ...data } = parseBackup(buffer.toString('utf8'));
  return { buffer, data };
}

async function exportCopy(page: Page, source: 'options' | 'banner' = 'options') {
  if (source === 'options') await page.getByRole('button', { name: 'Opciones y datos', exact: true }).click();
  const name = source === 'options' ? 'Exportar JSON' : 'Descargar copia de seguridad';
  return downloadCopy(page, page.getByRole('button', { name, exact: true }));
}

async function reviewCopy(page: Page, buffer: Buffer, source: 'options' | 'welcome' = 'options') {
  if (source === 'options') await page.getByRole('button', { name: 'Opciones y datos', exact: true }).click();
  const name = source === 'options' ? 'Importar JSON' : 'Importar copia';
  const [file] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name, exact: true }).click(),
  ]);
  await file.setFiles({ name: 'ensayo.json', mimeType: 'application/json', buffer });
  const confirm = page.getByRole('button', { name: 'Confirmar sustitución', exact: true });
  await confirm.waitFor();
  return confirm;
}

async function startPersonal(page: Page) {
  await page.getByLabel('Nombre de la cuenta', { exact: true }).fill('Cuenta de prueba');
  await page.getByLabel('Saldo inicial (€)', { exact: true }).fill('320.15');
  await page.getByRole('button', { name: /Empezar desde cero/ }).click();
  const { data } = await exportCopy(page);
  assert.deepEqual(data.transactions, []);
  assert.deepEqual(data.contacts, []);
  assert.deepEqual(data.loans, []);
  assert.deepEqual(data.budgetPlans, []);
  assert.equal(data.wallets.length, 1);
  assert.equal(data.wallets[0].name.toUpperCase(), 'CUENTA DE PRUEBA');
  assert.equal(data.wallets[0].initialBalance, 320.15);
  await page.getByRole('button', { name: 'Añadir', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Movimiento', exact: true });
  await form.waitFor();
  await chooseMovementPartida(page);
  await form.getByLabel('Concepto', { exact: true }).fill('Primer gasto de prueba');
  await form.getByLabel('Importe Total (€)', { exact: true }).fill('8.25');
  await form.getByRole('button', { name: 'Guardar Movimiento', exact: true }).click();
  await form.waitFor({ state: 'hidden' });
  const saved = (await exportCopy(page, 'banner')).data;
  assert.equal(saved.transactions.length, 1);
  assert.equal(saved.transactions[0].description, 'Primer gasto de prueba');
  assert.equal(saved.transactions[0].wallet, data.wallets[0].name);
  assert.equal(saved.transactions[0].amount, 8.25);
  return saved;
}

async function checkSalaryAndBudgets(page: Page) {
  const button = (root:Page|Locator, name:string|RegExp) => root.getByRole('button', { name, exact:typeof name==='string' });
  const budgets = button(page.getByRole('navigation', { name:'Navegación principal' }).filter({visible:true}), /^Presupuestos/);
  const form = page.getByRole('dialog',{ name:'Movimiento',exact:true });
  const forecast = form.getByLabel('Prever este cobro cada mes');
  const enter = async (income:boolean, name:string, amount:string, label:RegExp) => {
    await button(page,'Añadir').click();
    await button(form,income?'Ingreso':'Gasto').click();
    await form.getByLabel('Importe Total (€)',{exact:true}).fill(amount);
    await button(form,/Seleccionar partida presupuestaria/).click();
    const list = form.getByRole('listbox');
    if (income) {
      await form.getByRole('combobox').filter({visible:true}).and(form.locator('input')).fill('nomina');
    } else {
      await button(form,'¿Dónde pongo una cena?').click();
      for (const text of ['Alimentación','Ocio','Viajes']) {
        await list.getByRole('option').filter({hasText:text}).first().waitFor();
      }
    }
    await list.getByRole('option').filter({hasText:label}).click();
    await form.getByLabel('Concepto',{exact:true}).fill(name);
    if (income) {
      assert.equal(await forecast.isChecked(),false);
      await forecast.check();
      await form.getByLabel('Día de cobro',{exact:true}).selectOption('31');
      await form.getByText(/Primera previsión/).waitFor();
    } else assert.equal(await forecast.count(),0);
    await button(form,'Guardar Movimiento').click();
    await form.waitFor({state:'hidden'});
    assert.equal(await budgets.locator('.nav-badge').count(),0);
  };
  await button(page,'Empezar desde cero').click();
  await enter(true,'Nómina de prueba','2000',/Fijo/i);
  await enter(false,'Cena de trabajo','16',/Alimentación/);
  await enter(false,'Cena de cumpleaños','24',/Ocio/);
  await page.reload();
  const {data} = await exportCopy(page,'banner');
  assert.deepEqual(data.transactions.map(t=>t.code).sort(),['L.001.001','P.001.003','V.001.002']);
  assert.equal(data.budgetPlans.length,0);
  assert.deepEqual(data.intelligentFinance?.recurringRules.map(r=>[r.day,r.amountCents]),[[31,200000]]);
  await navigateModule(page,'Movimientos');
  await page.locator('.movement-period').selectOption('selected');
  await button(page,'Editar movimiento Nómina de prueba').click();
  await form.getByText(/Ya hay una previsión mensual/).waitFor();
  assert.equal(await forecast.count(),0);
  await button(form,'Guardar Cambios').click();
  await form.waitFor({state:'hidden'});
  await budgets.click();
  await page.getByText(/Sin límites de gasto este mes/).waitFor();
  const dining = page.locator('[data-partida="GASTO:V.001.002"]');
  assert.equal(await dining.locator('.compact-remaining').innerText(),'—');
  const limit = async (amount:string) => {
    await dining.locator('.compact-amount').click();
    const input = dining.locator('.compact-amount-editor input');
    await input.fill(amount);
    await input.press('Enter');
    await input.waitFor({state:'hidden'});
  };
  await limit('10');
  const alert = page.locator('.budget-alerts');
  await alert.locator('summary').click();
  assert.equal(await budgets.locator('.nav-badge').innerText(),'1');
  assert.match(await budgets.getAttribute('aria-description') ?? '',/1 partida superó/);
  assert.match(await alert.locator('li').innerText(),/Comer fuera/);
  await limit('16');
  assert.equal(await budgets.locator('.nav-badge').count(),0);
  assert.equal(await alert.count(),0);
  assert.equal((await exportCopy(page,'banner')).data.intelligentFinance?.recurringRules.length,1);
}

async function checkGettingStarted(page:Page) {
  const button=(root: Locator|Page,name:string|RegExp)=>root.getByRole('button',{name,exact:typeof name==='string'});
  const guide=page.locator('.first-steps');
  const form=page.getByRole('dialog',{name:'Movimiento',exact:true});
  const help=button(page,'Ayuda de esta pantalla');
  const map=page.locator('.beta-explore');
  await button(page,'Empezar desde cero').click();
  await guide.locator('h1').waitFor();
  const before=(await exportCopy(page,'banner')).data;
  assert.equal(await page.locator('.home-charts').count(),0);
  await button(guide,'Ingreso').click();
  await button(guide,'Añadir').click();
  const more=button(form,/^Más opciones/);
  await more.waitFor();
  assert.equal(await more.getAttribute('aria-expanded'),'false');
  assert.equal(await button(form,'Ingreso').getAttribute('aria-pressed'),'true');
  await button(form,'Nómina').click();
  await form.getByLabel('Prever este cobro cada mes').check();
  await more.click();
  await form.getByLabel('Estado',{exact:true}).selectOption('false');
  await more.click();
  assert.match(await more.innerText(),/Pendiente/);
  await button(form,'Cancelar').click();
  await button(guide,'Ver panel completo').click();
  await page.reload();
  await page.locator('.home-kpis').waitFor();
  assert.equal(await guide.count(),0);
  await help.click();
  await button(page.locator('.context-help'),'Primeros pasos').click();
  await guide.waitFor();
  assert.deepEqual((await exportCopy(page,'banner')).data,before,'Practicar, cancelar y abrir la guía no crea datos');

  await button(guide,'Añadir').click();
  await form.getByLabel('Importe Total (€)',{exact:true}).fill('23.40');
  await button(form,'Supermercado').click();
  await button(form,'Guardar Movimiento').click();
  await form.waitFor({state:'hidden'});
  await page.reload();
  await button(guide,'Ver en Movimientos').click();
  const row=page.locator('[data-focused-transaction="true"]');
  await row.waitFor();
  assert.match(await row.innerText(),/23,40/);
  await button(row,/^Editar movimiento/).click();
  await form.getByLabel('Concepto',{exact:true}).fill('Compra de prueba');
  await button(form,'Guardar Cambios').click();
  await form.waitFor({state:'hidden'});
  await button(guide,'Ver presupuestos').click();
  await button(guide,'Ir al importe').click();
  const item=page.locator('[data-partida="GASTO:V.001.001"]');
  assert.equal(await item.locator('.compact-amount:focus').count(),1);
  await page.keyboard.press('Enter');
  await item.locator('input').fill('100');
  await item.locator('input').press('Enter');
  await button(guide,'Explorar herramientas').click();
  assert.equal(await map.locator('button').count(),10);
  await map.locator('summary').filter({hasText:'Organizar el mes'}).click();
  await button(map,'Planificación').click();
  await page.locator('#budget-panel-planning').waitFor();
  await help.click();
  await map.locator('summary').filter({hasText:'Organizar el mes'}).click();
  await button(map,'Movimientos periódicos').click();
  await page.locator('#app-content[data-module="transactions"]').waitFor();
  assert.equal(await button(page,'Movimientos periódicos').getAttribute('aria-pressed'),'true');
  await page.reload();
  await page.locator('.home-kpis').waitFor();
  assert.equal(await guide.count(),0);
  const after=(await exportCopy(page,'banner')).data;
  assert.deepEqual(after.transactions.map(t=>[t.code,t.amount,t.description]),[['V.001.001',23.4,'Compra de prueba']]);
  assert.deepEqual(after.budgetPlans.map(p=>[p.code,p.plannedAmount]),[['V.001.001',100]]);
  assert.equal(after.intelligentFinance?.recurringRules.length ?? 0,0);
}

test('Beta web con almacenamiento por perfil y copias locales', async t => {
  const html = await readFile(betaFile, 'utf8');
  let served = html;
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(served);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const profiles = await mkdtemp(path.join(tmpdir(), 'finanzas-beta-test-'));
  t.after(() => rm(profiles, { recursive: true, force: true, maxRetries: 5 }));

  for (const width of [360,1280]) {
    await t.test('Guía opcional, edición, límite y acceso directo a herramientas a '+width+' px', async () => {
      await visit(origin,path.join(profiles,'primeros-pasos-'+width),width,checkGettingStarted);
    });
    await t.test('Nómina, cenas y avisos solo con límites fijados a '+width+' px', async () => {
      await visit(origin,path.join(profiles,'nomina-'+width),width,checkSalaryAndBudgets);
    });
  }

  await t.test('La cuenta sin movimientos persiste y el aviso semanal respeta el cierre', async () => {
    await visit(origin, path.join(profiles, 'primer-dia'), 320, async page => {
      const start = page.getByRole('button', { name: 'Empezar desde cero' });
      const balance = page.getByLabel('Saldo inicial (€)');
      await balance.fill('14,056');
      await start.click();
      await page.getByRole('alert').filter({ hasText: /decimales/ }).waitFor();
      await balance.fill('-1.234,56');
      await start.click();
      const before = (await exportCopy(page, 'banner')).data;
      assert.equal(before.wallets[0].initialBalance, -1234.56);
      assert.equal(before.transactions.length, 0);
      const reminder = page.locator('.beta-reminder');
      assert.equal(await reminder.count(), 0);
      await page.clock.setFixedTime(new Date(Date.now() + 8 * 86400000));
      await page.reload();
      await reminder.waitFor();
      await reminder.getByRole('button').click();
      await page.reload();
      assert.deepEqual((await exportCopy(page, 'banner')).data, before);
      assert.equal(await reminder.count(), 0);
      await page.getByRole('button', { name: 'Opciones y datos' }).click();
      await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
      await page.getByRole('button', { name: 'Usar datos de ejemplo' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await page.getByRole('button', { name: 'Cancelar' }).click();
      assert.deepEqual((await exportCopy(page, 'banner')).data, before);
    });
  });

  await t.test('Sin bloqueo transaccional se impide comenzar en modo desechable', async () => {
    await visit(origin, path.join(profiles, 'bloqueado'), 390, async page => {
      await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
      await page.reload();
      await page.getByRole('alert').filter({ hasText: /guardado está bloqueado/i }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Empezar desde cero' }).isDisabled(), true);
      assert.equal(await page.getByRole('button', { name: 'Usar datos de ejemplo' }).isDisabled(), true);
    });
  });

  await t.test('La segunda pestaña no puede sustituir la cuenta recién creada', async () => {
    await visit(origin, path.join(profiles, 'dos-pestanas'), 390, async first => {
      const start = first.getByRole('button', { name: 'Empezar desde cero' });
      await start.waitFor();
      const other = await first.context().newPage();
      await other.goto(origin);
      const draft = other.getByLabel('Nombre de la cuenta', { exact: true });
      await draft.fill('Cuenta sin guardar');
      await start.click();
      const { data } = await exportCopy(first, 'banner');
      assert.equal(data.wallets.length, 1);
      assert.equal(data.wallets[0].name, 'MI CUENTA');
      assert.equal(data.wallets[0].initialBalance, 0);
      await other.getByRole('alert').filter({ hasText: /guardado está bloqueado/i }).waitFor();
      assert.equal(await draft.inputValue(), 'Cuenta sin guardar');
      for (const name of ['Empezar desde cero', 'Usar datos de ejemplo', 'Importar copia']) {
        assert.equal(await other.getByRole('button', { name, exact: true }).isDisabled(), true);
      }
      await other.getByRole('button', { name: /Recargar datos/i }).click();
      assert.deepEqual((await exportCopy(other, 'banner')).data, data);
      await assertLocal(other);
    });
  });

  for (const width of [320, 390, 1440]) {
    await t.test(`${width} px: edición y reapertura después de cerrar el navegador`, async () => {
      const profile = path.join(profiles, 'ejemplos-' + width);
      served = html;
      await visit(origin, profile, width, async page => {
        const start = page.getByRole('button', { name: /Usar datos de ejemplo/ });
        await start.waitFor();
        await assertLocal(page);
        await start.click();
        await page.getByRole('button',{name:'Usar mis datos'}).click();
        await page.getByRole('button',{name:'Cancelar',exact:true}).click();
        await checkFeedback(page);
        await openCurrentMovements(page, original);
        await editMovement(page);
      });

      const releaseTitle = 'FinanZas · Nueva versión de prueba';
      // The app localizes document.title after mount. Keep a marker on the title element itself.
      served = html.replace(/<title>[^<]+<\/title>/, '<title data-release="2">' + releaseTitle + '</title>');
      const copy = await visit(origin, profile, width, async page => {
        assert.equal(await page.locator('head title').getAttribute('data-release'), '2');
        if (width === 390) await page.goto(origin + '/?profiles=1');
        await openCurrentMovements(page, changed);
        const backup = await exportCopy(page, width < 768 ? 'banner' : 'options');
        assert.equal(backup.data.transactions.filter(row => row.description === changed && row.amount === 123.45).length, 1);
        return backup;
      });
      if (width !== 390) return;

      const target = path.join(profiles, 'perfil-vacio');
      const personal = await visit(origin, target, 1440, startPersonal);
      await visit(origin, target, 1440, async page => {
        assert.deepEqual((await exportCopy(page)).data, personal);
        await reviewCopy(page, copy.buffer);
        await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
        assert.deepEqual((await exportCopy(page)).data, personal);
        const confirm = await reviewCopy(page, copy.buffer);
        await confirm.click();
        // The confirmation button changes its name before the transaction actually commits.
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        await page.reload();
        await openCurrentMovements(page, changed);
        assert.deepEqual((await exportCopy(page)).data, copy.data);
        await page.getByRole('button', { name: 'Opciones y datos', exact: true }).click();
        await page.getByRole('button', { name: 'Copias de recuperación', exact: true }).click();
        const previous = await downloadCopy(page, page.getByRole('dialog').getByRole('button', { name: /^Descargar / }));
        assert.deepEqual(previous.data, personal);
        await page.keyboard.press('Escape');
      });
      await visit(origin, path.join(profiles, 'primera-importacion'), 390, async page => {
        const confirm = await reviewCopy(page, copy.buffer, 'welcome');
        await confirm.click();
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        await page.reload();
        await openCurrentMovements(page, changed);
        assert.deepEqual((await exportCopy(page, 'banner')).data, copy.data);
      });
    });
  }
});
