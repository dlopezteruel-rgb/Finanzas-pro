import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {forceCloseOwnedProcess} from '../native/owned-browser-process.mjs';

test('rejects invalid process IDs before issuing a termination command', async () => {
  for (const pid of [undefined, 0, -1, 1.5, '123']) {
    await assert.rejects(forceCloseOwnedProcess({pid, exitCode: null, signalCode: null}), /owned positive/);
  }
});

test('forcibly closes only its spawned fixture and can be called again after exit', {timeout: 20000}, async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    detached: true, windowsHide: true, stdio: 'ignore',
  });
  await once(child, 'spawn');
  try {
    await forceCloseOwnedProcess(child);
    assert.ok(child.exitCode !== null || child.signalCode !== null);
    await forceCloseOwnedProcess(child);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
});
