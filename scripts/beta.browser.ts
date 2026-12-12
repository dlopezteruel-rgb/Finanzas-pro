import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { DATA_KEY } from '../src/utils/backup';
import { navigateModule } from './browserNavigation';

const betaFile = path.resolve('build/beta/FinanZas-Beta.html');
const canary = 'COPIA_PRIVADA_AJENA_A_LA_BETA';
const original = 'Alquiler mensual vivienda habitual';
const changed = 'Alquiler de prueba modificado';

declare global {
  interface Window {
    betaIsolationAudit: () => { accesses: string[]; legacy: string | null };
  }
}

async function monitorIsolation(context: BrowserContext) {
  await context.addInitScript(({ key, value }) => {
    if (location.href === 'about:blank') return;
    const accesses: string[] = [];
    const get = Storage.prototype.getItem;
    if (get.call(localStorage, key) === null) localStorage.setItem(key, value);
    window.betaIsolationAudit = () => ({ accesses, legacy: get.call(localStorage, key) });
    document.addEventListener('securitypolicyviolation', event => {
      accesses.push('CSP: ' + event.violatedDirective + ' ' + event.blockedURI);
    });
    for (const method of ['getItem', 'setItem', 'removeItem', 'clear'] as const) {
      const apply = Storage.prototype[method];
      Object.defineProperty(Storage.prototype, method, {
        value(...args: string[]) {
          if (method === 'clear' || args[0]?.startsWith('finanzas_pro_')) accesses.push(method);
          return Reflect.apply(apply, this, args);
        },
      });
    }
    Object.defineProperty(window, 'indexedDB', {
      get() {
        accesses.push('indexedDB');
        throw Error('BETA_INDEXED_DB_ACCESS');
      },
    });
  }, { key: DATA_KEY, value: canary });
}

async function assertIsolated(page: Page) {
  assert.deepEqual(await page.evaluate(() => window.betaIsolationAudit()), { accesses: [], legacy: canary });
  assert.equal(await page.locator('input[type=file]').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Sincronización' }).count(), 0);
  assert.equal(await page.getByRole('dialog', { name: 'Sincronización' }).count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
}

async function openCurrentMovements(page: Page) {
  await page.locator('.compact-bars').waitFor();
  await assertIsolated(page);
  const options = page.locator('button[aria-controls="options-panel"]');
  if (await options.count()) {
    await options.click();
    const menu = page.locator('#options-panel');
    await menu.waitFor();
    assert.equal(await menu.getByRole('button', { name: /Importar|Exportar JSON|Copias de recuperación/ }).count(), 0);
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
  }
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
  await page.getByRole('button', { name: 'Editar movimiento ' + original, exact: true }).waitFor();
  assert.equal(await page.getByText(changed, { exact: true }).count(), 0);
  await assertIsolated(page);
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
  await assertIsolated(page);
}

test('Beta web autocontenida y aislada', async t => {
  const html = await readFile(betaFile);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  for (const { width, url } of [
    { width: 320, url: pathToFileURL(betaFile).href },
    { width: 390, url: pathToFileURL(betaFile).href },
    { width: 1440, url: 'http://127.0.0.1/FinanZas-Beta.html' },
  ]) {
    await t.test(`${width} px: editar, aislar pestañas y recuperar el ejemplo al recargar`, async t => {
      const context = await browser.newContext({
        viewport: { width, height: 900 }, isMobile: width < 768, hasTouch: width < 768,
        serviceWorkers: 'block', locale: 'es-ES', timezoneId: 'Europe/Madrid',
      });
      t.after(() => context.close());
      context.setDefaultTimeout(12000);
      const unexpected: string[] = [];
      await monitorIsolation(context);
      await context.route('**/*', route => {
        const request = route.request();
        if (request.isNavigationRequest() && request.url().split('?')[0] === url) {
          if (url.startsWith('file:')) return route.continue();
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
        }
        unexpected.push(request.url());
        return route.abort();
      });
      context.on('page', page => {
        page.on('pageerror', error => unexpected.push(error.message));
        page.on('websocket', socket => unexpected.push(socket.url()));
      });
      const first = await context.newPage();
      await first.goto(url);
      await first.getByRole('button', { name: 'Comentarios', exact: true }).click();
      const comment = first.locator('#beta-comment');
      await comment.fill('Prueba local sin datos personales');
      await first.keyboard.press('Escape');
      await first.getByRole('button', { name: 'Comentarios', exact: true }).click();
      assert.equal(await comment.inputValue(), 'Prueba local sin datos personales');
      await first.keyboard.press('Escape');
      await openCurrentMovements(first);
      await editMovement(first);

      // Sharing the browser context exposes accidental persistence to the second tab.
      const second = await context.newPage();
      await second.goto(url + '?profiles=1');
      await openCurrentMovements(second);
      await first.getByText(changed, { exact: true }).waitFor();
      await assertIsolated(first);
      await first.reload();
      await openCurrentMovements(first);
      await assertIsolated(second);
      assert.deepEqual(unexpected, []);
    });
  }
});
