import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { readAuthConfig } from '../server/identity/config';
import { createRailwayPilotApp } from '../server/railwayPilot';

async function listen(t: TestContext, server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => {
    server.close(() => resolve());
    server.closeAllConnections();
  }));
  return new URL('http://127.0.0.1:' + (server.address() as AddressInfo).port);
}

test('Railway access form preserves its own Origin and sends no Referer to another origin', { timeout: 30000 }, async t => {
  const visits = new Map<string, string | undefined>();
  const provider = await listen(t, createServer((req, res) => {
    visits.set(new URL(req.url!, 'http://localhost').pathname, req.headers.referer);
    res.setHeader('content-type', 'text/plain');
    res.end('Fixture provider');
  }));
  const server = createServer();
  const site = await listen(t, server);
  const issuer = 'https://identity.invalid/';
  const discovery: typeof fetch = async input => {
    assert.equal(String(input), issuer + '.well-known/openid-configuration');
    return Response.json({
      issuer, authorization_endpoint: issuer + 'authorize', token_endpoint: issuer + 'token',
      jwks_uri: issuer + 'jwks', response_types_supported: ['code'], subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'],
    });
  };
  const auth = readAuthConfig({
    AUTH0_ENABLED: 'true', AUTH0_DEVELOPMENT_APPROVED: 'true', AUTH0_BASE_URL: site.origin,
    AUTH0_ISSUER_BASE_URL: issuer, AUTH0_CLIENT_ID: 'fixture-client', AUTH0_EMAIL_CONNECTION: 'fixture-email',
    AUTH0_CLIENT_SECRET: 'fictional-credential-for-browser-test', AUTH0_SESSION_SECRET: 'a'.repeat(64),
  });
  assert.ok(auth.ready);
  const noRegistryCalls = async (): Promise<never> => { throw Error('Unexpected registry access'); };
  const app = createRailwayPilotApp({ hostname: site.host, port: Number(site.port), auth },
    { sessionBinding: noRegistryCalls, profiles: noRegistryCalls, read: noRegistryCalls }, path.resolve('dist'), discovery);
  let submittedOrigin: string | undefined;
  server.on('request', (req, res) => {
    // Simulate only the Railway edge header. Chromium supplies the form's Origin and Referer.
    req.headers['x-forwarded-proto'] = 'https';
    if (req.method === 'POST' && req.url === '/api/identity/login') submittedOrigin = req.headers.origin;
    app(req, res);
  });

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
    args: ['--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND'] });
  t.after(() => browser.close());
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin + url.pathname === issuer + 'authorize') {
      visits.set('/authorize', (await route.request().allHeaders()).referer);
      return route.fulfill({ contentType: 'text/plain', body: 'Fixture provider' });
    }
    return url.origin === site.origin || url.origin === provider.origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  await page.goto(site.origin + '/access');
  const login = page.locator('form[action="/api/identity/login"]')
    .filter({ has: page.locator('input[name="action"][value="login"]') }).getByRole('button');
  const [submitted] = await Promise.all([
    page.waitForResponse(response => response.url() === site.origin + '/api/identity/login'),
    login.click(),
  ]);
  assert.equal(submittedOrigin, site.origin);
  assert.equal(submitted.status(), 302);
  await page.waitForURL(url => url.origin + url.pathname === issuer + 'authorize');
  assert.ok(visits.has('/authorize'));
  assert.equal(visits.get('/authorize'), undefined);

  // The identity redirect sets its own response policy. Test direct navigation separately
  // so a permissive policy on the page itself cannot be masked by the redirect.
  await page.goto(site.origin + '/access?fixture=private');
  await page.evaluate(href => {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = 'Visit fixture provider';
    document.body.append(link);
  }, provider.origin + '/external');
  await page.getByRole('link', { name: 'Visit fixture provider' }).click();
  await page.waitForURL(provider.origin + '/external');
  assert.ok(visits.has('/external'));
  assert.equal(visits.get('/external'), undefined);
});
