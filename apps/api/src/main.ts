import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { staticWeb } from './static-web.js';
import { assertMailConfigured } from './auth-mail.js';

const config = readConfig();
if (config.accountsEnabled) assertMailConfigured();
const app = await createApp();
if (config.serveWeb) {
  const directory =
    process.env['WEB_DIST_DIR'] ??
    fileURLToPath(new URL('../../web/dist/typica/browser/', import.meta.url));
  app.use(await staticWeb(directory, config.webOrigin, process.env['NODE_ENV'] === 'production'));
}
await app.listen(config.port, config.host);
