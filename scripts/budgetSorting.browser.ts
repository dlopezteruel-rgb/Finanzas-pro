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
import { navigateModule, savePersonalPlanning } from './browserNavigation';

type Column = 'planned' | 'spent' | 'remaining' | 'name';
const button = (root: Locator | Page, name: string) => root.getByRole('button', { name, exact: true });
const groups = (root: Locator) => root.locator('.compact-budget-family[data-group]:visible');
const rows = (root: Locator) => root.locator('.compact-partida-row[data-partida]:visible');
const keys = (root: Locator) => rows(root).evaluateAll(items => items.map(item => item.getAttribute('data-partida')!));
const sorted = (values: number[], direction: 1 | -1) => [...values].sort((a, b) => direction * (a - b));

async function backup(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Descargar copia de seguridad').click()]);
  const { exportedAt, ...data } = parseBackup(await readFile(await file.path(), 'utf8'));
  return data;
}

// Inspect the published amounts in Spanish notation, independently of the sort implementation.
async function amounts(lines: Locator, column: Exclude<Column, 'name'>) {
  const text = await lines.locator('.compact-' + column).allTextContents();
  return text.filter(s => /\d/.test(s)).map(s => {
    const n = Number(s.replace('−', '-').replace(/[^0-9,-]/g, '').replace(',', '.'));
    assert.ok(Number.isFinite(n), s);
    return Math.round(n * 100);
  });
}

async function order(panel: Locator) {
  return groups(panel).evaluateAll(elements => elements.map(el => ({
    group: el.getAttribute('data-group'),
    items: Array.from(el.querySelectorAll('[data-partida]'), node => node.getAttribute('data-partida')!),
  })));
}

