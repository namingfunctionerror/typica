# Typica backend API

The single NestJS service binds to `127.0.0.1:3000` with the `/api` prefix. PostgreSQL is the source of truth for the published catalog and guest history. See [local-backend.md](local-backend.md) for setup. `DATABASE_URL` is required; `WEB_ORIGIN` sets the canonical frontend origin. Outside production, a configured `localhost` or `127.0.0.1` origin also permits its counterpart with the same protocol and port. Production permits only the exact configured origin. The service does not enable cross-origin browser access. Local development uses Angular's `/api` proxy; a deployed reverse proxy should use the same public origin for the application and API.

Every mutation requires an allowed `Origin` and `Content-Type: application/json`. Other ports, lookalike hostnames, and missing origins are rejected. JSON bodies are limited to 128 KiB, unknown fields are rejected, and responses containing personal state are not cached. Set `COOKIE_SECURE=true` behind production HTTPS; it defaults to true when `NODE_ENV=production`.

## Endpoints

| Method | Path                                      | Purpose                                                                                                                                      |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health`                                 | Check database connectivity.                                                                                                                 |
| GET    | `/catalog`                                | Public languages, published texts, immutable version IDs, sources, and computed assessments.                                                 |
| GET    | `/texts/versions/:id`                     | Public exact historical version, including original metadata, for repeating an old attempt.                                                  |
| POST   | `/assess`                                 | Assess `{ text, language? }` without storing the text. The same custom-text preparation and supported language profiles as the client apply. |
| POST   | `/guest`                                  | Create or renew a real guest profile; body `{}`.                                                                                             |
| PUT    | `/attempts/:id/start`                     | Store `AttemptStart` from `@typica/contracts`.                                                                                               |
| PUT    | `/attempts/:id/finish`                    | Store `AttemptFinish` and return the immutable `SavedAttempt`.                                                                               |
| POST   | `/attempts/:id/abandon`                   | Mark a known unfinished attempt abandoned; body `{}`.                                                                                        |
| GET    | `/history?page=1&pageSize=20&language=en` | Completed attempts for the current guest; maximum page size 100.                                                                             |
| GET    | `/attempts/:id`                           | A completed attempt owned by the current guest.                                                                                              |
| GET    | `/history/:kind/:id`                      | A completed practice or timed result, with `kind` equal to `practice` or `timed`.                                                            |
| GET    | `/progress`                               | Completed logical text IDs and the most recently started unfinished catalog text.                                                            |
| POST   | `/timed-tests`                            | Create a server-owned 30-second test with `{ language, numbers, punctuation }`.                                                              |
| POST   | `/timed-tests/:id/start`                  | Start the fixed server timer; body `{}`.                                                                                                     |
| GET    | `/timed-tests/:id`                        | Read the owned test; a transcript is required to finalize it.                                                                                |
| POST   | `/timed-tests/:id/finish`                 | Validate `{ events }` and score an elapsed running test.                                                                                     |
| POST   | `/timed-tests/:id/abandon`                | Abandon an unfinished test; body `{}`.                                                                                                       |

History, attempts, and progress require the guest cookie. `POST /guest` returns `{ id, expiresAt }` and sets `typica_guest`: a random 256-bit token in an HttpOnly, SameSite=Lax cookie scoped to `/api`. Only its SHA-256 hash is stored. Guest access expires after 30 days without renewal. Losing the cookie loses access to that guest history; there are no account or login placeholders. Expiration invalidates access but does not itself delete database records.

### Unified history

`GET /history` returns `HistoryResponse` with a discriminated `HistoryAttempt[]`. `kind: "practice"` contains the existing `SavedAttempt` fields. `kind: "timed"` contains its own `id`, `status: "finished"`, `language`, ISO `startedAt`/`finishedAt`, `durationMs`, `options`, and confirmed `metrics`. Timed records have no literary text, assessment, practice score, or catalog progress. Generated target text, input buffers and internal session state are not exposed by history.

Both kinds share descending `finishedAt`, UUID, then kind order, pagination and the total count. A timed result's finish time is the fixed server deadline, so a delayed finish delivery does not reorder it as a newer test. The language filter applies to both types, with `pt` and `pt-PT` kept distinct. Ready, running and abandoned timed attempts are excluded. The SQL query selects one combined page before fetching result payloads; indexes support completed timed history by owner and language.

`GET /history/:kind/:id` returns the same result shape and requires ownership and completion. The existing practice `/attempts/:id` endpoint retains its original response for compatibility. Timed history uses the same metric compatibility resolver as `/timed-tests/:id`, including old cached results. Repeating practice uses its stored text revision; starting another timed test reuses only its language/numbers/punctuation options and generates a new target.

## Results and retries

The owner comes exclusively from the cookie. The route UUID must match the payload ID. Catalog attempts must refer to a real immutable text version and match its language and grapheme count. Custom attempts have no catalog reference and are limited to 2,000 graphemes; raw custom text and typed buffers are not accepted by the persistence endpoints. Their optional assessment snapshot is client reported, while catalog assessments come from the stored revision.

The server checks finite counters, full completion (`typedCharacters = totalCharacters`), correct/error relationships, cadence metadata, rule changes, and timing bounds. `activeDurationMs` excludes ordinary pauses and recovered distraction time; `pausedDurationMs` includes ordinary pauses only, and `recoveredDurationMs` is separate. Their sum must match `finishedAt - startedAt` within two seconds. These are calendar timestamps, not `performance.now()` values. Individual durations and the wall-clock interval are limited to seven days. Zero-duration completion is allowed and scores zero.

CPM, error ratio, and the unrounded score are recomputed using the versioned shared core. This validates consistency of client measurements; it is not proof of honest typing or a leaderboard anti-cheat system.

Attempt UUIDs are idempotency keys. Identical start/finish retries return the stored state; different payloads for an existing start or completed attempt return 409. Cross-owner UUID reuse also returns 409. Transactions serialize even the creation of an absent attempt. A finish can arrive before its start. A delayed start cannot overwrite a result, and completion wins over an overlapping abandon in either delivery order. An abandon for a nonexistent UUID returns 404; clients should send it after the start has been accepted. Reads of another owner's attempt return 404.

## Timed tests: prepare, start, finish

The `/test` page uses the dedicated `/timed-tests` protocol and `timed_attempts` table. It does not submit results to the ordinary practice-history endpoints. The completed flow makes three API requests, in addition to shared guest/catalog initialization:

1. `POST /timed-tests { language, numbers, punctuation }` prepares the test. The server assigns its UUID, fixes its options, and generates 800 words. The client progressively reveals this issued text while typing; it does not need further word requests.
2. `POST /timed-tests/:id/start {}` runs on the first accepted character. The database clock fixes a 30-second deadline. An identical retry cannot restart the clock.
3. `POST /timed-tests/:id/finish { events }` submits the ordered input transcript when typing ends. The server replays it against the stored target and computes the result over exactly 30 seconds.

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

Finish is accepted from the server deadline until two minutes after it, allowing network latency, a bounded retry and background-tab timer throttling. A premature finish returns 409. An exact retry of an already saved transcript returns its immutable result, even after the submission window; a different transcript returns 409. Ownership comes only from the guest cookie, and unknown or cross-owner IDs return 404. A ready test expires after five minutes. Creating another test abandons the guest's previous unfinished test, with a limit of 20 creations per minute. Row locks serialize transitions and retries.

`GET /timed-tests/:id` is available for inspection/recovery, but the normal client flow does not poll it. Reaching the deadline without a transcript never fabricates a result; after the submission window the attempt is abandoned. Explicit abandonment is best effort on restart or navigation, so these interrupted flows can make additional requests. The old streaming `/input` endpoint is removed.

Snapshots contain `id`, `options`, `status`, `durationMs`, `serverNow`, `startedAt`, `deadlineAt`, `submitDeadlineAt`, `maxInputUnits`, and `metrics` (null until completion). Preparation and recovery reads also include `text`; start/finish do not resend it. Times are Unix milliseconds. The browser keeps a bounded journal in memory, renders immediately with the shared typing engine, and stops accepting input after 30 monotonic seconds from its first character. A delayed start response does not extend that local input window. It then waits conservatively for the server deadline before submitting. Only a finished server response displays results. Requests time out and retry a bounded number of times; failed synchronization does not produce a confirmed result or an offline submission queue.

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
| Current prepare/start/finish                                        | 3                                                   | 6,000/minute, or 100/second           |

The old 40 ms delay was triggered by pending input, not a continuous poll: slow typists generated fewer requests, and network latency could combine events. Each ordinary input request performed an ownership read and a transaction with row read, database clock read and full session update. The new flow removes these writes from the typing loop. Synchronized users can still create a burst of 1,000 start or finish requests; average RPM is not a capacity guarantee. Database growth, outgoing transfer, result replay CPU and shared-vCPU variability also matter when choosing a server.

## Catalog import and revisions

`npm run seed --workspace @typica/api -- /absolute/path/catalog.json` imports the complete published catalog as one transaction. The file contains `languages: [{ code, nativeName, direction }]` and `texts: [{ id, language, title, category, tags, text, source: { kind, author, work, url } }]`. Its catalog IDs remain stable. Languages and metadata are not hardcoded into the database schema; assessment requires an implemented profile in the shared core.

Import computes assessments on the server and fingerprints the body and immutable metadata together. A body, title, tag, category, source, or assessment-version change creates a new immutable revision. Importing an identical file reuses existing revisions. Texts absent from the complete file become unpublished; their versions and history remain available. Changing a text's catalog language requires a new logical text ID. Database triggers prohibit updating or deleting a revision.

Migrations are ordered SQL files with recorded checksums and a transaction-level lock. Applied migration files must not be edited; add a new migration instead. The current schema uses `languages`, `text_sources`, `texts`, `text_versions`, `profiles`, `typing_attempts`, and `timed_attempts`. Results and progress are derived from attempts rather than duplicated into separate tables.

## Verification

Build the shared packages and API, then run `npm run test --workspace @typica/api`. Tests use `TEST_DATABASE_URL`, then `DATABASE_URL`, or the development database on port 54329. Integration tests create and remove a random schema; they do not replace the normal catalog or guest history. They cover real database migrations, immutable revisions, concurrent retries, delivery ordering, ownership, cookie expiration, validation, request-origin checks, and pagination. Timed-test checks additionally cover forged payloads, deadline and submission-window enforcement, immutable transcript retries, action limits, correction accounting, and persistence across API restarts. The timed browser suite includes a real 30-second attempt and compares its displayed result with the stored server snapshot.

Custom assessment character samples (`unsupportedCharacters`) are removed before the browser queues a result and again before the server stores or compares its canonical payload. Saved assessments retain numeric difficulty metadata without source character samples. The browser serializes guest-cookie initialization across tabs with Web Locks where available.
