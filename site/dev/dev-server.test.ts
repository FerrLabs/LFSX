import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const HOST = '127.0.0.1';
const STARTUP_TIMEOUT_MS = 120_000;
const REQUEST_TIMEOUT_MS = 180_000;
const SHUTDOWN_TIMEOUT_MS = 10_000;

let server: ChildProcess;
let closed: Promise<unknown>;
let origin: string;
let output = '';

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, HOST);
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, 'close');
  return port;
}

function signalServer(signal: NodeJS.Signals): void {
  if (server.pid === undefined) return;
  try {
    process.kill(-server.pid, signal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

async function waitUntilListening(): Promise<void> {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    assert.equal(server.exitCode, null, `the dev server exited\n${output}`);
    try {
      await fetch(origin, { method: 'HEAD', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      return;
    } catch {
      await sleep(250);
    }
  }
  assert.fail(`the dev server did not answer within ${STARTUP_TIMEOUT_MS}ms\n${output}`);
}

before(async () => {
  const port = await freePort();
  origin = `http://${HOST}:${port}`;
  server = spawn('pnpm', ['dev', '--host', HOST, '--port', String(port), '--strictPort'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  closed = once(server, 'close');
  for (const stream of [server.stdout, server.stderr]) {
    stream?.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
  }
  await waitUntilListening();
});

after(async () => {
  signalServer('SIGTERM');
  const escalation = setTimeout(() => signalServer('SIGKILL'), SHUTDOWN_TIMEOUT_MS);
  await closed;
  clearTimeout(escalation);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    signalServer(signal);
    process.exit(1);
  });
}

for (const path of ['/', '/docs/quickstart/']) {
  test(`the dev server renders ${path}`, async () => {
    const response = await fetch(new URL(path, origin), {
      headers: { accept: 'text/html' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body = await response.text();
    assert.equal(response.status, 200, `${body.slice(0, 2000)}\n${output}`);
  });
}
