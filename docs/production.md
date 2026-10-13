# Production on Railway

GitHub Actions checks and the single production release trigger are documented in [ci-cd.md](ci-cd.md). Keep Railway GitHub autodeploy disabled when using that workflow.

The repository's production configuration targets **https://typica.run**. The release workflow, Dockerfile, account flows, and same-origin serving are implemented. Live Railway settings, domain/DNS, email delivery, OAuth applications, and Search Console status require separate verification through the owner's external accounts; repository checks do not establish their current state. With the production token and delivery gate configured, GitHub Actions publishes checked `main` commits to Railway.

## Service and database

Use one Railway application service from this repository at its root and attach PostgreSQL. The service identifiers used by the release workflow are documented in [ci-cd.md](ci-cd.md). The multi-stage `Dockerfile` builds Angular and the API with Node 24, then runs as the unprivileged `node` user. The API listens on `0.0.0.0:$PORT` and serves the frontend from the same origin.

New Railway services cannot opt into the deprecated Config as Code feature, so treat `railway.json` as a legacy reference. Confirm these values explicitly in the service's Settings; the file alone does not prove that the live service uses them. See [Railway's Config as Code documentation](https://docs.railway.com/config-as-code).

| Setting                          | Value                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Source repository / branch       | `namingfunctionerror/typica` / `main`                                                                     |
| Root directory                   | Repository root (leave the override empty)                                                                |
| Builder / Dockerfile path        | `Dockerfile` / `/Dockerfile`                                                                              |
| Start command                    | `node apps/api/dist/main.js`                                                                              |
| Pre-deploy command               | `/bin/sh -c "node apps/api/dist/cli/migrate.js && exec node apps/api/dist/cli/seed.js data/catalog.json"` |
| Healthcheck path / timeout       | `/api/health` / `120` seconds                                                                             |
| Restart policy / maximum retries | `On Failure` / `3`                                                                                        |

Railway stages service and variable changes before applying them. Hold Alt while clicking Deploy to save the changes without starting or redeploying the application. Use a normal Deploy only after all required variables are ready. Account-enabled deployments also require mail credentials. See [staged changes](https://docs.railway.com/deployments/staged-changes) and the [Config as Code deprecation](https://docs.railway.com/config-as-code).

Set these Railway service variables before building:

| Variable             | Value                                                                         |
| -------------------- | ----------------------------------------------------------------------------- |
| `DATABASE_URL`       | `${{Postgres.DATABASE_URL}}` using the actual database service name           |
| `NODE_ENV`           | `production`                                                                  |
| `WEB_ORIGIN`         | `https://typica.run`                                                          |
| `PUBLIC_ORIGIN`      | `https://typica.run` (also consumed as a Docker build argument)               |
| `COOKIE_SECURE`      | `true`                                                                        |
| `HOST`               | `0.0.0.0`                                                                     |
| `INDEXING_ENABLED`   | `true` on the public production service; `false` for preview builds           |
| `ACCOUNTS_ENABLED`   | `true` for accounts; `false` for explicit guest-only mode; defaults to `true` |
| `AUTH_MAIL_PROVIDER` | `resend`                                                                      |
| `AUTH_MAIL_FROM`     | `Typica <noreply@typica.run>`                                                 |
| `RESEND_API_KEY`     | A sending-only key for the verified `typica.run` domain; secret, runtime only |

The domain's target port must match the application's `PORT`; the documented service configuration uses `PORT=3000` and target port `3000`. Verify those values in Railway. Keep `WEB_ORIGIN` and the build-time `PUBLIC_ORIGIN` identical. Startup rejects mismatched origins, missing frontend files, insecure production origins, and explicitly insecure cookies. OAuth credentials are documented in [authentication.md](authentication.md). Never commit `.env` or provider private keys.

When accounts are enabled, production startup also requires an explicitly configured email provider, sender and API key. Development and tests always write private local emails, even if provider credentials are inherited; they never send through Resend.

## Guest-only deployment mode

The former generated domain `https://typica-production.up.railway.app` was removed from the production service on 13 October 2026 and returns HTTP 404. Its sole public domain is `https://typica.run`. Guest-only mode is independent of the domain. If a separate preview is explicitly created, use its confirmed HTTPS origin for both `WEB_ORIGIN` and `PUBLIC_ORIGIN`, with `INDEXING_ENABLED=false`. `ACCOUNTS_ENABLED=false` disables account access in the navigation and API while practice, typing tests, and guest history remain available. This explicit mode allows production startup without Resend credentials; it is a release configuration, not a missing registration implementation.

After the sending domain is verified and real mail delivery is configured, set `ACCOUNTS_ENABLED=true` and redeploy. Do not use placeholder mail credentials or the development file outbox in production. The account-enabled startup checks remain mandatory.

## Email from noreply@typica.run

Verify `typica.run` in the Resend Domains dashboard using the domain's DNS provider. For Porkbun, copy the exact DNS records Resend displays into its DNS editor and wait for verification. Use the provided sending/return-path records; do not replace unrelated website or inbound mail records. No separate inbox is required for this sender address.

Create a sending-only Resend key scoped to this domain and put it in Railway's `RESEND_API_KEY` variable. Set the sender and provider from the table above. Keep open/click tracking disabled for authentication emails so links remain direct. A real recipient delivery check is still needed after DNS, provider credentials and the deployed HTTPS domain are ready.

Verification links last 24 hours and password-reset links last 30 minutes. They are single-use; tokens are hashed in the database and delivered only in the email URL fragment, which the browser removes before app initialization. Password changes revoke sessions. See [authentication.md](authentication.md) for account behavior and recovery details.

Locally, emails are private JSON files under the operating system temporary directory in `typica-auth-mail/` (or the dedicated directory set with `AUTH_MAIL_DIR`). The directory is mode `0700`, files are `0600`, and neither the outbox nor raw tokens are exposed by the API. These files contain secret links: use them only for local tests and remove them when no longer needed. They are not real deliveries.

Provider instructions: [Resend verified domains](https://resend.com/docs/dashboard/domains/introduction), [Porkbun DNS editor](https://kb.porkbun.com/article/231-how-to-add-dns-records-on-porkbun).

The pre-deploy command applies checksum-verified SQL migrations under an advisory lock and then loads `data/catalog.json`. The catalog loader is idempotent, keeps old immutable versions for history, and marks entries omitted from the catalog unpublished. It does not seed demo users or results. Migration/seed failures stop deployment before the new service receives traffic.

Docker commands run in exec form, so the explicit `/bin/sh -c` wrapper is required to interpret `&&` and run both migrations and the catalog seed. Migrations alone do not satisfy health readiness: the database must also contain a published catalog.

Railway polls `/api/health`, requiring a successful response before switching traffic. This endpoint checks database connectivity, the account-session schema, and a published catalog. Runtime PostgreSQL failure produces HTTP 503. It is a readiness check, not an external uptime monitor.

Configuration references: [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles), [pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command), [health checks](https://docs.railway.com/deployments/healthchecks), and [binding host/port](https://docs.railway.com/networking/troubleshooting/application-failed-to-respond).

## Build and inspect before deployment

```sh
npm ci
PUBLIC_ORIGIN=https://typica.run INDEXING_ENABLED=true npm run build:production
npm run test:seo
npm run test:api
npm test
# With the local database running and migrated:
npm run test:production
```

Building does not connect to PostgreSQL or need provider secrets. The static generation step creates locale-specific public HTML for home, practice, and typing test (24 pages across eight locales); history and account use private noindex shells. This is deterministic static HTML generation around the browser application, not runtime Angular SSR. The browser mounts the interactive application afterwards.

For a local release smoke check against the development database, use explicit development mode so cookies work over loopback HTTP:

```sh
NODE_ENV=development SERVE_WEB=true HOST=127.0.0.1 PORT=4300 WEB_ORIGIN=http://127.0.0.1:4300 COOKIE_SECURE=false node --env-file=.env apps/api/dist/main.js
curl -i http://127.0.0.1:4300/api/health
curl -I http://127.0.0.1:4300/history
curl -I http://127.0.0.1:4300/en/history/
curl -I http://127.0.0.1:4300/en/test/
curl -I http://127.0.0.1:4300/unknown
```

Use a matching preview `PUBLIC_ORIGIN`/`WEB_ORIGIN` with `INDEXING_ENABLED=false` when deploying a temporary Railway URL. Rebuild when changing the canonical domain or indexing policy. Preview HTML and HTTP headers prohibit indexing. Robots directives do not protect confidential information.

## HTTP routing

- `/api/*` always reaches the API; API misses never return the frontend.
- `/`, `/practice`, `/test`, `/history`, and `/account` redirect once to their English localized equivalents. Localized paths are normalized with trailing slashes.
- `/en/`, `/en/practice/`, `/en/test/` and all supported locale equivalents serve their own generated HTML. The Portuguese prefixes are `/pt-br/` and `/pt-pt/`.
- History/account return `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`. They are absent from sitemap and language alternate groups.
- Unknown routes return HTTP 404. Internal `.html` files, route manifests, and development prototypes are not public routes.
- Hashed JS/CSS assets are immutable; application HTML is revalidated. Public robots, sitemap, icons and social images remain directly accessible.

## External production checks

1. Attach `typica.run` to the Railway service and add exactly the DNS records Railway provides in Porkbun. Wait for the valid HTTPS certificate.
2. Verify the sending domain in Resend, set the mail variables above, enable `ACCOUNTS_ENABLED=true`, and check delivery of confirmation and password-reset emails from `Typica <noreply@typica.run>`.
3. Configure Google/Apple production redirect URIs from [authentication.md](authentication.md) and supply the real provider secrets.
4. Check `/api/health`, direct navigation to home/practice/test/history/account, one login and guest-to-account history transfer. Check both Portuguese variants and browser back/forward.
5. Inspect source HTML, canonical URLs, sitemap, robots, social image and private `noindex` headers on the real domain.
6. Verify the real domain in Search Console using the provided DNS record, submit `/sitemap.xml`, then inspect representative URLs. Generated files do not prove ownership or indexing.

## External verification (13 October 2026)

With the owner's authorization, the generated domain `typica-production.up.railway.app` was deleted from the production service's Public Networking settings. The remaining public domain is `typica.run`, targeting port `3000`. HTTP checks confirmed 404 on the former address and 200 on the primary domain and `/en/`. No code push or deployment was performed; GitHub autodeploy was already disabled and remained disabled.

In the existing Search Console domain property `sc-domain:typica.run`, `https://typica.run/sitemap.xml` was resubmitted successfully. The final sitemap report showed `Success`, 24 discovered URLs and a 13 October read date. URL Inspection confirmed `/en/`, `/ru/` and `/fr/` indexed, with successful Googlebot fetches and each inspected URL selected as its canonical. Live HTML also had reciprocal eight-locale hreflang and the English `x-default`.

The previously recorded `Couldn't fetch` sitemap error had already cleared before resubmission, so its original cause was not established. Performance was still processing data and provided no query/page/impression evidence. Search ranking or the reason for a French result cannot be inferred from this check. See the [dated SEO report](../seo.md#проверка-railway-и-search-console-13-октября-2026-года) and the open Performance item in the [development plan](development-plan.md).

These checks do not establish mail delivery, OAuth configuration, PostHog ingestion, every published URL's indexing status, or publication of the local code changes.

## Local demo history

The dedicated local-only script adds three idempotent catalog results for an existing profile: today, yesterday and seven days ago. It refuses production mode and non-loopback database hosts. Obtain the profile ID from the local database; do not share session cookies.

```sh
TZ=America/Sao_Paulo npm run db:seed:history -- <local-profile-id>
```

This script is never called by Railway's pre-deploy command.

## Verification in this workspace (11 October 2026)

This is the recorded local verification from that date, not the result of the documentation refresh or a report of the live deployment state. Current required checks are defined in [ci-cd.md](ci-cd.md).

- Production build for `https://typica.run` completed, including 40 safe HTML documents and 24 public canonical pages. Development preview components and prototypes are excluded.
- `npm run test:seo` validated source HTML metadata, reciprocal language groups, sitemap, private noindex, and public assets.
- `npm run test:production` passed readiness, all 40 page responses, 49 one-step redirects, asset responses, private headers, and actual HTTP 404s.
- 773 frontend unit tests and 64 API tests passed. The latest 13 browser scenarios cover account verification/recovery/profile settings, username/email login, guest history transfer, language menus, both themes, and page transitions. Queue tests also cover late writes from another tab during verification and isolation from unrelated accounts. Earlier browser checks covered offline history, day grouping, practice/test input, settings demos, and the caret-style button.
- The build reports warning-level size budgets: initial JavaScript/CSS is about 864 kB before compression (about 185 kB estimated transfer), and four component styles exceed the 4 kB warning threshold. Error budgets pass.
- These local checks did not execute a Docker image build because a Docker engine was unavailable. The production build, migration, catalog, and server entry points were exercised locally; CI now includes the actual Dockerfile smoke check. Every Railway deployment must pass its container build and health check.
- The recorded checks did not include deployment, DNS changes, Search Console verification, or live Google/Apple authorization. Verify their current external state separately.

## Local verification (13 October 2026)

The local branch `feature/typica-october-fixes` contains the nine planned interface/API changes in 12 separate commits, without a code push or deployment. Verification passed 890 frontend unit tests, 79 API tests, formatting of changed files, the production build, SEO and production HTTP checks (40 route shells, 24 sitemap URLs and 49 redirects).

The compiled browser release suite initially passed 84 of 93 cases. Its nine failures were covered by a successful 18-case retry on a separate fresh database after two test-fixture fixes; seven failures came from accumulated authentication rate limits in the shared development database. That database was not reset. Cross-review also found and fixed lost-create-response recovery when PostgreSQL returns equivalent timed options in a different JSON key order.

The production build completed with warning-level bundle/CSS size budgets; error budgets passed. This run did not include a Docker image build or deployment. The 11 October report above remains the historical record for that date.
