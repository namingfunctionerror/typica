import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const mainPath = fileURLToPath(new URL('../dist/main.js', import.meta.url));
function start(port, accountsEnabled) {
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://unused:unused@127.0.0.1:1/unused',
    WEB_ORIGIN: 'https://typica-production.up.railway.app',
    HOST: '127.0.0.1',
    PORT: String(port),
    SERVE_WEB: 'false',
  };
  for (const key of [
    'COOKIE_SECURE',
    'AUTH_MAIL_PROVIDER',
    'AUTH_MAIL_FROM',
    'RESEND_API_KEY',
    'ACCOUNTS_ENABLED',
  ])
    delete env[key];
  if (accountsEnabled !== undefined) env.ACCOUNTS_ENABLED = accountsEnabled;
  const child = spawn(process.execPath, [mainPath], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (data) => {
    output += data;
  });
  child.stderr.on('data', (data) => {
    output += data;
  });
  return { child, output: () => output };
}

test('the production entrypoint still refuses missing mail configuration with accounts enabled', async () => {
  for (const accountsEnabled of [undefined, 'true']) {
    const process = start(0, accountsEnabled);
    const deadline = setTimeout(() => process.child.kill('SIGKILL'), 5000);
    try {
      const [code] = await once(process.child, 'close');
      assert.equal(code, 1);
      assert.match(process.output(), /Email delivery is not configured/);
    } finally {
      clearTimeout(deadline);
    }
  }
});

test('explicit guest-only mode starts production without a mail provider or database connection', async (t) => {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  const process = start(port, 'false');
  t.after(async () => {
    if (process.child.exitCode !== null) return;
    const exited = once(process.child, 'exit');
    const deadline = setTimeout(() => process.child.kill('SIGKILL'), 5000);
    process.child.kill('SIGTERM');
    try {
      await exited;
    } finally {
      clearTimeout(deadline);
    }
  });
  const deadline = Date.now() + 5000;
  let response;
  while (Date.now() < deadline) {
    assert.equal(process.child.exitCode, null, process.output());
    try {
      response = await fetch(`http://127.0.0.1:${port}/api/auth/session`);
      break;
    } catch {
      await delay(25);
    }
  }
  assert.ok(response, process.output());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    accountsEnabled: false,
    user: null,
    profileId: null,
    providers: [],
  });
});
