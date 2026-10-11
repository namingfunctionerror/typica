export interface ApiConfig {
  databaseUrl: string;
  webOrigin: string;
  webOrigins: readonly string[];
  cookieSecure: boolean;
  port: number;
  host: string;
  serveWeb: boolean;
  accountsEnabled: boolean;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  if (!env['DATABASE_URL']) throw new Error('DATABASE_URL is required');
  if (env['ACCOUNTS_ENABLED'] !== undefined && !['true', 'false'].includes(env['ACCOUNTS_ENABLED']))
    throw new Error('ACCOUNTS_ENABLED must be true or false');
  const production = env['NODE_ENV'] === 'production';
  if (production && !env['WEB_ORIGIN']) throw new Error('WEB_ORIGIN is required in production');
  const webOrigin = env['WEB_ORIGIN'] ?? 'http://127.0.0.1:4200';
  const webUrl = new URL(webOrigin);
  if (webUrl.origin !== webOrigin) throw new Error('WEB_ORIGIN must be an exact origin');
  if (
    production &&
    (webUrl.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(webUrl.hostname))
  )
    throw new Error('WEB_ORIGIN must be a public HTTPS origin in production');
  if (env['COOKIE_SECURE'] !== undefined && !['true', 'false'].includes(env['COOKIE_SECURE']))
    throw new Error('COOKIE_SECURE must be true or false');
  if (production && env['COOKIE_SECURE'] === 'false')
    throw new Error('COOKIE_SECURE cannot be false in production');
  const webOrigins = [webOrigin];
  // Local browser tabs commonly use either hostname. Only the matching port
  // and protocol are aliases; deployed origins always remain exact.
  if (
    env['NODE_ENV'] !== 'production' &&
    (webUrl.hostname === '127.0.0.1' || webUrl.hostname === 'localhost')
  ) {
    webUrl.hostname = webUrl.hostname === '127.0.0.1' ? 'localhost' : '127.0.0.1';
    webOrigins.push(webUrl.origin);
  }
  const port = Number(env['PORT'] ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT');
  return {
    databaseUrl: env['DATABASE_URL'],
    webOrigin,
    webOrigins,
    cookieSecure:
      env['COOKIE_SECURE'] === undefined
        ? env['NODE_ENV'] === 'production'
        : env['COOKIE_SECURE'] === 'true',
    port,
    host: env['HOST'] ?? '0.0.0.0',
    serveWeb: env['SERVE_WEB'] === 'true' || (production && env['SERVE_WEB'] !== 'false'),
    accountsEnabled: env['ACCOUNTS_ENABLED'] !== 'false',
  };
}
