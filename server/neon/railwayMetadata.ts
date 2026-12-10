import {NeonFailure, type ControlPlaneEvidence, type ReviewedTarget} from './approval';
import {normalizeMetadata} from './metadata';
import {controlPlaneRequestPlan} from './validation';

async function getMetadataJson(url: string, token: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {Accept: 'application/json', Authorization: `Bearer ${token}`},
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok || !response.body) throw new NeonFailure('TARGET_REFUSED');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 131072) throw new NeonFailure('TARGET_REFUSED');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    controller.abort();
    clearTimeout(timeout);
  }
}

/** Evidence only. The caller must independently authorize the exact database target. */
export async function readApiMetadata(target: ReviewedTarget, token: string): Promise<ControlPlaneEvidence> {
  if (typeof token !== 'string' || !token.length || token.length > 8192 ||
      /[^\x21-\x7e]/.test(token) || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    throw new NeonFailure('CONFIGURATION');
  }
  const urls = controlPlaneRequestPlan(target);
  const startedAt = new Date().toISOString();
  try {
    const [project, branch, endpoint] = await Promise.all(urls.map(url => getMetadataJson(url, token)));
    return normalizeMetadata(target, project, branch, endpoint, startedAt);
  } catch {
    // Provider diagnostics and responses may contain sensitive fields.
    throw new NeonFailure('TARGET_REFUSED');
  }
}
