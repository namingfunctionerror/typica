# Typica backend API

The single NestJS service uses the `/api` prefix and defaults to `0.0.0.0:3000`; `HOST` and `PORT` override the bind address. Set `HOST=127.0.0.1` for a loopback-only local API. PostgreSQL is the source of truth for the published catalog, accounts, and guest/account history. See [local-backend.md](local-backend.md) for setup. `DATABASE_URL` is required; `WEB_ORIGIN` sets the canonical frontend origin. Outside production, a configured `localhost` or `127.0.0.1` origin also permits its counterpart with the same protocol and port. Production permits only the exact configured origin. The service does not enable cross-origin browser access. Local development uses Angular's `/api` proxy; production serves the application and API from the same public origin.

Mutations require an allowed `Origin` and `Content-Type: application/json`, except the protected Apple OAuth form callback described in [authentication.md](authentication.md). Other ports, lookalike hostnames, and missing origins are rejected by the JSON write gate. JSON bodies are limited to 128 KiB, unknown fields are rejected, and API responses are not cached. Set `COOKIE_SECURE=true` behind production HTTPS; it defaults to true when `NODE_ENV=production`, which rejects an explicitly false value.

## Endpoints

| Method | Path                                      | Purpose                                                                                                                                      |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health`                                 | Readiness: database connectivity, account/recovery schema, and a published catalog; HTTP 503 when unavailable.                               |
| GET    | `/catalog`                                | Public languages, published texts, immutable version IDs, sources, and computed assessments.                                                 |
| GET    | `/texts/versions/:id`                     | Public exact historical version, including original metadata, for repeating an old attempt.                                                  |
| POST   | `/assess`                                 | Assess `{ text, language? }` without storing the text. The same custom-text preparation and supported language profiles as the client apply. |
| POST   | `/guest`                                  | Resume/create a guest or return the verified account profile; body `{}`.                                                                     |
| PUT    | `/attempts/:id/start`                     | Store `AttemptStart` from `@typica/contracts`.                                                                                               |
| PUT    | `/attempts/:id/finish`                    | Store `AttemptFinish` and return the immutable `SavedAttempt`.                                                                               |
| POST   | `/attempts/:id/abandon`                   | Mark a known unfinished attempt abandoned; body `{}`.                                                                                        |
| GET    | `/history?page=1&pageSize=20&language=en` | Completed attempts for the current guest/account profile; maximum page size 100.                                                             |
| GET    | `/attempts/:id`                           | A completed practice attempt owned by the current profile.                                                                                   |
| GET    | `/history/:kind/:id`                      | A completed practice or timed result, with `kind` equal to `practice` or `timed`.                                                            |
| GET    | `/progress`                               | Completed logical text IDs and the most recently started unfinished catalog text.                                                            |
| POST   | `/timed-tests/preview`                    | Issue `TimedTestPreview` for `{ language, numbers, punctuation }` without creating an attempt.                                               |
| POST   | `/timed-tests`                            | Redeem `{ previewToken }` into a server-owned ready attempt.                                                                                 |
| POST   | `/timed-tests/:id/start`                  | Start the fixed server timer; body `{}`.                                                                                                     |
| GET    | `/timed-tests/:id`                        | Read the owned test; a transcript is required to finalize it.                                                                                |
| POST   | `/timed-tests/:id/finish`                 | Validate `{ events }` and score an elapsed running test.                                                                                     |
| POST   | `/timed-tests/:id/abandon`                | Abandon an unfinished test; body `{}`.                                                                                                       |

Paths in this table are relative to `/api`. Account endpoints, including registration, login, email verification, password recovery, profile updates, session revocation, and configured Google/Apple callbacks, are listed in [authentication.md#endpoints](authentication.md#endpoints).

### Profile ownership and accounts

History, attempts, progress, and timed tests require an active profile. A verified account session in `typica_session` takes precedence; otherwise the API uses `typica_guest`. Unverified registrations retain their separate guest profile until email confirmation. Both cookies are HttpOnly, SameSite=Lax, and scoped to `/api`; only SHA-256 token hashes are stored.

For guests, `POST /guest` returns `{ id, expiresAt }` and sets or renews a random 256-bit guest token. Guest access expires after 30 days without renewal. Losing the cookie loses access to unmerged guest history; expiration invalidates access but does not itself delete database records. For a verified account, the same endpoint returns its profile ID, session expiry, and `mergedProfileIds`, without creating a guest or extending the account session. Account sessions also expire after 30 days and require another sign-in.

Email verification and sign-in to a verified account transfer the current browser's guest practice and timed history into the account. Unfinished guest timed tests are abandoned during the merge. The account's stored history is available on other devices after sign-in. Durable practice writes carry `X-Typica-Profile` to retain their original owner; an unrelated owner returns 409, while a server-confirmed guest merge permits late writes to its destination account. Profile locks serialize merges with in-flight writes.

`ACCOUNTS_ENABLED` defaults to `true`. Setting it to `false` selects the explicit guest-only deployment mode: `/auth/session` still reports the flag, other account endpoints return 503, configured providers are hidden, and existing account cookies do not grant account-history access. See [production.md](production.md) for the mail configuration required when enabling accounts in production.

Cross-device settings sync and saving custom texts as a reusable library remain future work; their priority will follow feedback from the first users. Practice settings stay in browser local storage, and custom attempts save result metadata without their source text.

The public `AuthUser` contract contains `id`, `email`, `displayName`, `emailVerified`, and `hasPassword`. Registration accepts `{ email, password, displayName, locale? }`; `POST /auth/profile` accepts only `{ displayName }`. Names are trimmed and must contain 3–25 Unicode code points without control characters or line/paragraph separators. They need not be unique. Legacy usernames remain internal sign-in/recovery aliases, but are not returned in `AuthUser` or editable through the profile endpoint.

`POST /auth/password/request-current { locale? }` requires a verified account session and chooses the recipient from that session; a supplied email or identifier is rejected. It waits for reset-mail delivery before returning `{ status: "sent" }`, and can report a delivery failure. Anonymous or pending-account sessions are rejected. The public `POST /auth/password/request { identifier, locale? }` retains its generic response and queued delivery. See [authentication.md](authentication.md) for recovery-token expiry, session revocation, and mail configuration.

### Unified history

`GET /history` returns `HistoryResponse` with a discriminated `HistoryAttempt[]`. `kind: "practice"` contains the existing `SavedAttempt` fields. `kind: "timed"` contains its own `id`, `status: "finished"`, `language`, ISO `startedAt`/`finishedAt`, `durationMs`, `options`, and confirmed `metrics`. Timed records have no literary text, assessment, practice score, or catalog progress. Generated target text, input buffers and internal session state are not exposed by history.

Both kinds share descending `finishedAt`, UUID, then kind order, pagination and the total count. A timed result's finish time is the fixed server deadline, so a delayed finish delivery does not reorder it as a newer test. The language filter applies to both types, with `pt` and `pt-PT` kept distinct. Ready, running and abandoned timed attempts are excluded. The SQL query selects one combined page before fetching result payloads; indexes support completed timed history by owner and language.

`GET /history/:kind/:id` returns the same result shape and requires ownership and completion. The existing practice `/attempts/:id` endpoint retains its original response for compatibility. Timed history uses the same metric compatibility resolver as `/timed-tests/:id`, including old cached results. Repeating practice uses its stored text revision; starting another timed test reuses only its language/numbers/punctuation options and generates a new target.

## Results and retries

The owner comes exclusively from the active account/guest cookie; the expected-profile header never grants access by itself. The route UUID must match the payload ID. Catalog attempts must refer to a real immutable text version and match its language and grapheme count. Custom attempts have no catalog reference and are limited to 2,000 graphemes; raw custom text and typed buffers are not accepted by the persistence endpoints. Their optional assessment snapshot is client reported, while catalog assessments come from the stored revision.

The server checks finite counters, full completion (`typedCharacters = totalCharacters`), correct/error relationships, cadence metadata, rule changes, and timing bounds. `activeDurationMs` excludes ordinary pauses and recovered distraction time; `pausedDurationMs` includes ordinary pauses only, and `recoveredDurationMs` is separate. Their sum must match `finishedAt - startedAt` within two seconds. These are calendar timestamps, not `performance.now()` values. Individual durations and the wall-clock interval are limited to seven days. Zero-duration completion is allowed and scores zero.

CPM, error ratio, and the unrounded score are recomputed using the versioned shared core. This validates consistency of client measurements; it is not proof of honest typing or a leaderboard anti-cheat system.

Attempt UUIDs are idempotency keys. Identical start/finish retries return the stored state; different payloads for an existing start or completed attempt return 409. Cross-owner UUID reuse also returns 409. Transactions serialize even the creation of an absent attempt. A finish can arrive before its start. A delayed start cannot overwrite a result, and completion wins over an overlapping abandon in either delivery order. An abandon for a nonexistent UUID returns 404; clients should send it after the start has been accepted. Reads of another owner's attempt return 404.

## Timed tests: preview, create, start, finish

The `/test` page uses the dedicated `/timed-tests` protocol and `timed_attempts` table. It does not submit results to the ordinary practice-history endpoints. A completed test with one preview makes four API requests, in addition to shared profile initialization:

1. `POST /timed-tests/preview { language, numbers, punctuation }` returns `TimedTestPreview`: `{ id, options, text, previewToken, expiresAt }`. The server assigns the UUID and generates 800 words, then signs their exact text and options together with the owner and a 24-hour expiry. The client progressively reveals this issued text while typing; it does not need further word requests.
2. On the first accepted printable character, `POST /timed-tests { previewToken }` validates the signed preview and inserts a ready attempt with the same UUID, text, and options. The browser applies the first character immediately and preserves subsequent typing, corrections, and its local timer while creation is pending.
3. After creation is acknowledged, `POST /timed-tests/:id/start {}` starts the fixed server timer. The database clock fixes a 30-second deadline. An identical retry cannot restart the clock.
4. `POST /timed-tests/:id/finish { events }` submits the ordered input transcript when typing ends. The server replays it against the stored target and computes the result over exactly 30 seconds.

Opening the page, changing language, Numbers, Special characters, or requesting another preview before typing never inserts or updates `timed_attempts` and never abandons an active attempt. A preview is carried by the browser rather than stored as a per-test database record. Its HMAC-SHA256 signing key is a single server-owned 32-byte value in `timed_preview_key`, initialized lazily and reused across API workers and restarts; no separate signing-secret deployment setting is needed. The signed token is integrity protection, not encryption, and cannot replace the active owner cookie.

First redemption requires a valid, unexpired token belonging to the current profile, including a server-confirmed merge of its original guest profile into that account. Malformed, tampered, cross-owner, or expired unused previews return 400. A creation retry with the same token returns the existing owned attempt before checking expiry or the creation-rate budget. It cannot create another row, reset a deadline, or abandon a newer attempt. The browser checks acknowledged options by their field values, so PostgreSQL JSONB key ordering does not invalidate an otherwise identical retry. An expired unused preview requires a new preview; it produces no attempt or result.

Example final transcript:

```json
{
  "events": [
    { "type": "type", "value": "a" },
    { "type": "erase" },
    { "type": "type", "value": "b" }
  ]
}
```

A transcript may contain at most 1,516 events and 1,516 input units. Each printable Unicode grapheme or erase costs one unit; a type event permits up to eight graphemes for composition input. Advancing a word needs at least a typed character and a space, so 800 words cover the entire permitted transcript. Controls, unexpected fields, client timestamps, target text, options, and proposed metrics are rejected. This is a whole-attempt size ceiling, not a claim that each key's cadence was observed by the server.

Finish is accepted from the server deadline until two minutes after it, allowing network latency, a bounded retry and background-tab timer throttling. A premature finish returns 409. An exact retry of an already saved transcript returns its immutable result, even after the submission window; a different transcript returns 409. Ownership comes from the active account/guest cookie, and unknown or cross-owner attempt IDs return 404. A ready attempt expires five minutes after creation. The first successful redemption of a new preview abandons the profile's previous unfinished attempt, with a limit of 20 new attempts per minute per profile (429 when exceeded). Preview requests and identical creation retries do not consume this budget. Profile and row locks serialize merges, concurrent creations, transitions, and retries.

`GET /timed-tests/:id` is available for inspection/recovery after creation, but the normal client flow does not poll it; an unredeemed preview ID returns 404. Reaching the deadline without a transcript never fabricates a result; after the submission window the attempt is abandoned. Explicit abandonment is best effort on restart or navigation after an attempt exists, so these interrupted flows can make additional requests. The old streaming `/input` endpoint is removed.

Attempt snapshots (`TimedTestSnapshot`) contain `id`, `options`, `status`, `durationMs`, `serverNow`, `startedAt`, `deadlineAt`, `submitDeadlineAt`, `maxInputUnits`, and `metrics` (null until completion). Creation acknowledgements and recovery reads also include `text`; start/finish do not resend it. The preceding `TimedTestPreview` has no attempt status, metrics, or running deadline. Times, including preview expiry, are Unix milliseconds. The browser keeps a bounded journal in memory, renders immediately with the shared typing engine, and stops accepting input after 30 monotonic seconds from its first character. A delayed creation/start response does not replace the displayed target or typed input, or extend that local input window. It then waits conservatively for the server deadline before submitting. Only a finished server response displays results. Creation, start, and finish each permit one automatic retry with the same body after a failed request, with a five-second timeout per request; a rejected 4xx response is not retried. Preview failures support an explicit new preparation. Failed synchronization does not produce a confirmed result or an offline submission queue.

This design deliberately trades per-batch receipt enforcement for a much smaller request volume. The server owns text, options, timing boundaries, result formulas, and result immutability, but the final transcript is client-reported evidence. It cannot prove when individual actions happened or whether a human typed them. A fabricated transcript within the allowed limits can pass, so these scores must not be described as cheat-proof or used for competitive prizes without additional controls. This follows the distinction between server-owned state and untrusted client claims in the [OWASP business logic guidance](https://cheatsheetseries.owasp.org/cheatsheets/Business_Logic_Security_Cheat_Sheet.html).

### Corrections and result labels

CPM counts correct characters still present in the final input. Input pace (`rawCharactersPerMinute`) counts all accepted printable characters, including mistakes and retyping, divided by the same duration. Backspace itself does not inflate either speed. Accuracy and total mistakes retain the history of errors, including those later repaired.

The result combines **correct characters / correct words** in one block, for example `123 / 26`. These are two counts, not a fraction of a total. Corrected words remain a separate ratio. All counters use the same shared core on client and server. The API also retains final-input totals:

- **Character counters: `correctCharacters`, `totalCharacters`.** The total is the final target positions entered (including skipped positions) plus retained extra characters. It includes typed spaces and punctuation, and counts Unicode graphemes. Deleted/retyped attempts do not inflate this denominator. The 800-word reserve is not the denominator.
- **Word counters: `correctWords`, `totalWords`.** Words are the target's space-delimited tokens, including numbers and attached punctuation. The total counts tokens touched by the final input, including an unfinished last token. A correct word has every target character entered correctly and no retained extra characters. A fully entered final word counts even without a following Space; a partial word does not.
- **Corrected words: `correctedWords / errorWords`.** The denominator counts unique target words ever mistyped, partially skipped or overflowed, even if later erased. The numerator counts these words only when their entire target is now correct in the final input. An overflow repair also requires a following correct Space: deleting the extras alone does not confirm it. Repeating errors or repairs in one word never increases either number. Erasing a repaired word revokes its correction; an incomplete repair does not count. A clean test shows `0 / 0`.

Corrections do not add a score bonus or trigger a reward message. They restore the normal correct-character speed; cumulative accuracy and error count still reflect every mistake. A test containing deliberate repeated errors therefore cannot gain correction credit beyond its unique affected words, and has worse accuracy than an otherwise identical clean test.

For compatibility, `correctedErrors` retains the old unique character-position calculation, and `remainingErrors` still counts wrong, skipped and extra characters remaining in input. Neither is displayed as a word count. Old cached metrics are rebuilt from the preserved session when the new fields are missing. If a legacy session never stored complete mistake history, `correctedWords` and `errorWords` are `null`; the UI shows an unavailable-history explanation rather than invented zeros. Final character/word counts remain reconstructible. No historical rows or applied migrations are rewritten.

### Request-volume estimate

These estimates assume 1,000 people continuously typing back-to-back 30-second tests, not merely 1,000 open tabs. They exclude shared guest/catalog requests, retries, abandoned tests and pauses between attempts.

| Flow                                                                | Requests per attempt                                | Steady request volume for 1,000 users |
| ------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------- |
| Previous 40 ms batching at 300 typed characters/minute, low latency | About 150 input requests + preparation + completion | About 304,000/minute, or 5,067/second |
| Current preview/create/start/finish                                 | 4                                                   | 8,000/minute, or about 133/second     |

The old 40 ms delay was triggered by pending input, not a continuous poll: slow typists generated fewer requests, and network latency could combine events. Each ordinary input request performed an ownership read and a transaction with row read, database clock read and full session update. The new flow removes these writes from the typing loop and attempt writes from idle preparation; extra preference changes still add preview requests and generation/signing work. Synchronized users can still create a burst of 1,000 create, start, or finish requests; average RPM is not a capacity guarantee. Database growth, outgoing transfer, result replay CPU and shared-vCPU variability also matter when choosing a server. The [capacity notes](timed-test-capacity.md) distinguish this protocol estimate from the historical local measurements.

## Catalog import and revisions

`npm run seed --workspace @typica/api -- /absolute/path/catalog.json` imports the complete published catalog as one transaction. The file contains `languages: [{ code, nativeName, direction }]` and `texts: [{ id, language, title, category, tags, text, source: { kind, author, work, url } }]`. Its catalog IDs remain stable. Languages and metadata are not hardcoded into the database schema; assessment requires an implemented profile in the shared core.

Import computes assessments on the server and fingerprints the body and immutable metadata together. A body, title, tag, category, source, or assessment-version change creates a new immutable revision. Importing an identical file reuses existing revisions. Texts absent from the complete file become unpublished; their versions and history remain available. Changing a text's catalog language requires a new logical text ID. Database triggers prohibit updating or deleting a revision.

Migrations are ordered SQL files with recorded checksums and a transaction-level lock. Applied migration files must not be edited; add a new migration instead. Apply every migration through `010_display_names.sql`. Catalog/history tables are `languages`, `text_sources`, `texts`, `text_versions`, `profiles`, `typing_attempts`, and `timed_attempts`; account tables are `users`, `user_sessions`, `oauth_identities`, `oauth_states`, `auth_rate_limits`, and `account_action_tokens`. Migration `009_timed_preview_key.sql` adds the shared singleton signing-key table. Migration `010_display_names.sql` normalizes legacy display names and adds the 3–25-code-point and control/separator constraints while keeping legacy usernames as sign-in aliases. Results and progress are derived from attempts rather than duplicated into separate tables.

## Verification

With PostgreSQL running, `npm run test:api` builds the shared packages and API and runs the full API suite. To run already-built tests, use `npm run test --workspace @typica/api`. Tests use `TEST_DATABASE_URL`, then `DATABASE_URL`, or the development database on port 54329. Integration tests create and remove a random schema; they do not replace the normal catalog or guest/account history. They cover real database migrations, immutable revisions, concurrent retries, delivery ordering, ownership, cookie expiration, validation, request-origin checks, and pagination. Account checks cover registration, display-name validation/migration, verification/recovery, authenticated reset delivery and session revalidation, guest merges, session revocation, owner isolation, and disabled-account mode. Timed-test checks additionally cover zero attempt writes during preview/options changes, signed-token tampering and owner/expiry validation, shared keys across workers/restarts, concurrent first redemption and its rate limit, lost creation acknowledgements, deadline and submission-window enforcement, immutable transcript retries, action limits, and correction accounting. Client tests preserve the issued text and early input during delayed creation, and accept reordered equivalent JSONB options while rejecting different values. The timed browser suite includes a real 30-second attempt and compares its displayed result with the stored server snapshot.

Custom assessment character samples (`unsupportedCharacters`) are removed before the browser queues a result and again before the server stores or compares its canonical payload. Saved assessments retain numeric difficulty metadata without source character samples. The browser serializes guest-cookie initialization across tabs with Web Locks where available.
