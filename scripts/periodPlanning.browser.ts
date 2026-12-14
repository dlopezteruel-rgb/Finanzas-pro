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
import { navigateModule } from './browserNavigation';

const button = (root: Locator | Page, name: string) => root.getByRole('button', { name, exact: true });

async function backup(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Descargar copia de seguridad').click()]);
  const { exportedAt, ...data } = parseBackup(await readFile(await file.path(), 'utf8'));
  return data;
}

type Snapshot = Awaited<ReturnType<typeof backup>>;

function amounts(snapshot: Snapshot) {
  return new Map(snapshot.budgetPlans.map(p => [p.type + ':' + p.code + '/' + p.monthYear, p.plannedAmount]));
}

function rest({ version, budgetPlans, planningMonths, ...other }: Snapshot) {
  return other;
}

async function checkPeriods(page: Page) {
  const catalog = page.locator('#budget-panel-catalog'), plan = page.locator('#budget-panel-planning');
  const open = plan.locator('.period-open'), period = plan.locator('.period-planner');
  const start = period.getByLabel('Mes inicial', { exact: true });
  const count = period.getByLabel('Número de meses', { exact: true });
  const saved = period.locator('.planning-save-state[data-save-state="saved"]');
  // The same code occurs in both sections. Updating one must leave the other intact.
  const expense = 'GASTO:F.001.001', income = 'INGRESO:F.001.001';
  const line = (id: string) => period.locator('.period-line[data-partida="' + id + '"]');
  const cell = (id: string, month: string) => line(id).locator('input[data-month="' + month + '"]');
  const amount = async (input: Locator) => Number((await input.inputValue()).replace(',', '.'));
  const checkColumns = async (length: number, first = '2029-11') => {
    assert.equal(await count.inputValue(), String(length));
    const [year, month] = first.split('-').map(Number);
    const months = Array.from({ length }, (_, i) => new Date(Date.UTC(year, month - 1 + i)).toISOString().slice(0, 7));
    const fields = line(expense).locator('input[data-month]');
    await fields.last().waitFor();
    assert.deepEqual(await fields.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-month'))), months);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'La tabla puede desplazarse horizontalmente sin ensanchar la página');
  };
  const edit = async (id: string, month: string, value: string) => {
    const field = cell(id, month);
    await field.fill(value);
    await field.blur();
    await saved.waitFor();
  };

  await button(page, 'Usar datos de ejemplo').click();
  await navigateModule(page, 'Presupuestos', 'catalog');
  await catalog.locator('.compact-partida-row').first().waitFor();
  assert.equal(await catalog.locator('.period-open').count(), 0);
  const before = await backup(page);
  await page.locator('#budget-tab-planning').click();
  await open.click();
  assert.equal(await start.inputValue(), '2029-11');
  assert.deepEqual(await count.locator('option').evaluateAll(nodes => nodes.map(n => n.getAttribute('value'))),
    Array.from({ length: 12 }, (_, i) => String(i + 1)));
  await checkColumns(3);
  await count.selectOption('1');
  await checkColumns(1);
  await button(period, 'Bimestral').click();
  await checkColumns(2);
  await count.selectOption('7');
  await checkColumns(7);
  await button(period, 'Anual').click();
  await checkColumns(12);
  const last = cell(expense, '2030-10');
  await last.click();
  assert.ok(await last.evaluate(el => el === document.activeElement), 'Se puede alcanzar y editar el mes 12');
  await start.fill('2030-02');
  await checkColumns(12, '2030-02');
  await start.fill('2029-11');
  await button(period, 'Trimestral').click();
  await checkColumns(3);

  assert.equal(await amount(cell(expense, '2029-11')), 980);
  const first = cell(expense, '2029-11');
  await first.fill('990,75');
  await saved.waitFor();
  assert.ok(await first.evaluate(el => el === document.activeElement), 'El autoguardado conserva el foco');
  await edit(expense, '2029-12', '1050,25');
  await line(expense).locator('.period-fill').click();
  const dialog = page.getByRole('dialog').filter({ has: page.locator('.period-apply') });
  await dialog.locator('input[inputmode=decimal]').fill('965,50');
  await dialog.locator('.period-apply').click();
  await dialog.waitFor({ state: 'hidden' });
  await saved.waitFor();
  const checkExpenses = async () => {
    assert.equal(await amount(cell(expense, '2029-11')), 990.75);
    assert.equal(await amount(cell(expense, '2029-12')), 1050.25);
    assert.equal(await amount(cell(expense, '2030-01')), 965.5);
  };
  await checkExpenses();
  await button(period, 'Ingresos').click();
  await edit(income, '2029-12', '72,20');
  await period.locator('.period-close').click();
  await period.waitFor({ state: 'hidden' });
  await plan.getByRole('tab', { name: 'Gastos', exact: true }).click();
  assert.equal(await amount(plan.locator('[data-partida="' + expense + '"] .compact-planned input')), 990.75);

  const expected = amounts(before);
  expected.set(expense + '/2029-11', 990.75);
  expected.set(expense + '/2029-12', 1050.25);
  expected.set(expense + '/2030-01', 965.5);
  expected.set(income + '/2029-12', 72.2);
  const after = await backup(page);
  assert.deepEqual(amounts(after), expected, 'Solo cambian los cuatro previstos elegidos');
  assert.deepEqual(after.planningMonths?.map(m => m.monthYear).sort(), ['2029-11', '2029-12', '2030-01']);
  assert.ok(after.planningMonths?.every(m => m.savingsCents === 0 && !m.approval));
  assert.deepEqual(rest(after), rest(before), 'Los demás datos financieros se conservan');
  await page.reload();
  await navigateModule(page, 'Presupuestos');
  await open.click();
  await button(period, 'Gastos').click();
  await checkExpenses();
  await button(period, 'Ingresos').click();
  assert.equal(await amount(cell(income, '2029-12')), 72.2);
  await period.locator('.period-close').click();
  assert.deepEqual(await backup(page), after, 'Reabrir y consultar conserva los importes y sus revisiones');

  await open.click();
  await button(period, 'Gastos').click();
  await first.fill('-5');
  const invalid = period.locator('.planning-save-state[data-save-state="invalid"]');
  await invalid.waitFor();
  const close = period.locator('.period-close');
  if (await close.isEnabled()) await close.click();
  assert.ok(await invalid.isVisible(), 'Un importe negativo impide volver al mes');
  assert.equal(await first.inputValue(), '-5');
  await period.locator('.period-restore').click();
  await saved.waitFor();
  await checkExpenses();

  await line(expense).locator('.period-fill').click();
  await dialog.locator('input[inputmode=decimal]').fill('810,35');
  const apply = dialog.locator('.period-apply'), overwrite = dialog.getByRole('checkbox');
  assert.ok(!await overwrite.isChecked());
  assert.ok(await apply.isDisabled(), 'No hay huecos libres y todavía no se ha permitido sustituir importes');
  await overwrite.check();
  assert.ok(await apply.isEnabled());
  await apply.click();
  await dialog.waitFor({ state: 'hidden' });
  await saved.waitFor();
  for (const month of ['2029-11', '2029-12', '2030-01']) {
    assert.equal(await amount(cell(expense, month)), 810.35);
    expected.set(expense + '/' + month, 810.35);
  }
  await close.click();
  const replaced = await backup(page);
  assert.deepEqual(amounts(replaced), expected, 'La sustitución respeta los ingresos y el resto de gastos');
  assert.deepEqual(rest(replaced), rest(after));
  const revisions = (snapshot: Snapshot, increment = 0) => new Map(snapshot.planningMonths?.map(m =>
    [m.monthYear, { ...m, revision: m.revision + increment }] as const));
  assert.deepEqual(revisions(replaced), revisions(after, 1), 'Solo se registra una nueva revisión por mes');
}

test('Planificación de 1 a 12 meses, edición, relleno y recarga', async t => {
  const html = await readFile('build/beta/FinanZas-Beta.html');
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(html);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/';
  const profiles = await mkdtemp(path.join(tmpdir(), 'finanzas-period-test-'));
  t.after(() => rm(profiles, { recursive: true, force: true, maxRetries: 5 }));
  for (const width of [1280, 320]) await t.test(width + ' px', async () => {
    const mobile = width < 768;
    const context = await chromium.launchPersistentContext(path.join(profiles, String(width)), {
      executablePath: process.env.CHROMIUM_PATH,
      viewport: { width, height: 900 }, isMobile: mobile, hasTouch: mobile,
      locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', acceptDownloads: true,
      args: ['--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND'],
    });
    try {
      const errors: string[] = [];
      context.setDefaultTimeout(10000);
      context.on('weberror', event => errors.push(event.error().message));
      await context.route('**/*', route => {
        const request = route.request();
        if (request.method() === 'GET' && request.isNavigationRequest() && request.url() === origin) return route.continue();
        errors.push(request.url());
        return route.abort();
      });
      await context.routeWebSocket('**/*', socket => { errors.push(socket.url()); return socket.close(); });
      const page = await context.newPage();
      // November puts a year boundary inside the initial three-month window.
      await page.clock.setFixedTime(new Date('2029-11-14T12:00:00Z'));
      await page.goto(origin);
      await checkPeriods(page);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
});
