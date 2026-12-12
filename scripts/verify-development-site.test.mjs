import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { verifyDevelopmentSite } from './verify-development-site.mjs';

const origin = 'https://development.invalid';
const jsPath = '/assets/application-123.js';
const cssPath = '/assets/application-456.css';
const sessionPath = '/api/identity/session';
const profilesPath = '/api/identity/registry/profiles';
const index = `<script type="module" src="${jsPath}"></script><link rel="stylesheet" href="${cssPath}">`;
const script = 'console.log("build A");';
const style = 'body { color: black; }';
const session = { status: 'signed-out', methods: { email: true }, financialAccess: false };

function jsonResponse(body, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' } });
}

async function fixture(t, overrides = {}) {
  const tempRoot = resolve(tmpdir());
  const dist = await mkdtemp(join(tempRoot, 'finanzas-site-test-'));
  t.after(async () => {
    assert.equal(dirname(dist), tempRoot);
    assert.ok(basename(dist).startsWith('finanzas-site-test-'));
    await rm(dist, { recursive: true, force: true });
  });
  await mkdir(join(dist, 'assets'));
  await Promise.all([
    writeFile(join(dist, 'index.html'), index),
    writeFile(join(dist, jsPath.slice(1)), script),
    writeFile(join(dist, cssPath.slice(1)), style),
  ]);
  const html = () => new Response(index, { headers: { 'content-type': 'Text/HTML; charset=utf-8', 'referrer-policy': 'same-origin' } });
  const routes = {
    '/': html, '/access': html, '/app': html,
    [jsPath]: () => new Response(script, { headers: { 'content-type': 'text/javascript' } }),
    [cssPath]: () => new Response(style, { headers: { 'content-type': 'text/css' } }),
    [sessionPath]: () => jsonResponse(session),
    [profilesPath]: () => jsonResponse({ error: 'SESSION_REQUIRED' }, 401),
    ...overrides,
  };
  const visited = [];
  async function request(url, options) {
    visited.push(url.pathname);
    assert.equal(url.origin, origin);
    assert.equal(url.username + url.password + url.search + url.hash, '');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    const headers = new Headers(options.headers);
    assert.equal(headers.has('authorization'), false);
    assert.equal(headers.has('cookie'), false);
    assert.ok(Object.hasOwn(routes, url.pathname), `Unexpected path: ${url.pathname}`);
    return routes[url.pathname]();
  }
  return { run: options => verifyDevelopmentSite(origin, dist, request, options), visited };
}

test('development site verifies the compiled pages and both anonymous identity endpoints', async t => {
  const { run, visited } = await fixture(t);
  assert.deepEqual(await run(), {
    origin, indexSha256: createHash('sha256').update(index).digest('hex'),
    entryAssetsVerified: 2, session: 'signed-out', profilesHttp: 401,
  });
  assert.deepEqual(visited.sort(), ['/', '/access', '/app', jsPath, cssPath, sessionPath, profilesPath].sort());
});

test('development site rejects a different bundle served with the expected name and length', async t => {
  const { run } = await fixture(t, {
    [jsPath]: () => new Response(script.replace('build A', 'build B'), { headers: { 'content-type': 'text/javascript' } }),
  });
  await assert.rejects(run, /contents differ from the local build/);
});

test('Railway pilot checks the read-only response and an empty health endpoint anonymously', async t => {
  const profiles = () => Response.json({ error: 'SESSION_REQUIRED' }, {
    status: 401, headers: { 'cache-control': 'no-store', 'x-finanzas-registry-mode': 'read-only', 'referrer-policy': 'no-referrer' },
  });
  const mode = { railwayPilot: true };
  const healthy = await fixture(t, { [profilesPath]: profiles, '/healthz': () => new Response(null) });
  const result = await healthy.run(mode);
  assert.equal(result.healthHttp, 200);
  assert.equal(result.registryMode, 'read-only');
  const missingMode = await fixture(t);
  await assert.rejects(missingMode.run(mode), /read-only/);
  const blockedForm = await fixture(t, { '/access': () => new Response(index, { headers: {
    'content-type': 'text/html', 'referrer-policy': 'no-referrer',
  } }) });
  await assert.rejects(blockedForm.run(mode), /\/access: expected Referrer-Policy same-origin/);
  const looseIdentity = await fixture(t, { [sessionPath]: () => Response.json(session, { headers: {
    'cache-control': 'no-store', 'referrer-policy': 'same-origin',
  } }) });
  await assert.rejects(looseIdentity.run(mode), /\/session: expected Referrer-Policy no-referrer/);
  const htmlFallback = await fixture(t, { [profilesPath]: profiles, '/healthz': () => new Response(index) });
  await assert.rejects(htmlFallback.run(mode), /\/healthz: contents differ/);
});

test('development site rejects an unavailable profiles API', async t => {
  const { run } = await fixture(t, { [profilesPath]: () => jsonResponse({ error: 'REGISTRY_UNAVAILABLE' }, 503) });
  await assert.rejects(run, /\/profiles:.*503/);
});

test('development site rejects an authenticated session for an anonymous request', async t => {
  const { run } = await fixture(t, { [sessionPath]: () => jsonResponse({ ...session, status: 'authenticated' }) });
  await assert.rejects(run, /anonymous session/);
});

test('development site rejects an HTML fallback served for the session endpoint', async t => {
  const { run } = await fixture(t, {
    [sessionPath]: () => new Response(index, { headers: { 'content-type': 'text/html' } }),
  });
  await assert.rejects(run, /\/session:.*content type/);
});

test('development site rejects a redirect without requesting its destination', async t => {
  const { run, visited } = await fixture(t, { '/': () => Response.redirect('https://elsewhere.invalid/', 302) });
  await assert.rejects(run, /302/);
  assert.deepEqual(visited, ['/']);
});

test('development site rejects origins containing credentials before making a request', async () => {
  let requests = 0;
  await assert.rejects(
    () => verifyDevelopmentSite('https://example:fixture@development.invalid', 'unused', () => { requests++; }),
    /without credentials/,
  );
  assert.equal(requests, 0);
});
