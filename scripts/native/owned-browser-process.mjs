import {execFile} from 'node:child_process';
import {once} from 'node:events';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);
export const crashMechanism = process.platform === 'win32' ? 'taskkill /T /F' : 'SIGKILL process group';

// Only accepts the ChildProcess created by the isolated test. Never targets a browser by name.
export async function forceCloseOwnedProcess(child) {
  if (!Number.isSafeInteger(child?.pid) || child.pid <= 0) throw new Error('An owned positive process ID is required.');
  if (child.exitCode !== null || child.signalCode !== null) return;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15000);
  const exited = once(child, 'exit', {signal: abort.signal});
  // Attach the rejection handler before invoking the platform command.
  exited.catch(() => {});
  try {
    if (process.platform === 'win32') {
      try {
        await execFileAsync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {windowsHide: true, timeout: 10000});
      } catch (error) {
        if (child.exitCode === null && child.signalCode === null) throw error;
      }
    } else {
      try { process.kill(-child.pid, 'SIGKILL'); }
      catch (error) { if (error.code !== 'ESRCH') throw error; }
    }
    await exited;
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
}
