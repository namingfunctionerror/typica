# Releases

Typica starts at **0.1.0**, with a separate **alpha** status. The displayed version is `0.1.0`, not `0.1.0-alpha`. The badge next to the brand describes product maturity and is independent of the version number.

The root `package.json` is the source of truth for `version` and `releaseChannel`. The web app reads these values directly. All private workspace packages share the same release number. `alpha` and `beta` display a badge; `stable` hides it.

## Choosing a version

- Patch (`0.1.1`): compatible fixes, accessibility and visual refinements.
- Minor (`0.2.0`): new features or intentional contract changes during initial development. Document any breaking changes and migration steps.
- Major (`1.0.0`): a deliberate stable release with documented compatibility expectations. From 1.0 onward, breaking public contract changes require a major version.

Unreleased local work keeps the current release number. Change it when preparing an explicitly requested release. Never decrease a published version or reuse a published tag. The earliest supported release is 0.1.0.

## Preparing a release

1. Run `npm run version:set -- 0.1.1 alpha` with the agreed version and channel (`alpha`, `beta`, or `stable`). Omitting the channel retains the existing status. This updates workspace manifests and the lockfile; it does not commit, tag, push, or deploy.
2. Document user-visible changes and any API/database migration requirements. Add new database migrations; never edit applied migrations.
3. Run the relevant unit/API/browser checks and an explicit production build: `PUBLIC_ORIGIN=https://typica.run INDEXING_ENABLED=true npm run build:production`. Run `npm run test:seo` and, with the migrated/seeded local database ready, `npm run test:production`; follow the full [release checks](ci-cd.md). Check both supported narrow and desktop layouts, reduced motion, and the visible version.
4. Review the complete release changes. Tagging (`v0.1.1`), publishing and deployment require the user's request. A Git tag identifies immutable release contents.

The result gallery is a lazy-loaded internal tool at `/__dev/results`, gated by Angular development mode. It has no UI links and returns 404 in production. The former `/results-preview` route is unsupported. Production verification commands and deployment steps are documented in [production.md](production.md).
