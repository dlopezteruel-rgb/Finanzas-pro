import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createRailwayPilotApp, readRailwayPilot } from './railwayPilot';
import { developmentIssuer as issuer } from './registry/activation';
import { RegistryFailure, type RegistryBackend } from './registry/service';

const hostname = 'fictional-pilot.up.railway.app';
const origin = 'https://' + hostname;
const clientId = 'ftcL0ouXCxkwPOzGzRfrVyOEwXwkCWDn';
const identity = '/api/identity';
const profiles = identity + '/registry/profiles';

function environment(): Record<string, string> {
  return {
    NODE_ENV: 'development', RAILWAY_ENVIRONMENT_NAME: 'development', FINANZAS_RAILWAY_PILOT: 'true',
    FINANZAS_REGISTRY_MODE: 'neon-development', RAILWAY_PUBLIC_DOMAIN: hostname, PORT: '8080',
    AUTH0_ENABLED: 'true', AUTH0_DEVELOPMENT_APPROVED: 'true', AUTH0_ISSUER_BASE_URL: issuer, AUTH0_BASE_URL: origin,
    AUTH0_CLIENT_ID: clientId, AUTH0_CLIENT_SECRET: 'fictional-client-secret-for-offline-tests',
    AUTH0_SESSION_SECRET: 'a'.repeat(64), AUTH0_EMAIL_CONNECTION: 'fixture-email',
  };
}

