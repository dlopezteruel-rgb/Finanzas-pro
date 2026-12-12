import path from 'node:path';
import express, { type ErrorRequestHandler } from 'express';
import type { ConfigParams } from 'express-openid-connect';
import { readAuthConfig } from './identity/config';
import { createIdentityRouter } from './identity/router';
import { NeonFailure, requireStageBAuthorization } from './neon/approval';
import { developmentIssuer } from './registry/activation';
import { reviewedProfileActivation } from './registry/activationApproval';
import { RegistryFailure, type RegistryBackend } from './registry/service';

type Environment = Record<string, string | undefined>;
type PilotRegistry = Pick<RegistryBackend, 'sessionBinding' | 'profiles' | 'read'>;

function assertOperatorGatesClosed() {
  try {
    requireStageBAuthorization();
  } catch (error) {
    if (error instanceof NeonFailure && error.code === 'STAGE_B_NOT_AUTHORIZED' && reviewedProfileActivation() === null) return;
  }
  throw new Error('RAILWAY_PILOT_CONFIGURATION_REFUSED');
}

export function readRailwayPilot(env: Environment) {
  const hostname = env.RAILWAY_PUBLIC_DOMAIN ?? '';
  const port = Number(env.PORT);
  const refused = () => new Error('RAILWAY_PILOT_CONFIGURATION_REFUSED');
  if (env.FINANZAS_RAILWAY_PILOT !== 'true' || env.NODE_ENV !== 'development' ||
      env.RAILWAY_ENVIRONMENT_NAME !== 'development' || env.FINANZAS_REGISTRY_MODE !== 'neon-development' ||
      (env.APP_BASE_PATH !== undefined && env.APP_BASE_PATH !== '/') ||
      !/^[1-9][0-9]{0,4}$/.test(env.PORT ?? '') || port > 65535 ||
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.up\.railway\.app$/.test(hostname) ||
      env.AUTH0_BASE_URL !== 'https://' + hostname ||
      ![developmentIssuer, developmentIssuer.slice(0, -1)].includes(env.AUTH0_ISSUER_BASE_URL ?? '') ||
      env.FINANZAS_DEVELOPMENT_WITNESS === 'true' || env.FINANZAS_MOBILE_PREVIEW ||
      env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.NODE_DEBUG || env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw refused();

  const auth = readAuthConfig(env);
  if (!auth.ready || !auth.secure || auth.origin !== env.AUTH0_BASE_URL || auth.issuer !== developmentIssuer ||
      auth.clientID !== 'ftcL0ouXCxkwPOzGzRfrVyOEwXwkCWDn') throw refused();
  assertOperatorGatesClosed();
  return { hostname, port, auth };
}

const identity = '/api/identity';
const profiles = identity + '/registry/profiles';
const documentRoute = /^\/api\/identity\/registry\/profiles\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\/document$/;
const pageRoutes = new Set(['/', '/app', '/app/', '/access', '/access/']);
const assetRoute = /^\/(?:assets\/[A-Za-z0-9_-]+\.(?:js|css)|brand\/finanzas-mark\.svg|preview\/inicio-demo(?:-(?:en|fr|it|pt))?\.jpg|chart-licenses\.txt)$/;

export function createRailwayPilotApp(config: ReturnType<typeof readRailwayPilot>, reads: PilotRegistry,
  distDirectory: string, transport?: ConfigParams['customFetch']) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.enable('case sensitive routing');
  app.enable('strict routing');

  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
    const host = req.headersDistinct.host;
    const probe = req.originalUrl === '/healthz' && (req.method === 'GET' || req.method === 'HEAD');
    // Railway uses a separate host for its internal deployment probe. It serves only this empty response.
    if (probe && host?.length === 1 && host[0] === 'healthcheck.railway.app') return void res.status(200).end();
    if (host?.length !== 1 || host[0] !== config.hostname ||
        (req.headers['x-forwarded-host'] !== undefined && req.headers['x-forwarded-host'] !== config.hostname) ||
        req.headers['x-forwarded-proto'] !== 'https' || req.headers.forwarded !== undefined ||
        (req.headers['x-forwarded-port'] !== undefined && req.headers['x-forwarded-port'] !== '443')) {
      return void res.status(421).json({ error: 'REQUEST_REJECTED' });
    }
    if (probe) return void res.status(200).end();
    next();
  });

  // Only these exact verb/path pairs reach the shared authentication and registry router.
  // In particular, Express's optional trailing slash and case folding cannot expand this surface.
  const unavailable = async (): Promise<never> => { throw new RegistryFailure('RESOURCE_DENIED'); };
  const registry: RegistryBackend = {
    sessionBinding: identity => reads.sessionBinding(identity),
    profiles: session => reads.profiles(session),
    read: (session, profileId) => reads.read(session, profileId),
    receipt: unavailable, write: unavailable,
  };
  const router = createIdentityRouter(config.auth, transport, registry, undefined, true);
  app.use((req, res, next) => {
    const route = req.originalUrl.split('?', 1)[0];
    if (req.method === 'GET' && route === profiles) res.set('X-Finanzas-Registry-Mode', 'read-only');
    if (req.method === 'POST' && (route === identity + '/login' || route === identity + '/logout')) return router(req, res, next);
    if (req.method === 'GET' && (route === identity + '/session' || route === identity + '/callback' ||
        route === profiles || documentRoute.test(route))) return router(req, res, next);
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.status(405).json({ error: 'REQUEST_REJECTED' });
    next();
  });

  const dist = path.resolve(distDirectory);
  const serveAsset = express.static(dist, { index: false, redirect: false, cacheControl: false });
  app.use((req, res, next) => {
    if (pageRoutes.has(req.path)) {
      // The browser needs its own Origin for same-origin login and logout form navigations.
      return res.sendFile(path.join(dist, 'index.html'), {
        cacheControl: false, headers: { 'Referrer-Policy': 'same-origin' },
      });
    }
    if (assetRoute.test(req.path)) return serveAsset(req, res, next);
    next();
  });
  app.use((_req, res) => res.status(404).json({ error: 'NOT_FOUND' }));
  const handleError: ErrorRequestHandler = (_error, _req, res, _next) => {
    if (res.headersSent) { res.destroy(); return; }
    res.status(503).json({ error: 'UNAVAILABLE' });
  };
  app.use(handleError);
  return app;
}
