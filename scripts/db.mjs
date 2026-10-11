import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectDir = dirname(dirname(fileURLToPath(import.meta.url)));
const localDir = join(projectDir, '.local', 'postgres');
const databaseDir = join(localDir, 'data');
const runtimeFile = join(localDir, 'runtime.json');
const host = '127.0.0.1';
const port = 54329;
const service = 'typica-local-postgres';

function isAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0)
    throw new Error('Invalid process ID in local database state.');
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}

async function readRuntime() {
  try {
    const runtime = JSON.parse(await readFile(runtimeFile, 'utf8'));
    if (
      runtime.service !== service ||
      runtime.databaseDir !== databaseDir ||
      typeof runtime.token !== 'string'
    ) {
      throw new Error('Unrecognized local database state; refusing to control another process.');
    }
    return runtime;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function control(runtime, method = 'GET') {
  if (
    !Number.isInteger(runtime.controlPort) ||
    runtime.controlPort < 1 ||
    runtime.controlPort > 65535
  ) {
    throw new Error('The local database is still starting. Wait for its ready message.');
  }
  const response = await fetch(`http://${host}:${runtime.controlPort}/`, {
    method,
    headers: { authorization: `Bearer ${runtime.token}` },
    signal: AbortSignal.timeout(method === 'POST' ? 15_000 : 2_000),
  });
  const result = await response.json();
  if (
    !response.ok ||
    result.service !== service ||
    result.databaseDir !== databaseDir ||
    result.pid !== runtime.pid
  ) {
    throw new Error('Local database control identity did not match; no process was stopped.');
  }
}

async function assertDatabaseStopped() {
  try {
    const [pidText] = (await readFile(join(databaseDir, 'postmaster.pid'), 'utf8')).split('\n');
    if (isAlive(Number(pidText))) {
      throw new Error(
        'This PostgreSQL data directory is already in use. Stop its owning terminal; this script will not signal an unknown process.',
      );
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function assertPortAvailable() {
  const probe = createTcpServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(port, host, resolve);
  }).catch((error) => {
    if (error.code === 'EADDRINUSE') {
      throw new Error(
        `Port ${host}:${port} is occupied. Stop the native database or Docker service that owns it first.`,
      );
    }
    throw error;
  });
  await new Promise((resolve, reject) =>
    probe.close((error) => (error ? reject(error) : resolve())),
  );
}

async function start() {
  if (process.getuid?.() === 0)
    throw new Error('Run the native database as your normal user, without sudo.');
  await mkdir(localDir, { recursive: true, mode: 0o700 });
  const previous = await readRuntime();
  if (previous && isAlive(previous.pid)) {
    await control(previous);
    console.log(`Typica PostgreSQL is already running at ${host}:${port}.`);
    return;
  }

  const runtime = {
    service,
    databaseDir,
    pid: process.pid,
    token: randomBytes(32).toString('hex'),
    controlPort: 54330,
  };
  let database;
  let ready = false;
  let stopping = false;
  const server = createHttpServer(async (request, response) => {
    if (request.url !== '/' || request.headers.authorization !== `Bearer ${runtime.token}`) {
      response.writeHead(403).end();
      return;
    }
    if (request.method !== 'GET' && request.method !== 'POST') {
      response.writeHead(405).end();
      return;
    }
    response.setHeader('content-type', 'application/json');
    const identity = { service, databaseDir, pid: process.pid };
    if (!ready || stopping) {
      response.writeHead(503).end(JSON.stringify(identity));
      return;
    }
    try {
      if (request.method === 'POST') {
        stopping = true;
        await database.stop();
      }
      response.end(JSON.stringify(identity));
      if (stopping) {
        server.close();
        server.closeIdleConnections();
        console.log('Typica PostgreSQL stopped. Data is preserved.');
      }
    } catch (error) {
      console.error(error);
      response.writeHead(500).end(JSON.stringify(identity));
      stopping = false;
    }
  });

  // Holding a fixed loopback port serializes startup and stale-lock recovery.
  // No process can replace the runtime file before the previous owner releases it.
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(runtime.controlPort, host, resolve);
  }).catch((error) => {
    if (error.code === 'EADDRINUSE') {
      throw new Error(
        `Local database control port ${host}:${runtime.controlPort} is occupied. No process was stopped.`,
      );
    }
    throw error;
  });
  const cleanup = () => {
    try {
      if (JSON.parse(readFileSync(runtimeFile, 'utf8')).token === runtime.token)
        unlinkSync(runtimeFile);
    } catch {
      // A missing or replaced lock must never affect another owner.
    }
  };
  process.on('exit', cleanup);
  let databaseStarted = false;
  try {
    if (previous) await unlink(runtimeFile);
    await writeFile(runtimeFile, JSON.stringify(runtime), { mode: 0o600, flag: 'wx' });
    await assertDatabaseStopped();
    await assertPortAvailable();
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    database = new EmbeddedPostgres({
      databaseDir,
      port,
      user: 'typica',
      password: 'typica',
      authMethod: 'scram-sha-256',
      persistent: true,
      createPostgresUser: false,
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      postgresFlags: ['-h', host, '-k', ''],
      onLog: (message) => process.stdout.write(String(message)),
      onError: (error) => console.error(error),
    });
    if (!existsSync(join(databaseDir, 'PG_VERSION'))) await database.initialise();
    await database.start();
    databaseStarted = true;
    const client = database.getPgClient('postgres', host);
    try {
      await client.connect();
      const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [
        'typica',
      ]);
      if (!existing.rowCount) await client.query('CREATE DATABASE typica');
    } finally {
      await client.end();
    }
    ready = true;
    console.log(`\nTypica PostgreSQL ready at ${host}:${port}; database/user: typica.`);
    console.log(
      'Keep this terminal open. Use Ctrl+C or npm run db:stop to stop; data is preserved.',
    );
  } catch (error) {
    if (databaseStarted) await database.stop();
    cleanup();
    server.close();
    server.closeIdleConnections();
    throw error;
  }
}

async function stop() {
  const runtime = await readRuntime();
  if (!runtime) {
    console.log('No native Typica database is managed by this checkout.');
    return;
  }
  if (!isAlive(runtime.pid)) {
    await assertDatabaseStopped();
    console.log(
      'The native launcher has stopped. The next db:start will recover its stale state; data is preserved.',
    );
    return;
  }
  await control(runtime, 'POST');
  console.log('Typica PostgreSQL stopped. Data is preserved.');
}

try {
  if (process.argv[2] === 'start') await start();
  else if (process.argv[2] === 'stop') await stop();
  else throw new Error('Usage: node scripts/db.mjs <start|stop>');
} catch (error) {
  console.error(error?.message ?? error);
  process.exitCode = 1;
}
