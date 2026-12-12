import assert from 'node:assert/strict';
import test from 'node:test';
import {isAttestedTarget} from './attestation';
import {developmentRuntimeLease, strictEnvironment} from './libpq';
import {readApiMetadata} from './railwayMetadata';
import {runtimeTarget as target} from './runtimeTarget';
import {controlPlaneRequestPlan} from './validation';

const uri = `postgresql://finanzas_runtime:FICTIONAL@${target.pooledHost}/neondb?sslmode=require&channel_binding=require`;
const credential = {metadataToken: 'fictional-read-credential'};
const urls = controlPlaneRequestPlan(target);
const metadata = [
  {project: {id: target.projectId, region_id: target.region, private: 'discard'}},
  {branch: {id: target.branchId, project_id: target.projectId, name: target.branchName, default: false}},
  {endpoint: {id: target.endpointId, project_id: target.projectId, branch_id: target.branchId, host: target.directHost, type: 'read_write'}},
];

test('Railway pins the control plane, renews shared evidence and fails closed on drift', async t => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  let changed = false;
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push(url);
    assert.ok(urls.includes(url));
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.body, undefined);
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer ' + credential.metadataToken);
    const body = changed && url === urls[1] ? {branch: {...metadata[1].branch, default: true}} : metadata[urls.indexOf(url)];
    return Response.json(body);
  });
  for (const candidate of [uri.replace('finanzas_runtime', 'finanzas_migrator'), uri.replace('-pooler.', '.')]) {
    await assert.rejects(developmentRuntimeLease(candidate, credential));
  }
  assert.equal(calls.length, 0);
  const lease = await developmentRuntimeLease(uri, credential);
  assert.deepEqual(calls, urls);
  assert.equal(isAttestedTarget(target), false);
  const env = strictEnvironment(lease.connection, '/system-trust.pem', {});
  assert.equal(env.PGSSLMODE, 'verify-full');
  assert.equal(env.PGCHANNELBINDING, 'require');
  assert.equal(env.PGREQUIREAUTH, 'scram-sha-256');
  assert.equal(env.PGHOST, target.pooledHost);
  assert.equal(env.PGUSER, 'finanzas_runtime');
  assert.equal(env.FINANZAS_NEON_METADATA_TOKEN, undefined);
  now += 239999;
  await lease.refresh();
  assert.equal(calls.length, 3);
  now++;
  changed = true;
  const expired = await Promise.allSettled([lease.refresh(), lease.refresh()]);
  assert.ok(expired.every(result => result.status === 'rejected'));
  assert.deepEqual(calls.slice(3), urls);
  changed = false;
  await Promise.all([lease.refresh(), lease.refresh()]);
  assert.deepEqual(calls.slice(6), urls);
});

test('Railway rejects bad credentials and unsafe or unreadable metadata without returning provider text', async t => {
  let response = () => new Response('private provider text', {status: 403});
  const request = t.mock.method(globalThis, 'fetch', async () => response());
  for (const invalid of ['', 'a\nb', 'a\n', 'a b']) {
    await assert.rejects(readApiMetadata(target, invalid), {message: 'NEON_CONFIGURATION'});
  }
  assert.equal(request.mock.callCount(), 0);
  await assert.rejects(readApiMetadata(target, credential.metadataToken), {message: 'NEON_TARGET_REFUSED'});
  for (const body of ['x'.repeat(131073), '{broken json', '{}']) {
    response = () => new Response(body);
    await assert.rejects(readApiMetadata(target, credential.metadataToken), {message: 'NEON_TARGET_REFUSED'});
  }
});
