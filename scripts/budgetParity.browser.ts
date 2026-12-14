import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium, type Locator, type Page } from 'playwright-core';
import { navigateModule } from './browserNavigation';

const button = (root: Locator | Page, name: string) => root.getByRole('button', { name, exact: true });
const families = (panel: Locator) => panel.locator('.compact-budget-family[data-group]:visible');
const rows = (parent: Locator) => parent.locator('.compact-partida-row[data-partida]:visible');
const grip = (parent: Locator) => parent.locator('.catalog-drag-handle').first();

async function order(panel: Locator) {
  await families(panel).first().waitFor();
  await button(panel, 'Desplegar todos').click();
  await rows(panel).first().waitFor();
  assert.ok(await panel.page().evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  return families(panel).evaluateAll(groups => groups.map(group => ({
    code: group.getAttribute('data-group')!,
    items: Array.from(group.querySelectorAll('.compact-partida-row[data-partida]'), row => row.getAttribute('data-partida')!),
  })));
}

async function addItem(panel: Locator, name: string) {
  const before = await order(panel);
  await button(panel, 'Contraer todos').click();
  const bar = panel.locator('.catalog-toolbar:visible');
  const group = button(bar, '+ Grupo'), item = button(bar, '+ Partida');
  await item.scrollIntoViewIfNeeded();
  const left = await group.boundingBox(), right = await item.boundingBox();
  assert.ok(left && right && left.x + left.width <= right.x && Math.abs(left.y - right.y) < 5,
    'Crear partida está junto a Crear grupo');
  await item.click();
  const dialog = panel.page().getByRole('dialog', { name: 'Crear partida', exact: true });
  const select = dialog.getByLabel('Familia de la partida');
  await select.waitFor();
  const options = await select.locator('option').evaluateAll(nodes => nodes.map(node => node.getAttribute('value')).filter(Boolean));
  assert.deepEqual(options.sort(), before.map(group => group.code).sort(), 'Solo ofrece grupos del tipo visible');
  const destination = before.at(-1)!;
  await select.selectOption(destination.code);
  await dialog.getByLabel('Nombre del catálogo').fill(name);
  await button(dialog, 'Guardar catálogo').click();
  await dialog.waitFor({ state: 'hidden' });
  const created = rows(families(panel).last()).filter({ hasText: name });
  await created.waitFor();
  destination.items.push((await created.getAttribute('data-partida'))!);
  const after = await order(panel);
  assert.deepEqual(after, before);
  return after;
}

// Drag adjacent rows by the actual handles. Touch emulation must exercise pointer capture.
async function dragBefore(page: Page, source: Locator, target: Locator, mobile: boolean) {
  await source.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await source.click({ trial: true });
  const center = async (control: Locator) => {
    const box = await control.boundingBox();
    assert.ok(box);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await center(source), to = await center(target);
  if (mobile) {
    const client = await page.context().newCDPSession(page);
    try {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + 12, y: from.y }] });
      await page.locator('.catalog-drag-preview').waitFor();
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally { await client.detach(); }
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.locator('.catalog-drag-preview').waitFor();
    await page.mouse.up();
  }
}

