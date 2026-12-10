import { access } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import path from 'node:path';
import { createRailwayPilotApp, readRailwayPilot } from '../server/railwayPilot';
import { configuredRailwayRegistry } from '../server/registry/railwayConfig';

async function start() {
  const config = readRailwayPilot(process.env);
  const dist = path.resolve('dist');
  await access(path.join(dist, 'index.html'));
  const registry = await configuredRailwayRegistry(process.env);
  try {
    const app = createRailwayPilotApp(config, registry, dist);
    const server = createServer(app);
    let stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
      const deadline = setTimeout(() => process.exit(1), 10000);
      deadline.unref();
      server.close(async () => {
        try { await registry.close(); }
        catch { process.exitCode = 1; }
        finally { clearTimeout(deadline); }
      });
    };
    server.listen(config.port, '0.0.0.0');
    await once(server, 'listening');
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    server.on('error', () => { process.exitCode = 1; stop(); });
    console.log('RAILWAY_PILOT_READY');
  } catch {
    await registry.close();
    throw new Error('RAILWAY_PILOT_START_REFUSED');
  }
}

try { await start(); }
catch {
  console.error('RAILWAY_PILOT_START_REFUSED');
  process.exitCode = 1;
}
