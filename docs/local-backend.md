# Local backend

The API uses PostgreSQL. Local development supports either the native npm-managed database or Docker Compose. Both listen on `127.0.0.1:54329` and use database `typica`, user `typica`, and password `typica`. Run one at a time.

Copy `.env.example` to `.env` in the repository root. The API reads `DATABASE_URL`, `HOST`, `PORT`, `WEB_ORIGIN`, `COOKIE_SECURE`, and `ACCOUNTS_ENABLED`; the example is intended only for local development. The default frontend address is `http://127.0.0.1:4200`; `http://localhost:4200` also works. Outside production, a loopback `WEB_ORIGIN` permits these two hostnames at the same protocol and port. Other origins and ports remain blocked; with `NODE_ENV=production`, only the exact configured origin is permitted. Cookies and local browser storage are separate for the two hostnames, so keep using the same address to retain your guest history and preferences.

For the complete local application after `npm ci`, run `npm run dev`. It creates `.env` if missing, builds the API/shared packages, starts or reuses PostgreSQL, applies migrations and catalog data, then starts or reuses the API and frontend. Ctrl+C stops the processes it started and preserves database data. The manual commands below are useful when running the services separately.

The API runs compiled files from `apps/api/dist` and does not watch TypeScript changes. Rebuild and restart it after changing API/shared server code, and apply new migrations to the same database. `npm run dev` rebuilds and migrates, but reuses an API already listening on port 3000; stop that API in its owning terminal before restarting it, or stop and restart the complete dev launcher that owns it. Angular watches frontend changes.

## Native PostgreSQL without Docker

Install the locked project dependencies with `npm ci`, including development dependencies and install scripts. The development-only [`embedded-postgres`](https://github.com/leinelissen/embedded-postgres) package supplies native PostgreSQL 18 binaries for the operating system and architecture. No global PostgreSQL installation or administrator access is required. Its npm install scripts prepare the binary symlinks; do not disable them for this dependency.

Start the database in a separate terminal:

```sh
npm run db:start
```

The first start initializes the cluster and creates the database. Later starts reuse `.local/postgres/data`. Keep this terminal open while using the API. Logs are printed in that terminal.

Stop it with Ctrl+C in its terminal, or from another terminal:

```sh
npm run db:stop
```

Both actions preserve data. There is deliberately no reset command. The control endpoint binds only to `127.0.0.1:54330` and requires a random token from a private runtime file; the stop command does not send a signal to a PID read from disk. A second start detects an existing managed database. An occupied port, live unresponsive owner, or orphaned PostgreSQL process causes a refusal instead of stopping another service. After an interrupted shutdown, inspect the original terminal and `.local/postgres/runtime.json`; do not delete database files to resolve a process conflict.

The native launcher has fixed local connection settings and does not read `DATABASE_URL`. Changing that environment variable selects a different database for the API and migration commands; it does not reconfigure the local cluster. `.local/` and `.env` must remain untracked.

## Docker alternative

With Docker installed and running:

```sh
docker compose up -d --wait postgres
```

The service uses the official `postgres:18` image and a Compose-scoped persistent volume. PostgreSQL 18 uses `/var/lib/postgresql` as its volume mount, as described in the [official image documentation](https://hub.docker.com/_/postgres).

To stop while retaining its data:

```sh
docker compose stop postgres
```

The Docker volume and native data directory are separate databases. Switching between them does not transfer records. `npm run db:stop` controls only the native launcher; use Docker Compose to stop the container. Do not add `--volumes` to teardown commands unless you intend to delete Docker data.

## API, migrations, and catalog

After PostgreSQL is ready, build the API, apply migrations, and import the bundled catalog before starting the API:

```sh
npm run build:api
npm run db:migrate
npm run db:seed
npm run start:api
```

Run migration and seed commands against the same `DATABASE_URL` as the server. These root scripts wrap the `@typica/api` workspace commands. The backend seed CLI accepts a JSON file containing `languages` and `texts`; the root seed command imports the exported catalog at `data/catalog.json`.

With the manual startup sequence, migrations and catalog seeding are explicit steps; `npm run dev` runs them automatically. Starting or stopping the local database never resets the schema, imports content, or deletes results. The API defaults to `0.0.0.0:3000`; set `HOST=127.0.0.1` to bind only to loopback. In another terminal, `npm start` runs the frontend with its `/api` proxy.

## Local account verification and recovery

Accounts are enabled in `.env.example`. Registration/login and guest history transfer work locally without Google/Apple credentials. Verification and password-reset emails are private JSON files in `tmpdir()/typica-auth-mail`, or the directory set by `AUTH_MAIL_DIR`; development never sends real email. Open the link from the local outbox in the same browser where you registered and explicitly confirm it while signed into that pending account. Verification transfers its guest history; signing into an existing verified account does the same. See [authentication.md](authentication.md) for the full flow and token lifetimes.

Use `ACCOUNTS_ENABLED=false` only when testing the guest-only deployment mode. Database migrations, including the account schema, and the catalog are still required for `/api/health` readiness.

## Deployment configuration

The native launcher and Compose credentials are development conveniences. Deployment needs its own PostgreSQL service, credentials, backups, `DATABASE_URL`, public `WEB_ORIGIN`, and HTTPS with `COOKIE_SECURE=true`. Keep deployment secrets outside version control and out of frontend bundles. Apply the same versioned migrations and catalog seed to the target database as part of deployment.
