import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import net from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const children = new Set();
const controller = new AbortController();
let stopping;

function run(command, args, persistent = false) {
  controller.signal.throwIfAborted();
  const child = spawn(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
    // A new process group contains only this command and its descendants.
    detached: process.platform !== 'win32',
  });
  const entry = { child, persistent };
  children.add(entry);
  const completion = new Promise((resolve, reject) => {
    child.once('error', (error) => {
      children.delete(entry);
      reject(error);
      if (persistent) void stop(1);
    });
    child.once('exit', (code, signal) => {
      if (!persistent) children.delete(entry);
      if (code === 0) resolve();
      else reject(new Error(`${command} exited ${signal ?? code}`));
      if (persistent && !stopping) {
        console.error(`${command} stopped unexpectedly; shutting down the services started here.`);
        void stop(code || 1);
      }
    });
  });
  // Persistent services are monitored above rather than awaited by the caller.
  if (persistent) void completion.catch(() => {});
  return completion;
}

function npm(args, persistent = false) {
  // npm run supplies the CLI path; invoking it through Node also works on Windows.
  if (process.env.npm_execpath) {
    return run(process.execPath, [process.env.npm_execpath, ...args], persistent);
  }
  if (process.platform === 'win32') {
    throw new Error('Start this launcher with npm run dev so the npm CLI path is available.');
  }
  return run('npm', args, persistent);
}

function listening(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(1_000, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

async function waitPort(port) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    controller.signal.throwIfAborted();
    if (await listening(port)) return;
    await delay(250, undefined, { signal: controller.signal });
  }
  throw new Error(`Service on port ${port} did not start`);
}

async function apiReady() {
  const response = await fetch('http://127.0.0.1:3000/api/health', {
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
  });
  if (!response.ok || (await response.json()).status !== 'ok') {
    throw new Error('Port 3000 is occupied but the Typica API health check failed.');
  }
}

function signalGroup(entry, signal) {
  if (!entry.child.pid) return;
  try {
    process.kill(-entry.child.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') console.error(`Could not stop child group: ${error.message}`);
  }
}

function groupIsAlive(entry) {
  if (!entry.child.pid) return false;
  try {
    process.kill(-entry.child.pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

function stop(code = 0) {
  if (stopping) return stopping;
  controller.abort();
  process.exitCode = code;
  stopping = (async () => {
    const owned = [...children];
    if (process.platform === 'win32') {
      await Promise.all(
        owned
          .filter(({ child }) => child.pid)
          .map(
            ({ child }) =>
              new Promise((resolve) => {
                const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
                  stdio: 'ignore',
                });
                killer.once('exit', resolve);
                killer.once('error', resolve);
              }),
          ),
      );
    } else {
      for (const entry of owned) signalGroup(entry, 'SIGINT');
      const deadline = Date.now() + 8_000;
      while (owned.some(groupIsAlive) && Date.now() < deadline) await delay(100);
      for (const entry of owned) {
        if (groupIsAlive(entry)) signalGroup(entry, 'SIGKILL');
      }
    }
    children.clear();
  })();
  return stopping;
}

process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());

try {
  // Exclusive creation leaves an existing local configuration untouched.
  try {
    await copyFile(resolve(root, '.env.example'), resolve(root, '.env'), constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  await npm(['run', 'build:api']);
  if (!(await listening(54329))) {
    run(process.execPath, ['scripts/db.mjs', 'start'], true);
    await waitPort(54329);
  }
  await npm(['run', 'db:migrate']);
  await npm(['run', 'db:seed']);
  if (!(await listening(3000))) {
    npm(['run', 'start:api'], true);
    await waitPort(3000);
  }
  await apiReady();
  if (!(await listening(4200))) {
    // build:api has already built the shared packages used by the frontend.
    npm(['run', 'start', '-w', '@typica/web', '--', '--port', '4200'], true);
    await waitPort(4200);
  }
  console.log('Typica is available at http://127.0.0.1:4200');
  if (!children.size)
    console.log('All services were already running; their lifetimes are unchanged.');
} catch (error) {
  if (!controller.signal.aborted) console.error(error.message);
  await stop(controller.signal.aborted ? (process.exitCode ?? 0) : 1);
}
