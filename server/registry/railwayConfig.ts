import {X509Certificate} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {developmentRuntimeLease} from '../neon/libpq';
import {readRailwayPilot} from '../railwayPilot';
import {strictRegistryPool} from './libpq';
import {readOnlyRegistryWithTransport} from './service';

const systemCa = '/etc/ssl/certs/ca-certificates.crt';
const psql18 = '/usr/lib/postgresql/18/bin/psql';
const alternateSources = new Set([
  'FINANZAS_NEON_CLI', 'FINANZAS_NEON_PROFILE', 'FINANZAS_NEON_AUTHORIZED', 'DATABASE_URL',
  'PGPASSWORD', 'PGPASSFILE', 'PGSERVICE', 'PGSERVICEFILE', 'PGHOST', 'PGHOSTADDR', 'PGUSER', 'PGPORT', 'PGDATABASE', 'PGOPTIONS',
  'LD_PRELOAD', 'LD_LIBRARY_PATH', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
]);

export function validateRailwayTransportEnvironment(env: NodeJS.ProcessEnv): void {
  const alternate = Object.keys(env).some(name => env[name] &&
    (name.startsWith('NEON_') || name.startsWith('FINANZAS_DB_') || alternateSources.has(name)));
  if (alternate ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
      (env.FINANZAS_REGISTRY_CA_FILE !== undefined && env.FINANZAS_REGISTRY_CA_FILE !== systemCa) ||
      (env.FINANZAS_REGISTRY_PSQL !== undefined && env.FINANZAS_REGISTRY_PSQL !== psql18)) {
    throw Error('REGISTRY_CONFIGURATION_REFUSED');
  }
}

export async function configuredRailwayRegistry(env: NodeJS.ProcessEnv) {
  try {
    readRailwayPilot(env);
    validateRailwayTransportEnvironment(env);
    if (process.platform !== 'linux') throw Error();
    new X509Certificate(readFileSync(systemCa));
    const lease = await developmentRuntimeLease(env.FINANZAS_REGISTRY_RUNTIME_URL ?? '', {
      metadataToken: env.FINANZAS_NEON_METADATA_TOKEN ?? '',
    });
    const pool = strictRegistryPool(lease.connection, systemCa, psql18, lease.refresh);
    return Object.freeze({...readOnlyRegistryWithTransport(pool), close: () => pool.end()});
  } catch {
    throw Error('REGISTRY_CONFIGURATION_REFUSED');
  }
}
