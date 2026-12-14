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

async function checkStatus(row: Locator, processed: boolean) {
  const button = row.locator('button.movement-status[aria-pressed="' + processed + '"]');
  const badge = button.locator('.movement-badge');
  await badge.waitFor();
  assert.equal((await button.textContent())?.trim(), processed ? 'Tramitado' : 'Pendiente');
  const style = await badge.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    // Convert any supported CSS color, including OKLCH, to sRGB.
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.fillStyle = css.color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return { r, g, b, height: rect.height, width: rect.width, radius: parseFloat(css.borderTopLeftRadius) };
  });
  const { r, g, b, height, width, radius } = style;
  assert.ok(processed ? g > r && g > b : r > g && g > b, JSON.stringify(style));
  assert.ok(width > height * 2 && radius > 0 && radius < height / 2, 'Recuadro compacto de esquinas redondeadas');
  return button;
}

async function checkLedger(page: Page, mobile: boolean) {
  const list = page.locator('.transactions-view');
  const family = list.getByLabel('Filtrar por familia', { exact: true });
  const wallet = list.getByLabel('Filtrar por cartera', { exact: true });
  const search = list.getByLabel('Buscar movimientos', { exact: true });
  const filters = list.locator('.movement-filters');
  const rows = list.locator('.movement-row');
  const row = (suffix: string) => list.locator('[data-transaction-id="tx-oct-' + suffix + '"]');
  const pending = row('17'), shared = row('16'), shopping = row('10');
  const ids = async () => rows.evaluateAll(elements => elements.map(el => el.getAttribute('data-transaction-id')));
  const currentMonth = async () => {
    await navigateModule(page, 'Movimientos');
    await list.locator('.movement-period').selectOption('selected');
    await page.locator('.transactions-view[data-ledger-results="17"]').waitFor();
  };
  await button(page, 'Usar datos de ejemplo').click();
  await currentMonth();
  const original = await backup(page);
  assert.equal(await family.inputValue(), 'ALL');
  const labels = await family.locator('option').evaluateAll(options => options.slice(1).map(o => o.textContent!.trim()));
  assert.deepEqual(labels, [...labels].sort(new Intl.Collator('es', { sensitivity: 'base', numeric: true }).compare));
  assert.match(await shopping.locator('.movement-family').innerText(), /variables/i);
  assert.match(await pending.locator('.movement-family').innerText(), /fijos/i);
  assert.match(await pending.locator('.movement-amount').innerText(), /39,99/);
  assert.match(await pending.locator('.movement-title').innerText(), /Digi/);
  assert.match(await shared.locator('.movement-title').innerText(), /chaqueta/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.ok(await rows.evaluateAll(elements => elements.every(el => el.scrollWidth <= el.clientWidth + 1)));
  const simple = (await shopping.boundingBox())!.height;
  const split = (await shared.boundingBox())!.height;
  assert.ok(simple <= (mobile ? 105 : 76), 'Altura de una compra sencilla en píxeles ' + simple);
  assert.ok(split <= (mobile ? 164 : 110), 'Altura de una compra compartida en píxeles ' + split);
  await checkStatus(pending, false);
  await checkStatus(shopping, true);
  await page.getByRole('button', { name: /^Cambiar a modo (oscuro|claro)$/ }).click();
  await page.locator('html:not([data-theme-changing])').waitFor();
  await checkStatus(pending, false);
  await checkStatus(shopping, true);

  const dialog = (name: string) => page.getByRole('dialog', { name, exact: true });
  const close = async (target: Locator) => {
    await page.keyboard.press('Escape');
    await target.waitFor({ state: 'hidden' });
  };
  for (const action of ['Editar movimiento ', 'Duplicar: ']) {
    await button(shopping, action + 'Compra quincenal Carrefour').click();
    const editor = dialog('Movimiento');
    await editor.waitFor();
    assert.equal(await editor.getByLabel('Concepto', { exact: true }).inputValue(), 'Compra quincenal Carrefour');
    await close(editor);
  }
  await button(shopping, 'Eliminar movimiento').click();
  await button(dialog('Eliminar movimiento'), 'Cancelar').click();
  await dialog('Eliminar movimiento').waitFor({ state: 'hidden' });
  await button(shared, 'Ver reparto').click();
  const details = dialog('Reparto del gasto');
  await details.waitFor();
  assert.match(await details.innerText(), /Carlos/);
  await close(details);

  // The expense and income both use F.001.001, but only the expense is in FIJOS.
  const fixed = labels.find(name => /^fijos$/i.test(name));
  assert.ok(fixed);
  await family.selectOption({ label: fixed });
  assert.deepEqual(await ids(), ['tx-oct-17', 'tx-oct-11', 'tx-oct-06', 'tx-oct-03', 'tx-oct-02']);
  await button(filters, 'Todos (5)').waitFor();
  await button(filters, 'Ingresos').click();
  assert.equal(await family.inputValue(), 'ALL', 'Una familia de gastos no puede ocultar los ingresos');
  assert.ok((await ids()).length > 0);
  await button(list, 'Quitar filtros').click();
  assert.equal(await list.locator('.movement-period').inputValue(), 'all');
  await list.locator('.movement-period').selectOption('selected');
  await search.fill('fíjos');
  assert.deepEqual(await ids(), ['tx-oct-17', 'tx-oct-11', 'tx-oct-06', 'tx-oct-03', 'tx-oct-02']);
  await search.fill('');
  await family.selectOption({ label: fixed });
  await wallet.selectOption('OPENBANK');
  assert.deepEqual(await ids(), ['tx-oct-17', 'tx-oct-06', 'tx-oct-03', 'tx-oct-02']);
  assert.match(await list.locator('.movement-stats').innerText(), /977,15/);
  await search.fill('Digi');
  assert.deepEqual(await ids(), ['tx-oct-17']);
  await search.fill('');
  await filters.getByRole('button', { name: /^Pendientes/ }).click();
  assert.deepEqual(await ids(), ['tx-oct-17']);
  assert.deepEqual((await backup(page)).transactions, original.transactions,
    'Filtrar, cerrar y cancelar no cambian los registros');
  await (await checkStatus(pending, false)).click();
  await pending.waitFor({ state: 'hidden' });
  assert.deepEqual(await ids(), []);
  await filters.getByRole('button', { name: /^Todos/ }).click();
  await family.selectOption('ALL');
  await wallet.selectOption('ALL');
  await checkStatus(pending, true);
  await page.reload();
  await currentMonth();
  await checkStatus(pending, true);
  const updated = original.transactions.map(tx => tx.id === 'tx-oct-17' ? { ...tx, processed: true } : tx);
  assert.deepEqual((await backup(page)).transactions, updated, 'Solo se ha tramitado el cargo pendiente');
  await (await checkStatus(pending, true)).click();
  await checkStatus(pending, false);
  assert.deepEqual((await backup(page)).transactions, original.transactions);
}

test('Movimientos compactos, estado, acciones y filtros de familia', async t => {
  const html = await readFile('build/beta/FinanZas-Beta.html');
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(html);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/';
  const profiles = await mkdtemp(path.join(tmpdir(), 'finanzas-movement-test-'));
  t.after(() => rm(profiles, { recursive: true, force: true, maxRetries: 5 }));
  for (const width of [320, 390, 1280]) await t.test(width + ' px', async () => {
    const mobile = width < 768;
    const context = await chromium.launchPersistentContext(path.join(profiles, String(width)), {
      executablePath: process.env.CHROMIUM_PATH,
      viewport: { width, height: 900 }, isMobile: mobile, hasTouch: mobile,
      locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', acceptDownloads: true,
      args: ['--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND'],
    });
    try {
      const errors: string[] = [];
      context.setDefaultTimeout(14000);
      context.on('weberror', event => errors.push(event.error().message));
      await context.route('**/*', route => {
        const request = route.request();
        if (request.method() === 'GET' && request.isNavigationRequest() && request.url() === origin) return route.continue();
        errors.push(request.url());
        return route.abort();
      });
      await context.routeWebSocket('**/*', socket => { errors.push(socket.url()); return socket.close(); });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2029-11-14T12:00:00Z'));
      await page.goto(origin);
      await checkLedger(page, mobile);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
});