async function checkSorting(page: Page, mobile: boolean) {
  const catalog = page.locator('#budget-panel-catalog'), plan = page.locator('#budget-panel-planning');
  const list = page.locator('.budget-list:visible');
  const choose = async (column: Column) => {
    if (mobile) {
      const field = list.getByRole('combobox', { name: 'Ordenar por', exact: true });
      if (await field.inputValue() === column) await list.locator('.budget-sort-flip').click();
      else await field.selectOption(column);
    } else await list.locator('button[data-sort="' + column + '"]').click();
  };
  const expectFit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const assertManual = async () => {
    await groups(list).first().waitFor();
    assert.ok(await list.locator('.catalog-drag-handle').first().isEnabled());
    assert.equal(await list.locator('[data-sort][aria-pressed=true]').count(), 0);
    assert.equal(await button(list, 'Quitar orden').count(), 0);
    assert.equal(await list.locator('.budget-original-order').isVisible(), !mobile);
    assert.equal(await list.locator('.budget-original-order').textContent(), 'Sin ordenar');
    if (mobile) {
      const field = list.getByRole('combobox', { name: 'Ordenar por', exact: true });
      assert.equal(await field.inputValue(), 'manual');
      assert.equal(await field.locator('option:checked').textContent(), 'Sin ordenar');
    }
    await expectFit();
  };
  const clearSort = async () => {
    const reset = button(list, 'Quitar orden');
    assert.equal(await reset.getAttribute('title'), 'Volver al orden original');
    assert.ok(await reset.locator('svg').isVisible());
    assert.ok(await reset.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await reset.click();
    await assertManual();
  };

  await button(page, 'Usar datos de ejemplo').click();
  await navigateModule(page, 'Presupuestos', 'catalog');
  await assertManual();
  // A custom arrangement must survive sorting, clearing and reloading.
  await button(catalog, 'Contraer todos').click();
  const moved = groups(catalog).nth(1);
  const movedCode = await moved.getAttribute('data-group');
  const handle = moved.locator('.catalog-drag-handle').first();
  await handle.press('Space');
  await handle.press('Home');
  await handle.press('Enter');
  await catalog.locator('.catalog-drag-status').filter({ hasText: /Orden guardado: familia/ }).waitFor();
  assert.equal(await groups(catalog).first().getAttribute('data-group'), movedCode);
  await button(catalog, 'Desplegar todos').click();
  const before = await backup(page);
  const manual = await order(catalog);
  const ids = manual.flatMap(group => group.items);
  const names = await rows(catalog).locator('.compact-row-name button:not(.catalog-drag-handle)').allTextContents();
  assert.equal(names.length, ids.length);
  const byName = new Map(ids.map((id, i) => [id, names[i]]));
  const planned = await amounts(rows(catalog), 'planned');
  const spent = await amounts(rows(catalog), 'spent');
  const remaining = await amounts(rows(catalog), 'remaining');
  assert.ok(manual.length > 1 && planned.length === ids.length && new Set(spent).size > 2 && remaining.length > 1);

  await button(list, 'Lista').click();
  await expectFit();
  assert.equal(await groups(catalog).count(), 0);
  assert.equal(await catalog.locator('.catalog-drag-handle:enabled').count(), 0);
  assert.deepEqual((await keys(catalog)).sort(), [...ids].sort(), 'La lista contiene cada partida una vez');
  assert.deepEqual(await amounts(rows(catalog), 'spent'), sorted(spent, -1), 'Lista parte del mayor gasto');
  await choose('spent');
  assert.deepEqual(await amounts(rows(catalog), 'spent'), sorted(spent, 1));
  await choose('remaining');
  assert.deepEqual(await amounts(rows(catalog), 'remaining'), sorted(remaining, -1));
  await choose('remaining');
  assert.deepEqual(await amounts(rows(catalog), 'remaining'), sorted(remaining, 1));
  const noLimit = await rows(catalog).locator('.compact-remaining').allTextContents();
  assert.ok(noLimit.slice(remaining.length).every(text => !/\d/.test(text)), 'Los importes sin límite quedan al final');
  await choose('name');
  const alpha = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  assert.deepEqual((await keys(catalog)).map(id => byName.get(id)), [...names].sort(alpha.compare));
  await choose('planned');
  assert.deepEqual(await amounts(rows(catalog), 'planned'), sorted(planned, -1));
  await choose('planned');
  assert.deepEqual(await amounts(rows(catalog), 'planned'), sorted(planned, 1));
  await choose('planned');
  const largestFirst = await keys(catalog);
  await button(list, 'Por grupos').click();
  assert.equal(await groups(catalog).count(), manual.length);
  assert.equal(await catalog.locator('.catalog-drag-handle:enabled').count(), 0);
  const totals = await amounts(catalog.locator('.compact-family-row'), 'planned');
  assert.deepEqual(totals, sorted(totals, -1), 'Los grupos se ordenan por su importe total');
  for (const [i, group] of (await order(catalog)).entries()) {
    const original = manual.find(entry => entry.group === group.group)!;
    assert.deepEqual([...group.items].sort(), [...original.items].sort());
    const values = await amounts(rows(groups(catalog).nth(i)), 'planned');
    assert.deepEqual(values, sorted(values, -1), 'Se ordenan también las partidas de cada grupo');
    assert.equal(totals[i], values.reduce((a, b) => a + b, 0));
  }
  await clearSort();
  assert.deepEqual(await order(catalog), manual);
  await choose('name');
  if (mobile) {
    await list.getByRole('combobox', { name: 'Ordenar por', exact: true }).selectOption('manual');
    await assertManual();
  } else await clearSort();
  assert.deepEqual(await order(catalog), manual);
  assert.deepEqual(await backup(page), before, 'Ordenar la vista no altera ninguna cifra ni el catálogo');

  await button(list, 'Lista').click();
  await choose('planned');
  await page.locator('#budget-tab-planning').click();
  await rows(plan).first().waitFor();
  assert.deepEqual(await keys(plan), largestFirst, 'Las dos pestañas comparten el criterio de ordenación');
  const code = 'GASTO:F.001.002';
  const position = largestFirst.indexOf(code);
  assert.ok(position > 0);
  const amount = plan.locator('[data-partida="' + code + '"] .compact-planned input');
  await amount.fill('1321,09');
  assert.equal((await keys(plan))[position], code);
  // Wait through the autosave delay without taking focus away from the editor.
  await plan.locator('.planning-save-state[data-save-state="saved"]').waitFor();
  assert.ok(await amount.evaluate(el => el === document.activeElement));
  assert.equal((await keys(plan))[position], code, 'La partida permanece en su sitio al escribir');
  await savePersonalPlanning(page);
  assert.equal((await keys(plan))[0], code, 'La fila cambia de posición al terminar la edición');
  await expectFit();
  await page.locator('#budget-tab-catalog').click();
  await rows(catalog).first().waitFor();
  assert.equal((await keys(catalog))[0], code);
  assert.equal((await amounts(rows(catalog), 'planned'))[0], 132109);
  await button(catalog, 'Ingresos').click();
  assert.ok((await keys(catalog)).every(id => id.startsWith('INGRESO:')));
  const income = await amounts(rows(catalog), 'planned');
  assert.ok(new Set(income).size > 1);
  assert.deepEqual(income, sorted(income, -1));
  await choose('spent');
  const received = await amounts(rows(catalog), 'spent');
  assert.deepEqual(received, sorted(received, -1));
  await page.locator('#budget-tab-planning').click();
  await rows(plan).first().waitFor();
  assert.deepEqual(await amounts(rows(plan), 'spent'), received);
  await clearSort();
  await plan.getByRole('tab', { name: 'Gastos', exact: true }).click();
  assert.deepEqual(await order(plan), manual);
  const after = await backup(page);
  assert.deepEqual(after.budgetGroups, before.budgetGroups);
  assert.deepEqual(after.transactions, before.transactions);
  await page.reload();
  await navigateModule(page, 'Presupuestos', 'catalog');
  await assertManual();
  await button(catalog, 'Desplegar todos').click();
  assert.deepEqual(await order(catalog), manual);
  assert.equal((await amounts(catalog.locator('[data-partida="' + code + '"]'), 'planned'))[0], 132109);
}

test('Presupuestos permite ordenar por columnas sin alterar el catálogo ni los datos', async t => {
  const html = await readFile('build/beta/FinanZas-Beta.html');
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(html);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/';
  const profiles = await mkdtemp(path.join(tmpdir(), 'finanzas-sort-test-'));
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
      await page.goto(origin);
      await checkSorting(page, mobile);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
});
