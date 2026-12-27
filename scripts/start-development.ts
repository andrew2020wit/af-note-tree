import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { type AddressInfo, createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

import { buildMain } from './build-main.ts';

const host = '127.0.0.1';
const serverStartTimeoutMilliseconds = 120_000;

// A free port keeps us away from other Angular projects on the default port.
async function findFreePort(): Promise<number> {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');

  return port;
}

async function waitForServer(url: string, serverProcess: ChildProcess): Promise<void> {
  const deadline = Date.now() + serverStartTimeoutMilliseconds;

  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) {
      throw new Error('The Angular development server stopped unexpectedly');
    }

    try {
      const response = await fetch(url);

      if (response.ok) {
        return;
      }
    } catch {
      // The server is not listening yet.
    }

    await delay(200);
  }

  throw new Error('The Angular development server did not start in time');
}

const port = await findFreePort();
const serverUrl = `http://${host}:${port}`;

const serverProcess = spawn(
  process.execPath,
  ['node_modules/@angular/cli/bin/ng.js', 'serve', '--host', host, '--port', String(port)],
  { stdio: ['ignore', 'inherit', 'inherit'] },
);

try {
  await Promise.all([buildMain(), waitForServer(serverUrl, serverProcess)]);

  // Extra arguments go to Electron: npm start -- --remote-debugging-port=9222
  const electronProcess = spawn(
    process.execPath,
    ['node_modules/electron/cli.js', '.', ...process.argv.slice(2)],
    {
      stdio: 'inherit',
      env: { ...process.env, AF_NOTE_TREE_DEVELOPMENT_SERVER_URL: serverUrl },
    },
  );

  await once(electronProcess, 'exit');
  process.exitCode = electronProcess.exitCode ?? 1;
} finally {
  serverProcess.kill();
}