test('the development pilot requires its exact Railway origin, Auth0 application and environment', () => {
  const config = readRailwayPilot(environment());
  assert.equal(config.port, 8080);
  assert.equal(config.auth.secure, true);
  for (const [label, change] of Object.entries({
    default: { FINANZAS_RAILWAY_PILOT: '' }, runtime: { NODE_ENV: 'production' },
    railway: { RAILWAY_ENVIRONMENT_NAME: 'production' }, noRegistry: { FINANZAS_REGISTRY_MODE: 'local' },
    unsetPort: { PORT: '' }, port: { PORT: '123x' }, portRange: { PORT: '65536' }, basePath: { APP_BASE_PATH: '/other/' },
    auth: { AUTH0_ENABLED: 'false' }, approval: { AUTH0_DEVELOPMENT_APPROVED: '' },
    origin: { AUTH0_BASE_URL: origin + '/' }, wildcard: { RAILWAY_PUBLIC_DOMAIN: '*.up.railway.app', AUTH0_BASE_URL: 'https://*.up.railway.app' },
    suffix: { RAILWAY_PUBLIC_DOMAIN: hostname + '.example', AUTH0_BASE_URL: origin + '.example' },
    otherDomain: { AUTH0_BASE_URL: 'https://other.up.railway.app' }, client: { AUTH0_CLIENT_ID: 'OTHER_CLIENT_ID' },
    tenant: { AUTH0_ISSUER_BASE_URL: 'https://other-dev.invalid/' }, clientSecret: { AUTH0_CLIENT_SECRET: '' },
    cookieKey: { AUTH0_SESSION_SECRET: 'short' }, connection: { AUTH0_EMAIL_CONNECTION: '' },
    witness: { FINANZAS_DEVELOPMENT_WITNESS: 'true' }, tunnel: { FINANZAS_MOBILE_PREVIEW: 'true' },
    gemini: { GEMINI_API_KEY: 'fictional' }, google: { GOOGLE_API_KEY: 'fictional' },
    debug: { DEBUG: 'express-openid-connect:*' }, nodeDebug: { NODE_DEBUG: 'http' }, tls: { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
  })) {
    assert.throws(() => readRailwayPilot({ ...environment(), ...change }), /RAILWAY_PILOT_CONFIGURATION_REFUSED/, label);
  }
});

async function fixture(t: TestContext) {
  const dist = await mkdtemp(path.join(tmpdir(), 'railway-pilot-test-'));
  t.after(() => rm(dist, { recursive: true, force: true }));
  await mkdir(path.join(dist, 'assets'));
  await writeFile(path.join(dist, 'index.html'), '<h1>Fictional pilot</h1>');
  await writeFile(path.join(dist, 'assets', 'sample.js'), '/* asset fixture */');
  const profileId = randomUUID(), userId = randomUUID(), subject = 'auth0|fixture';
  const calls = { bindings: 0, profiles: 0, reads: 0 };
  const registry: Pick<RegistryBackend, 'sessionBinding' | 'profiles' | 'read'> = {
    sessionBinding: async principal => {
      calls.bindings++;
      assert.equal(principal.issuer, issuer);
      return principal.subject === subject ? { userId, authorizationEpoch: 1 } : null;
    },
    profiles: async session => {
      calls.profiles++;
      assert.equal(session.userId, userId);
      return [{ id: profileId, label: 'Fixture', revision: 1 }];
    },
    read: async (session, id) => {
      calls.reads++;
      if (id !== profileId) throw new RegistryFailure('RESOURCE_DENIED');
      assert.equal(session.subject, subject);
      return { revision: 1, document: null };
    },
  };
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'pilot-test', alg: 'RS256', use: 'sig' };
  let authorization: URLSearchParams, emailVerified = true, currentSubject = subject;
  const provider: typeof fetch = async (input, init) => {
    switch (String(input)) {
      case issuer + '.well-known/openid-configuration':
        return Response.json({ issuer, authorization_endpoint: issuer + 'authorize', token_endpoint: issuer + 'token',
          jwks_uri: issuer + 'jwks', end_session_endpoint: issuer + 'logout', response_types_supported: ['code'],
          subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'],
          token_endpoint_auth_methods_supported: ['client_secret_basic'], code_challenge_methods_supported: ['S256'] });
      case issuer + 'jwks': return Response.json({ keys: [jwk] });
      case issuer + 'token': {
        const body = new URLSearchParams(init?.body as string);
        assert.equal(body.get('redirect_uri'), origin + identity + '/callback');
        assert.equal(createHash('sha256').update(body.get('code_verifier')!).digest('base64url'), authorization.get('code_challenge'));
        const now = Math.floor(Date.now() / 1000);
        const idToken = await new SignJWT({ nonce: authorization.get('nonce'), email_verified: emailVerified, auth_time: now })
          .setProtectedHeader({ alg: 'RS256', kid: 'pilot-test' }).setIssuer(issuer).setAudience(clientId)
          .setSubject(currentSubject).setIssuedAt(now).setExpirationTime(now + 600).sign(privateKey);
        return Response.json({ token_type: 'Bearer', access_token: 'fixture-unused', id_token: idToken, expires_in: 600 });
      }
      default: throw new Error('Unexpected provider request');
    }
  };
  const app = createRailwayPilotApp(readRailwayPilot(environment()), registry, dist, provider);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const port = (server.address() as AddressInfo).port;
  const cookies = new Map<string, string>();
  const request = async (route: string, method = 'GET', overrides: Record<string, string | undefined> = {}, body = '') => {
    const headers: Record<string, string | undefined> = { host: hostname, 'x-forwarded-host': hostname, 'x-forwarded-proto': 'https',
      cookie: [...cookies].map(([key, value]) => key + '=' + value).join('; '), ...overrides };
    for (const name of Object.keys(headers)) if (headers[name] === undefined) delete headers[name];
    return new Promise<{ status: number; headers: import('node:http').IncomingHttpHeaders; text: string }>((resolve, reject) => {
      const req = httpRequest({ hostname: '127.0.0.1', port, path: route, method, headers }, res => {
        for (const cookie of res.headers['set-cookie'] ?? []) {
          const pair = cookie.split(';')[0], separator = pair.indexOf('=');
          const key = pair.slice(0, separator), value = pair.slice(separator + 1);
          if (!value || /Max-Age=0/.test(cookie)) cookies.delete(key); else cookies.set(key, value);
        }
        let text = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { text += chunk; });
        res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, text }));
      });
      req.on('error', reject);
      req.end(body);
    });
  };
  const post = (route: string, from = origin) => request(route, 'POST', { origin: from, 'content-type': 'application/x-www-form-urlencoded' }, 'method=email');
  const login = async (verified: boolean, provisioned = true) => {
    emailVerified = verified;
    currentSubject = provisioned ? subject : 'auth0|unknown';
    const login = await post(identity + '/login');
    assert.equal(login.status, 302);
    assert.equal(login.headers['referrer-policy'], 'no-referrer');
    authorization = new URL(login.headers.location!).searchParams;
    assert.equal(authorization.get('code_challenge_method'), 'S256');
    const callback = await request(identity + '/callback?code=fixture&state=' + encodeURIComponent(authorization.get('state')!));
    assert.equal(callback.headers.location, '/access');
    assert.equal(callback.headers['referrer-policy'], 'no-referrer');
    const cookie = callback.headers['set-cookie']?.find(c => c.startsWith('__Host-finanzasAuth='));
    assert.ok(cookie);
    for (const attr of ['HttpOnly', 'Secure', 'Path=/', 'SameSite=Lax']) assert.ok(cookie.includes(attr));
    assert.doesNotMatch(cookie, /Domain=/i);
  };
  return { request, post, login, calls, profileId };
}

