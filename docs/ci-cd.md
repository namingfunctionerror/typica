# GitHub Actions and Railway production delivery

The workflows for `namingfunctionerror/typica` target one production Railway service; they do not create staging or pull-request deployments. Live service settings, delivery-gate status, and credentials must be verified in Railway and GitHub separately.

## Required release checks

The `CI` workflow runs on every pull request and every push to `main`, using Node from `.nvmrc`, the bundled npm 11 and `npm ci`:

- Prettier and the complete Angular unit suite.
- All API tests, including real PostgreSQL integration tests for accounts, history, scoring and timed attempts.
- Production builds with indexing enabled and disabled, generated HTML/SEO checks, actual HTTP routing/readiness checks, and migrations/catalog loading twice to check idempotency.
- Chromium scenarios against the compiled release UI and the real API: registration/verification/recovery, profile display names and confirmed password reset, successful/failed login feedback, personalized home headings, history persistence/offline recovery, practice, timed tests, localized navigation, eight languages, themes and page transitions, including reduced motion.
- The actual Railway Dockerfile, its unprivileged runtime, migration/catalog entry points, readiness endpoint, noindex headers and real HTTP 404s.

Each database job gets its own disposable PostgreSQL 18 service. CI never reads Railway's database URL. API/browser tests use test mode and a private file outbox; no real provider secrets are passed to checks. The container smoke test uses a deliberately invalid Resend key and only GET requests, so it exercises the production startup contract without delivering email. Failure artifacts contain browser diagnostics, never the mail outbox, and expire after seven days. Browser traces can contain fictitious test-account cookies and one-use links; keep their access limited to repository collaborators.

The browser suite intentionally selects release flows from the existing larger development suite. Run `npm run test:e2e` locally for the full development suite. `npm run test:e2e:ci` needs a production build, a migrated/seeded disposable database in `DATABASE_URL`, and a private `AUTH_MAIL_DIR`. It starts its own server and refuses to reuse an existing one. `TYPICA_E2E_PORT` can move it from port 4200 for local verification.

## Delivery and credentials

`.github/workflows/deploy.yml` is a reusable workflow called only after **all** required jobs succeed on a push to `main`. Pull requests do not receive the deployment secret. Checkout is pinned to the checked SHA; a final comparison with the current `main` skips superseded commits. Main runs and production releases do not cancel an in-progress release. `railway up --ci` uses the pinned CLI and waits for the deployment verdict, including the configured pre-deploy command and healthcheck.

Keep Railway's GitHub **Auto deploy disabled**. Do not enable Railway autodeploy/Wait for CI alongside this workflow: there must be only one release trigger. The workflow uploads the checked source to the existing service; Railway builds its Dockerfile using its own service variables. Production origins and mail credentials remain in Railway and do not belong in GitHub Actions.

| GitHub Actions setting      | Scope               | Purpose                                                                                                                                                |
| --------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `RAILWAY_TOKEN`             | Repository secret   | Railway project token scoped to this project and its production environment. Do not use an account/workspace API token.                                |
| `PRODUCTION_DEPLOY_ENABLED` | Repository variable | Set to `true` only after the token and production application configuration are ready. Absent or `false` keeps all checks active and skips deployment. |

The workflow has read-only GitHub permissions. It uses repository secrets and explicit branch checks, so it does not require GitHub Pro environment protections for this private repository. Never put a token in a workflow, repository file, issue, chat, command argument or log. Paste it directly into the GitHub Actions secret form, or pipe it privately to `gh secret set RAILWAY_TOKEN --repo namingfunctionerror/typica`. `.railwayignore` also excludes local credentials and build/test output from uploaded sources.

The non-secret Railway identifiers are fixed in the deploy workflow:

- Project: `096b6fdc-536c-4ce7-a847-8ae546a8e723` (`typica`).
- Environment: `179c8e69-f258-49b8-861e-c3d7443e51d7` (`production`).
- App service: `390e1017-a97c-41be-8458-80a9eb786e65` (`typica`).

Before enabling delivery, read the current service settings and confirm Dockerfile `/Dockerfile`, start `node apps/api/dist/main.js`, pre-deploy `/bin/sh -c "node apps/api/dist/cli/migrate.js && exec node apps/api/dist/cli/seed.js data/catalog.json"`, health `/api/health` with a 120-second timeout, and restart on failure with three retries. Treat `railway.json` as a legacy reference and verify the effective settings in Railway. See [production.md](production.md) for the production contract.

Docker commands run in exec form and require an explicit shell to interpret `&&`. Keep the `/bin/sh -c` wrapper so both migrations and catalog seeding run; migrations alone leave health readiness unsatisfied without a published catalog.

For a Railway-generated domain, set identical HTTPS `PUBLIC_ORIGIN` and `WEB_ORIGIN` in Railway and `INDEXING_ENABLED=false`. `PUBLIC_ORIGIN` is consumed during the Docker build. Optional guest-only deployment uses `ACCOUNTS_ENABLED=false` and does not need Resend; registration, login, recovery, and guest history transfer are already implemented and checked by CI. When enabling accounts, configure `AUTH_MAIL_PROVIDER=resend`, a valid `AUTH_MAIL_FROM`, and a sending-only `RESEND_API_KEY` for a verified sender before setting `ACCOUNTS_ENABLED=true`. Do not enable the delivery gate until the project token and the configuration for the chosen account mode are ready. Enabling the gate does not replay old pushes; rerun the latest successful `CI` run on `main` or push a new commit.

To pause future automated releases, set `PRODUCTION_DEPLOY_ENABLED=false`; this does not stop a deployment already in progress. To retry a failed deployment, correct the cause and rerun the same CI run while its SHA is still current `main`. A new push is checked independently. Diagnose migrations and health failures in Railway; never replace the readiness endpoint or relax production mail/origin validation to obtain a green deployment.

References: [Railway CLI deployment](https://docs.railway.com/cli/up), [project tokens](https://docs.railway.com/integrations/api#project-tokens), [GitHub autodeploy controls](https://docs.railway.com/guides/github-autodeploys).