async function checkBudgets(page: Page, mobile: boolean) {
  const catalog = page.locator('#budget-panel-catalog'), plan = page.locator('#budget-panel-planning');
  const showCatalog = () => page.locator('#budget-tab-catalog').click();
  const showPlan = () => page.locator('#budget-tab-planning').click();
  await button(page, 'Empezar desde cero').click();
  await button(page.locator('.first-steps'), 'Ver panel completo').click();
  await navigateModule(page, 'Presupuestos', 'catalog');
  const expected = await order(catalog);
  await showPlan();
  await plan.getByLabel('Ahorro objetivo (€)').waitFor();
  assert.deepEqual(await order(plan), expected);

  await button(plan, 'Contraer todos').click();
  assert.equal(await families(plan).count(), expected.length);
  assert.equal(await rows(plan).count(), 0);
  await dragBefore(page, grip(families(plan).nth(1)), grip(families(plan).first()), mobile);
  await plan.locator('.catalog-drag-status').filter({ hasText: /Orden guardado: familia/ }).waitFor();
  [expected[0], expected[1]] = [expected[1], expected[0]];
  await showCatalog();
  await families(catalog).first().waitFor();
  assert.equal(await rows(catalog).count(), 0, 'Se conserva el plegado al cambiar de pestaña');
  assert.deepEqual(await order(catalog), expected);
  await showPlan();
  assert.deepEqual(await order(plan), expected);

  const entries = expected[0].items;
  const amount = plan.locator('[data-partida="' + entries[1] + '"] .compact-planned input');
  // An invalid edit must not disappear or allow a partial catalog update.
  await amount.fill('12,345');
  const handle = grip(rows(plan).nth(1));
  await handle.press('Space');
  await handle.press('Home');
  await handle.press('Enter');
  await plan.locator('.catalog-drag-error').waitFor();
  assert.equal(await amount.inputValue(), '12,345');
  assert.deepEqual(await order(plan), expected);
  // Drop immediately after editing, without waiting for the debounce timer.
  await amount.fill('123.45');
  await dragBefore(page, grip(rows(plan).nth(1)), grip(rows(plan).first()), mobile);
  await plan.locator('.catalog-drag-status').filter({ hasText: /Orden guardado: partida/ }).waitFor();
  [entries[0], entries[1]] = [entries[1], entries[0]];
  assert.deepEqual(await order(plan), expected);
  const expenses = await addItem(plan, 'Taller de cerámica');
  await button(plan, 'Contraer todos').click();
  const search = plan.getByRole('searchbox');
  await search.fill('TaLLer de cerámica');
  await rows(plan).filter({ hasText: 'Taller de cerámica' }).waitFor();
  assert.equal(await rows(plan).count(), 1);
  assert.equal(await families(plan).count(), 1);
  assert.ok(await grip(families(plan)).isDisabled(), 'No se puede arrastrar un grupo con filtro activo');
  assert.ok(await grip(rows(plan)).isDisabled(), 'No se puede arrastrar una partida con filtro activo');
  await search.clear();
  assert.deepEqual(await order(plan), expenses, 'Quitar el filtro recupera el orden completo');
  assert.ok(await grip(rows(plan)).isEnabled());
  await showCatalog();
  assert.deepEqual(await order(catalog), expenses);
  assert.match(await rows(catalog).first().locator('.compact-amount').innerText(), /123,45/);
  await button(catalog, 'Ingresos').click();
  const income = await addItem(catalog, 'Clases de guitarra');
  if (income.length > 1) {
    await button(catalog, 'Contraer todos').click();
    const source = grip(families(catalog).nth(1));
    await source.press('Space');
    await source.press('Home');
    await source.press('Enter');
    await catalog.locator('.catalog-drag-status').filter({ hasText: /Orden guardado: familia/ }).waitFor();
    [income[0], income[1]] = [income[1], income[0]];
  }
  await showPlan();
  const incomeTab = plan.getByRole('tab', { name: 'Ingresos', exact: true });
  assert.equal(await incomeTab.getAttribute('aria-selected'), 'true', 'Se conserva el tipo al cambiar de pestaña');
  assert.deepEqual(await order(plan), income);

  await page.reload();
  await navigateModule(page, 'Presupuestos', 'catalog');
  assert.deepEqual(await order(catalog), expenses);
  await showPlan();
  assert.deepEqual(await order(plan), expenses);
  assert.equal(Number((await amount.inputValue()).replace(',', '.')), 123.45);
  await incomeTab.click();
  assert.deepEqual(await order(plan), income);
}

test('Partidas y Planificación comparten orden, altas e importes en la beta local', async t => {
  const html = await readFile('build/beta/FinanZas-Beta.html');
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(html);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/';
  const profiles = await mkdtemp(path.join(tmpdir(), 'finanzas-budget-test-'));
  t.after(() => rm(profiles, { recursive: true, force: true, maxRetries: 5 }));
  for (const width of [1280, 320]) await t.test(width + ' px', async () => {
    const mobile = width < 768;
    const context = await chromium.launchPersistentContext(path.join(profiles, String(width)), {
      executablePath: process.env.CHROMIUM_PATH,
      viewport: { width, height: 900 }, isMobile: mobile, hasTouch: mobile,
      locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block',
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
      await checkBudgets(page, mobile);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
});
