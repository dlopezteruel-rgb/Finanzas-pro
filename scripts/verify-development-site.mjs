import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Run from the checkout that produced the deployed dist/. All requests are anonymous.
export async function verifyDevelopmentSite(origin, dist = 'dist', request = fetch, { railwayPilot = false } = {}) {
  const site = new URL(origin);
  if (site.protocol !== 'https:' || site.origin !== origin.replace(/\/$/, '')) {
    throw new Error('Provide an HTTPS origin without credentials, path, query or fragment.');
  }
  async function get(path, status, contentType, referrerPolicy) {
    const response = await request(new URL(path, site), {
      method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store',
      signal: AbortSignal.timeout(90_000),
    });
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (response.status !== status || (contentType && !contentType.includes(mime))) {
      await response.body?.cancel();
      throw new Error(`${path}: unexpected HTTP status or content type (${response.status}).`);
    }
    if (railwayPilot && referrerPolicy && response.headers.get('referrer-policy') !== referrerPolicy) {
      await response.body?.cancel();
      throw new Error(`${path}: expected Referrer-Policy ${referrerPolicy}.`);
    }
    return response;
  }
  const index = await readFile(resolve(dist, 'index.html'));
  const assets = [...new Set(Array.from(index.toString().matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/g), match => match[1]))];
  if (!assets.some(path => path.endsWith('.js')) || !assets.some(path => path.endsWith('.css'))) {
    throw new Error('Missing compiled application entry points in dist/index.html.');
  }
  async function verifyBytes(path, file, contentType, referrerPolicy) {
    const response = await get(path, 200, contentType, referrerPolicy);
    let offset = 0;
    for await (const chunk of response.body ?? []) {
      if (!file.subarray(offset, offset + chunk.length).equals(chunk)) {
        throw new Error(`${path}: contents differ from the local build.`);
      }
      offset += chunk.length;
    }
    if (offset !== file.length) throw new Error(`${path}: incomplete response.`);
  }
  for (const page of ['/', '/access', '/app']) await verifyBytes(page, index, ['text/html'], 'same-origin');
  for (const path of assets) {
    const file = await readFile(resolve(dist, path.slice(1)));
    await verifyBytes(path, file, path.endsWith('.js') ? ['application/javascript', 'text/javascript'] : ['text/css']);
  }
  async function identity(path, status) {
    const response = await get(path, status, ['application/json'], 'no-referrer');
    if (!response.headers.get('cache-control')?.toLowerCase().split(',').some(v => v.trim() === 'no-store')) {
      throw new Error(`${path}: missing no-store cache policy.`);
    }
    return response;
  }
  const session = await (await identity('/api/identity/session', 200)).json();
  if (session?.status !== 'signed-out' || session.methods?.email !== true || session.financialAccess !== false) {
    throw new Error('The anonymous session does not match the development login configuration.');
  }
  const profileResponse = await identity('/api/identity/registry/profiles', 401);
  const profiles = await profileResponse.json();
  if (profiles?.error !== 'SESSION_REQUIRED') throw new Error('Expected the profiles API to require a session.');
  if (railwayPilot) {
    if (profileResponse.headers.get('x-finanzas-registry-mode') !== 'read-only') {
      throw new Error('Expected the Railway pilot to advertise a read-only registry.');
    }
    await verifyBytes('/healthz', Buffer.alloc(0));
  }
  return { origin: site.origin, indexSha256: createHash('sha256').update(index).digest('hex'),
    entryAssetsVerified: assets.length, session: 'signed-out', profilesHttp: 401,
    ...(railwayPilot ? { healthHttp: 200, registryMode: 'read-only' } : {}) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [origin, mode, ...extra] = process.argv.slice(2);
    if (!origin || extra.length || (mode !== undefined && mode !== '--railway-pilot')) {
      throw new Error('Usage: node scripts/verify-development-site.mjs https://your-development-host [--railway-pilot]');
    }
    console.log(JSON.stringify(await verifyDevelopmentSite(origin, 'dist', fetch, { railwayPilot: mode === '--railway-pilot' }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
