# Timed-test request and storage estimates

The CPU and storage samples below were measured on 2026-10-11, before stateless signed previews. They remain historical local measurements, **not a DigitalOcean capacity test or a benchmark of the current four-request protocol**. The host was an Apple M1, arm64, macOS 26.6.2 (Darwin 25.6.0), running Node.js v24.17.0. Database, HTTP, TLS, concurrent traffic and other application work are excluded from the CPU timings below. Current request counts are protocol estimates derived from the preview/create/start/finish flow.

## Requests

Assume 1,000 people continuously taking 30-second tests with no break: 2,000 attempts per minute. In practice, time spent viewing results lowers that rate.

| Protocol                                                               | Requests per minute | Requests per second |
| ---------------------------------------------------------------------- | ------------------: | ------------------: |
| Previous 40 ms batching, 300 printable characters/minute and short RTT |       About 304,000 |         About 5,067 |
| One input batch per second, plus preparation and finalization          |        About 64,000 |         About 1,067 |
| Earlier prepare → start → finish                                       |               6,000 |                 100 |
| Current preview → create → start → finish                              |               8,000 |           About 133 |

The previous implementation sent nothing while idle. At ordinary typing speeds its 40 ms batching window usually sent each key separately: 200–400 CPM meant roughly 200,000–400,000 input requests/minute across 1,000 typists. Backspaces added requests; longer RTT could merge events. The theoretical short-RTT limit was 25 requests/second/person, not the usual rate.

The current happy path makes four timed-test requests when one preview leads to a completed test: preview, creation on the first accepted printable character, start, and finish. Profile bootstrap is cached, and explicit restarts, preference changes, abandonment, retries or recovery reads add traffic. This estimate excludes catalog/history/assets and synchronized creation/start/finish bursts. Idle tabs and pre-typing preference changes produce no `timed_attempts` inserts or updates and do not abandon the profile's active attempt; each new preview still requires ownership checks, 800-word generation, serialization, and signing.

First creation validates the signed preview, locks the profile, checks the existing ID and creation budget, abandons previous unfinished attempts, and inserts the exact preview target. Start and finish then update that attempt; typing itself does not write batches. The signing key is one persistent 32-byte singleton value, initialized lazily and cached per API worker. This is not a per-preview row. The 20-new-attempts/minute/profile limit applies to first successful creation, not previews or identical creation retries. Expiry, merge checks and additional retries also affect database work. The current protocol has no new measured SQL-throughput or CPU capacity result.

Earlier documentation estimated approximately 25 SQL commands per complete attempt for the three-request flow with accounts enabled (about 833 commands/second at the assumed load), including ownership checks, profile locks, and transaction commands. Those superseded code-derived counts are not measurements of the signed-preview protocol and must not be used as its current database throughput estimate. Pending account sessions, disabled-account mode and merges can change the command count.

## Local CPU measurements

On 2026-10-11, 100 sequential trials per case were measured with `performance.now()`. Preparation generated 800 English words using `crypto.randomInt` and created the shared-core session. Replay applied one type event per target grapheme with `extend: false`, finalized at 30 seconds and computed metrics. These timings did not include request parsing, validation, hashing, JSON serialization or database round trips. The current protocol splits generation and session creation between preview and redemption, and adds signed-token encoding/validation; these costs have not been remeasured here.

| Work                                        |     Mean |      p95 |
| ------------------------------------------- | -------: | -------: |
| Prepare 800 words                           | 0.382 ms | 0.494 ms |
| Replay 150 events (300 CPM over 30 seconds) | 0.357 ms | 1.163 ms |
| Replay 500 events                           | 1.130 ms | 1.486 ms |
| Replay 1,516 events (maximum input budget)  | 4.700 ms | 5.710 ms |

The sampled English target was 3,748 UTF-8 bytes. Different languages and enabled numbers/punctuation change target size. Current preview responses carry the target both as plain text and inside the base64url signed token; creation sends that token back and returns the acknowledged text. The sample is not a measurement of this total transfer. These historical microbenchmarks identify the cost of the domain logic; they do not establish how many concurrent users a shared vCPU can support. A deployment test should measure p95/p99 API latency, CPU, memory, PostgreSQL I/O and connection waits under the actual traffic pattern, including repeated previews and synchronized creations/finishes.

## Storage

On 2026-10-11, a connection-local PostgreSQL temporary table was populated with 800-word English/Russian sessions and a finished session with 150 correct input events. `pg_column_size(session)` measured the compressed JSONB value; `octet_length(session::text)` measured its JSON representation. This excludes row/index/TOAST tuple overhead, cached metrics, dead rows, WAL, replication and backups.

| Sample            | Full session, compressed | Without derived `characters`, compressed | JSON bytes before → after |
| ----------------- | -----------------------: | ---------------------------------------: | ------------------------: |
| English, ready    |                  4,621 B |                                  2,200 B |            22,946 → 4,090 |
| English, finished |                  4,729 B |                                  2,325 B |            23,699 → 4,843 |
| Russian, ready    |                  6,140 B |                                  2,375 B |            29,361 → 7,176 |
| Russian, finished |                  6,239 B |                                  2,555 B |            30,232 → 8,047 |

New rows omit the derived character array and hydrate it from the preserved text only when replaying or reading a legacy uncached result. These rows are now inserted only when the user begins accepted input; changing a preview produces no stored attempt. Completed attempts cache their metrics; the generated target, final input, overflow and correction history remain stored. Migration `009_timed_preview_key.sql` adds the singleton signing-key table, and `010_display_names.sql` updates account display-name constraints. Neither migration removes historical attempts or applies a retention policy.

At 1,000 uninterrupted participants all day, 2.88 million results/day would consume roughly 6.7–7.4 GB/day **just for the compact JSONB payload** in these samples, before the other storage costs above. At that sustained volume a small disk is a constraint even if request handling is fast. A retention or archival policy is a separate product decision; none is enabled automatically.

## Trust boundary

The server still owns the session ID, target, options, start/deadline and metric calculation. An owner-bound HMAC-SHA256 preview authorizes the exact displayed target for 24 hours, without storing an attempt; the key survives worker/API restarts. First redemption checks the active cookie owner, including confirmed guest-account merges, and rejects tampered or expired unused previews. An identical creation retry returns its existing attempt without another insert, deadline reset, or abandonment of a newer attempt. Strict schemas reject supplied scores and timestamps, a 1,516-unit transcript limit bounds replay work, and matching finish retries cannot double-apply the transcript. A ready attempt expires five minutes after creation. A finish is accepted only after the 30-second interval and within a two-minute delivery grace period. The delivery allowance accommodates throttled hidden-tab timers; it does not change the 30-second score denominator.

The server no longer observes individual input delivery times. A fabricated plausible transcript, including actions made during the delivery grace period, cannot be distinguished from actual typing using this protocol. The lower request count therefore trades live input validation for a simpler bounded replay protocol; it is not proof of human input or a sufficient competitive leaderboard anti-cheat system.
