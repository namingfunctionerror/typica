# Timed-test request and storage estimates

Measured on 2026-10-11. This is a local implementation profile, **not a DigitalOcean capacity test**. The host was an Apple M1, arm64, macOS 26.6.2 (Darwin 25.6.0), running Node.js v24.17.0. Database, HTTP, TLS, concurrent traffic and other application work are excluded from the CPU timings below.

## Requests

Assume 1,000 people continuously taking 30-second tests with no break: 2,000 attempts per minute. In practice, time spent viewing results lowers that rate.

| Protocol                                                               | Requests per minute | Requests per second |
| ---------------------------------------------------------------------- | ------------------: | ------------------: |
| Previous 40 ms batching, 300 printable characters/minute and short RTT |       About 304,000 |         About 5,067 |
| One input batch per second, plus preparation and finalization          |        About 64,000 |         About 1,067 |
| Current prepare → start → finish                                       |               6,000 |                 100 |

The previous implementation sent nothing while idle. At ordinary typing speeds its 40 ms batching window usually sent each key separately: 200–400 CPM meant roughly 200,000–400,000 input requests/minute across 1,000 typists. Backspaces added requests; longer RTT could merge events. The theoretical short-RTT limit was 25 requests/second/person, not the usual rate.

The current happy path makes three timed-test requests. Guest bootstrap is cached, and explicit restarts, abandonment, retries or recovery reads add traffic. This estimate excludes catalog/history/assets and concurrent creation bursts. The API makes approximately 20 SQL commands per complete attempt including transaction commands: about 667 commands/second at the assumed load, with three attempt writes per test. That is a command count, not measured database throughput.

## Local CPU measurements

100 sequential trials per case were measured with `performance.now()`. Preparation generates 800 English words using `crypto.randomInt` and creates the shared-core session. Replay applies one type event per target grapheme with `extend: false`, finalizes at 30 seconds and computes metrics. It does not include request parsing, validation, hashing, JSON serialization or database round trips.

| Work                                        |     Mean |      p95 |
| ------------------------------------------- | -------: | -------: |
| Prepare 800 words                           | 0.382 ms | 0.494 ms |
| Replay 150 events (300 CPM over 30 seconds) | 0.357 ms | 1.163 ms |
| Replay 500 events                           | 1.130 ms | 1.486 ms |
| Replay 1,516 events (maximum input budget)  | 4.700 ms | 5.710 ms |

The sampled English target was 3,748 UTF-8 bytes. Different languages and enabled numbers/punctuation change target size. These microbenchmarks identify the cost of the domain logic; they do not establish how many concurrent users a shared vCPU can support. A deployment test should measure p95/p99 API latency, CPU, memory, PostgreSQL I/O and connection waits under the actual traffic pattern, especially synchronized finishes.

## Storage

A connection-local PostgreSQL temporary table was populated with 800-word English/Russian sessions and a finished session with 150 correct input events. `pg_column_size(session)` measured the compressed JSONB value; `octet_length(session::text)` measured its JSON representation. This excludes row/index/TOAST tuple overhead, cached metrics, dead rows, WAL, replication and backups.

| Sample            | Full session, compressed | Without derived `characters`, compressed | JSON bytes before → after |
| ----------------- | -----------------------: | ---------------------------------------: | ------------------------: |
| English, ready    |                  4,621 B |                                  2,200 B |            22,946 → 4,090 |
| English, finished |                  4,729 B |                                  2,325 B |            23,699 → 4,843 |
| Russian, ready    |                  6,140 B |                                  2,375 B |            29,361 → 7,176 |
| Russian, finished |                  6,239 B |                                  2,555 B |            30,232 → 8,047 |

New rows omit the derived character array and hydrate it from the preserved text only when replaying or reading a legacy uncached result. Completed attempts cache their metrics; the generated target, final input, overflow and correction history remain stored. Migrations do not remove historical attempts or apply a retention policy.

At 1,000 uninterrupted participants all day, 2.88 million results/day would consume roughly 6.7–7.4 GB/day **just for the compact JSONB payload** in these samples, before the other storage costs above. At that sustained volume a small disk is a constraint even if request handling is fast. A retention or archival policy is a separate product decision; none is enabled automatically.

## Trust boundary

The server still owns the session ID, target, options, start/deadline and metric calculation. Strict schemas reject supplied scores and timestamps, a 1,516-unit transcript limit bounds replay work, and matching finish retries cannot double-apply the transcript. A finish is accepted only after the 30-second interval and within a two-minute delivery grace period. The delivery allowance accommodates throttled hidden-tab timers; it does not change the 30-second score denominator.

The server no longer observes individual input delivery times. A fabricated plausible transcript, including actions made during the delivery grace period, cannot be distinguished from actual typing using this protocol. The lower request count therefore trades live input validation for a simpler bounded replay protocol; it is not proof of human input or a sufficient competitive leaderboard anti-cheat system.
