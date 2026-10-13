import { defineConfig } from '@playwright/test';
import base from './playwright.config';

const port = process.env['TYPICA_E2E_PORT'] ?? '4200';
const origin = `http://127.0.0.1:${port}`;

// Exercise the compiled release UI against CI's disposable database and file outbox.
export default defineConfig({
  ...base,
  testMatch: [
    'auth.spec.ts',
    'auth-feedback.spec.ts',
    'home-heading.spec.ts',
    'backend-history.spec.ts',
    'timed-test.spec.ts',
    'typing.spec.ts',
    'routes-seo.spec.ts',
    'localization.spec.ts',
    'multilingual.spec.ts',
    'theme.spec.ts',
    'page-transitions.spec.ts',
    'lazy-loading.spec.ts',
  ],
  workers: 2,
  forbidOnly: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...base.use,
    baseURL: origin,
    channel: undefined,
  },
  webServer: {
    command: 'node apps/api/dist/main.js',
    url: `${origin}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: port,
      WEB_ORIGIN: origin,
      SERVE_WEB: 'true',
      COOKIE_SECURE: 'false',
    },
  },
});