test('the Railway probe is empty, the origin is exact and only built client files are served', async t => {
  const { request, calls } = await fixture(t);
  const probe = { host: 'healthcheck.railway.app', 'x-forwarded-host': undefined, 'x-forwarded-proto': undefined };
  const health = await request('/healthz', 'GET', probe);
  assert.equal(health.status, 200);
  assert.equal(health.text, '');
  assert.equal(health.headers['set-cookie'], undefined);
  assert.equal((await request('/healthz')).status, 200);
  assert.equal((await request('/access', 'GET', probe)).status, 421);
  assert.equal((await request('/', 'GET', { 'x-forwarded-host': undefined })).status, 200);
  for (const change of [{ host: 'other.up.railway.app' }, { 'x-forwarded-proto': undefined },
    { 'x-forwarded-host': 'other.up.railway.app' }, { 'x-forwarded-proto': 'http' },
    { 'x-forwarded-proto': 'https, http' }, { 'x-forwarded-port': '3000' }, { forwarded: 'proto=https' }]) {
    assert.equal((await request('/', 'GET', change)).status, 421);
  }
  for (const route of ['/', '/access', '/access/', '/app', '/app/']) {
    const page = await request(route);
    assert.match(page.text, /Fictional pilot/);
    assert.equal(page.headers['referrer-policy'], 'same-origin');
    assert.equal((await request(route, 'HEAD')).headers['referrer-policy'], 'same-origin');
  }
  const asset = await request('/assets/sample.js');
  assert.equal(asset.text, '/* asset fixture */');
  assert.equal(asset.headers['referrer-policy'], 'no-referrer');
  for (const route of ['/server.ts', '/@vite/client', '/api/assistant-chat', '/api/parse-movement', '/does-not-exist']) {
    assert.equal((await request(route)).status, 404);
  }
  assert.deepEqual(calls, { bindings: 0, profiles: 0, reads: 0 });
});

test('only an existing verified identity can read its profile; no write, receipt or operator route is exposed', async t => {
  const { request, post, login, calls, profileId } = await fixture(t);
  const document = profiles + '/' + profileId + '/document';
  const anonymous = await request(profiles);
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers['referrer-policy'], 'no-referrer');
  for (const route of [identity + '/login', identity + '/logout']) {
    assert.equal((await request(route, 'POST')).status, 403);
    assert.equal((await post(route, 'null')).status, 403);
    assert.equal((await post(route, 'https://other.invalid')).status, 403);
  }
  const rejected = await request(identity + '/callback?error=access_denied&error_description=private-fixture');
  assert.equal(rejected.status, 303);
  assert.equal(rejected.headers.location, '/access?authError=provider');
  assert.equal(rejected.headers['referrer-policy'], 'no-referrer');
  assert.doesNotMatch(rejected.text, /private-fixture/);
  await login(false);
  assert.equal(JSON.parse((await request(identity + '/session')).text).emailVerified, false);
  assert.equal((await request(profiles)).status, 403);
  assert.equal(calls.bindings, 0);
  await login(true, false);
  assert.equal((await request(profiles)).status, 403);
  assert.equal(calls.bindings, 1);
  await login(true);
  assert.equal(JSON.parse((await request(identity + '/session')).text).emailVerified, true);
  const list = await request(profiles);
  assert.equal(list.status, 200);
  assert.equal(list.headers['x-finanzas-registry-mode'], 'read-only');
  assert.equal(JSON.parse(list.text).profiles[0].id, profileId);
  assert.equal((await request(document)).status, 200);
  assert.equal((await request(profiles + '/' + randomUUID() + '/document')).status, 404);
  const previous = { ...calls };
  for (const route of [document, document.toUpperCase(), document + '/', document.replace('registry/', 'registry//'), document + '?v=1']) {
    for (const method of ['PUT', 'POST', 'PATCH', 'DELETE']) assert.equal((await request(route, method)).status, 405);
  }
  for (const route of [profiles + '/' + profileId + '/operations/' + randomUUID(), identity + '/activate-profile']) {
    assert.equal((await request(route)).status, 404);
  }
  assert.deepEqual(calls, previous);
  const logout = await post(identity + '/logout');
  assert.equal(logout.status, 302);
  assert.equal(logout.headers['referrer-policy'], 'no-referrer');
  const providerLogout = new URL(logout.headers.location!);
  assert.equal(providerLogout.searchParams.get('returnTo') ?? providerLogout.searchParams.get('post_logout_redirect_uri'), origin + '/access');
  assert.equal((await request(profiles)).status, 401);
});
