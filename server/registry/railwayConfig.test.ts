import assert from 'node:assert/strict';
import test from 'node:test';
import {readOnlyRegistryWithTransport, type RegistrySession} from './service';
import type {RegistryPool} from './transport';
import {configuredRailwayRegistry, validateRailwayTransportEnvironment} from './railwayConfig';

const ownerId = 'c6ec875c-3286-49bc-8ab3-4f869af8a720';
const profileId = '1c6e8dfd-6d63-4780-9419-b971c5a51b7f';
const session = (): RegistrySession => ({
  issuer: 'https://identity.invalid/', subject: 'fictional-owner',
  expiresAtMs: Date.now() + 60000, userId: ownerId, authorizationEpoch: 1,
});

test('Railway pins the system trust store and psql 18 and refuses alternative credentials or transports', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => {throw Error('Unexpected request');});
  validateRailwayTransportEnvironment({
    FINANZAS_REGISTRY_CA_FILE: '/etc/ssl/certs/ca-certificates.crt',
    FINANZAS_REGISTRY_PSQL: '/usr/lib/postgresql/18/bin/psql',
  });
  for (const name of ['FINANZAS_NEON_CLI', 'FINANZAS_NEON_PROFILE', 'NEON_API_KEY', 'NEON_API_HOST',
    'FINANZAS_DB_ADMIN_URL', 'FINANZAS_DB_MIGRATOR_URL', 'DATABASE_URL', 'PGPASSWORD',
    'LD_LIBRARY_PATH', 'NODE_EXTRA_CA_CERTS', 'FINANZAS_REGISTRY_PSQL', 'FINANZAS_REGISTRY_CA_FILE']) {
    assert.throws(() => validateRailwayTransportEnvironment({[name]: 'not-used'}), {message: 'REGISTRY_CONFIGURATION_REFUSED'});
  }
  assert.throws(() => validateRailwayTransportEnvironment({NODE_TLS_REJECT_UNAUTHORIZED: '0'}));
  await assert.rejects(configuredRailwayRegistry({}), {message: 'REGISTRY_CONFIGURATION_REFUSED'});
  assert.equal(request.mock.callCount(), 0);
});

function fixture(rls: boolean, owner = true) {
  const queries: string[] = [];
  let releases = 0;
  const pool: RegistryPool = {
    async connect() {
      return {
        async query(sql, values) {
          queries.push(sql);
          let rows: unknown[];
          if (sql === 'BEGIN ISOLATION LEVEL SERIALIZABLE' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SET LOCAL statement_timeout')) rows = [];
          else if (sql === 'SELECT current_user actor,session_user login') rows = [{actor: 'finanzas_runtime', login: 'finanzas_runtime'}];
          else if (sql.startsWith('SELECT r.rolsuper')) {assert.deepEqual(values, ['finanzas_runtime']); rows = [{flags: false}];}
          else if (sql.includes('pg_catalog.row_security_active(c.oid)')) rows = [{protected: rls}];
          else if (sql === 'SELECT * FROM finanzas.resolve_identity($1,$2)') {
            assert.deepEqual(values, ['https://identity.invalid/', 'fictional-owner']);
            rows = [{user_id: ownerId, authorization_epoch: '1'}];
          } else if (sql === "SELECT set_config('finanzas.actor_id',$1,true)") {assert.deepEqual(values, [ownerId]); rows = [];}
          else if (sql.startsWith('SELECT id,label,revision FROM finanzas.profile')) rows = [{id: profileId, label: 'Ficticio', revision: '2'}];
          else if (sql.startsWith('SELECT id FROM finanzas.profile')) {assert.deepEqual(values, [profileId]); rows = owner ? [{id: profileId}] : [];}
          else if (sql.startsWith('SELECT revision,document FROM finanzas.financial_document')) {assert.deepEqual(values, [profileId]); rows = [];}
          else throw Error('Unexpected registry query');
          return {rows, rowCount: rows.length};
        },
        release() {releases++;},
      };
    },
    async end() {},
  };
  return {backend: readOnlyRegistryWithTransport(pool), queries, releases: () => releases};
}

test('Railway exposes session, profiles and document reading with runtime and RLS checks on each transaction', async () => {
  const {backend, queries, releases} = fixture(true);
  assert.deepEqual(Object.keys(backend).sort(), ['profiles', 'read', 'sessionBinding']);
  const actor = session();
  assert.deepEqual(await backend.sessionBinding(actor), {userId: ownerId, authorizationEpoch: 1});
  assert.deepEqual(await backend.profiles(actor), [{id: profileId, label: 'Ficticio', revision: 2}]);
  assert.deepEqual(await backend.read(actor, profileId), {revision: 0, document: null});
  assert.equal(queries.filter(sql => sql.includes('row_security_active')).length, 3);
  assert.equal(queries.filter(sql => sql === 'COMMIT').length, 3);
  assert.equal(releases(), 3);
});

test('Railway refuses inactive RLS, stale identities and foreign profiles before reading the financial document', async () => {
  const actor = session();
  const disabled = fixture(false);
  await assert.rejects(disabled.backend.read(actor, profileId), {message: 'UNAVAILABLE'});
  assert.equal(disabled.queries.some(sql => sql.includes('finanzas.resolve_identity')), false);
  const stale = fixture(true);
  await assert.rejects(stale.backend.read({...actor, authorizationEpoch: 0}, profileId), {message: 'SESSION_REQUIRED'});
  assert.equal(stale.queries.some(sql => sql.includes('set_config')), false);
  const foreign = fixture(true, false);
  await assert.rejects(foreign.backend.read(actor, profileId), {message: 'RESOURCE_DENIED'});
  for (const result of [disabled, stale, foreign]) {
    assert.equal(result.queries.some(sql => sql.startsWith('SELECT revision,document')), false);
    assert.equal(result.queries.at(-1), 'ROLLBACK');
    assert.equal(result.releases(), 1);
  }
});
