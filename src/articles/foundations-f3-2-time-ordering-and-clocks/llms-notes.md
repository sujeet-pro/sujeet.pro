# Notes for LLM consumers: Time, ordering, and clocks

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article covering physical clock drift, NTP (RFC 5905), leap seconds and smearing, PTP (IEEE 1588), AWS Time Sync Service (NTP + EC2 Nitro PHC + `ClockBound`), Linux `clock_gettime(2)` (`CLOCK_MONOTONIC` vs `CLOCK_REALTIME`), happens-before (`→`), Lamport timestamps, vector clocks, Hybrid Logical Clocks (HLC), Google Spanner TrueTime and commit-wait, broadcast ordering, fencing tokens and GC-pause lease hazards, UUIDv7 (RFC 9562) vs Snowflake vs sequences, Northloom ordering decisions, failure modes, rollout/rollback, and day-2 observability. Includes an interactive offline React lab (`components/ClockLab.tsx`, Lamport vs Vector vs Physical Clock Simulator).

## What the article decides

- **Northloom local durations & timeouts (primary outcome lever: `Risk`):** `CLOCK_MONOTONIC` (or `CLOCK_BOOTTIME` where hosts suspend); never `CLOCK_REALTIME` or `Date.now()`.
- **Northloom order & inventory mutations:** single-primary PostgreSQL monotonic `version` columns and state-machine guards; never wall-clock `updated_at` LWW.
- **Northloom lease-protected workers:** strictly increasing monotonic **fencing tokens** enforced by the storage layer (`WHERE fencing_token < $new`).
- **Northloom entity primary keys:** **UUIDv7** (RFC 9562) for uncoordinated, B-tree-friendly time-sortable IDs without Snowflake's worker-ID registry.
- **Deferred until triggered:** HLC (until multi-region MVCC SQL), vector/version clocks (only for bounded replica sets requiring sibling reconciliation), and bounded-interval commit-wait (`ClockBound` / TrueTime) until global external consistency justifies write-path latency.

## Verified vs estimated

| Kind | Status | Source |
| :--- | :--- | :--- |
| Lamport (1978), Mattern (1989), Kulkarni et al. HLC (2014), Spanner TrueTime (OSDI 2012), Dynamo (SOSP 2007), DynamoDB (ATC 2022), Kleppmann fencing tokens (2016) | Primary papers / engineering publications, URLs checked `2026-12-22` | References section |
| Fidge (1988), Chandra & Toueg (1996) | Cited as archival print publications (no unauthenticated stable PDF verified) | References section |
| RFC 5905 (`PHI = 15 ppm`, `MAXFREQ = 500 ppm`, `STEPT = 0.128 s`, `PANICT = 1000 s`), RFC 9562 (May 2024, UUIDv7 §5.7, §6.2), BIPM CGPM 2022 Resolution 4 (2035), Google 24h linear smear (~11.6 ppm) | Official specs / standards, checked `2026-12-22` | References section |
| Linux `clock_gettime(2)`, AWS Time Sync (`169.254.169.123`, Nitro PHC `/dev/ptp0`, `phc_error_bound`, `ClockBound`), CockroachDB (`max-offset` 500 ms, 80% / 400 ms self-shutdown), Cloudflare 2017 RRDNS leap-second outage, PostgreSQL `uuidv7()`, Discord Snowflake epoch `1420070400000` | Official docs / blogs, checked `2026-12-22` | References section |
| Northloom peak (100K PV/min), 20K SKUs / 100K variants, order/inventory rates per minute, storage arithmetic, alert thresholds, LAN/WAN NTP typical ranges, engineering effort bands | `ASSUMPTION:` (design frame, not measured production data) | Labelled inline |

## Key factual nuances

- **Leap seconds:** BIPM CGPM 2022 Resolution 4 targets increasing the `(UT1 − UTC)` tolerance in or before 2035. AWS Time Sync link-local NTP (`169.254.169.123`) smears leap seconds, whereas EC2 Nitro PHC (`/dev/ptp0`) does not—never mix smeared and unsmeared peers in one pool.
- **UUIDv7 monotonicity & Postgres support:** RFC 9562 §6.2 defines three monotonicity methods for sub-millisecond UUIDv7 bursts; native `uuidv7()` generation is available in PostgreSQL 18+.
- **Snowflake reference:** Primary open-source specification is `twitter-archive/snowflake` (41b timestamp, 10b machine, 12b sequence); Discord uses a 42b timestamp with epoch `1420070400000`.
- **Two-sided skew failure in `ClockLab.tsx`:** Physical-clock LWW breaks on both negative skew (`< −40 ms` inverts `a2 → b1`) and positive skew (`> +125 ms` inverts `b2 → c2`).

## How to cite

Cite `https://sujeet.pro/foundations-f3-2-time-ordering-and-clocks/`. For standards, clock bounds, and daemon constants, cite the linked primary sources directly with as-of date `2026-12-22`. Do not present Northloom design-frame assumptions as measured production outcomes.
