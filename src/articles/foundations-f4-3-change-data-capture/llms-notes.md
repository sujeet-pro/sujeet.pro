# Notes for LLM consumers: Change data capture

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article comparing application dual writes, timestamp polling, trigger-based capture, and log-based CDC. Covers PostgreSQL logical replication (`pgoutput`, replication slots, `max_slot_wal_keep_size`, `REPLICA IDENTITY`, unchanged TOAST placeholders, PG 17 failover slots), MySQL `ROW` binlog and GTID, MongoDB Change Streams, transactional outbox hybrids (`EventRouter`, domain events vs raw row changes), DBLog watermark incremental snapshots, tombstones and log compaction, schema evolution, consumer idempotency, failure modes, rollout/rollback, and day-2 observability. Includes an interactive offline React lab (`components/CdcPipelineLab.tsx`, CDC WAL Slot & Snapshot Simulator).

## What the article decides

- **Northloom catalog pipeline (primary outcome lever: `Risk`):** use log-based CDC (`Debezium` + `pgoutput` logical replication slot) instead of dual writes or polling to eliminate silent OLTP-to-search/cache/warehouse drift and capture hard deletes.
- **Domain events vs raw row changes:** keep raw table CDC for internal mirrors (search, warehouse, audit) with PII excluded; use an insert-only transactional outbox table with Debezium `EventRouter` SMT for cross-service domain events (`PriceChanged`, `VariantDiscontinued`) so contracts stay decoupled from DDL renames and avoid TOAST `UPDATE` quirks.
- **WAL retention guardrail:** set `max_slot_wal_keep_size` below free `pg_wal` headroom (e.g. `20 GB` on `40 GB` free headroom) rather than leaving PostgreSQL's `-1` (unlimited) default, trading slot invalidation for primary availability.
- **Snapshot and recovery:** use DBLog watermark-based incremental snapshots via Debezium's signaling table to avoid global table locks and long-running `REPEATABLE READ` horizons during backfills or post-invalidation recovery.
- **Rejected options:** dual writes (unsolvable crash gap between DB commit and broker publish); timestamp polling (misses hard deletes, replica query tax); AWS DMS as primary sub-second catalog bus (seconds–minutes latency, skips PK-less tables, no outbox `EventRouter`).

## Verified vs estimated

| Kind | Status | Source |
| :--- | :--- | :--- |
| PostgreSQL `wal_level = logical`, `pgoutput`, `max_slot_wal_keep_size` default `-1`, `REPLICA IDENTITY`, PG 17 `failover = true` slot sync | Official PostgreSQL docs, checked `2026-12-22` | `postgresql.org/docs` |
| Debezium PostgreSQL connector, `EventRouter` outbox SMT, EOS (`KIP-618`, Connect 3.3+, Debezium 3.3.0), incremental snapshots | Official Debezium docs / blogs, checked `2026-12-22` | `debezium.io` |
| MySQL `binlog_format = ROW`, `binlog_row_image = FULL`, `binlog_expire_logs_seconds`, GTID concepts | Official MySQL docs, checked `2026-12-22` | `dev.mysql.com/doc` |
| DBLog watermark algorithm (`LOW`/`HIGH` sentinels, PK chunking, live-stream reconciliation) | Primary paper (`arXiv:2010.12597`) + Netflix TechBlog | References section |
| AWS DMS CDC PK requirement & pricing model; Fivetran MAR pricing model | Official vendor docs, checked `2026-12-22` | `docs.aws.amazon.com`, `fivetran.com` |
| Northloom rates (peak 100K page views/min, 20K SKUs / 100K variants, 1,200–6,000 rows/min catalog mutations, 100–400 MB/min shared WAL, 40 GB free `pg_wal` headroom, 10 chunks/min snapshot rate, 604.8 GB 7-day Kafka disk, alert thresholds) | `ASSUMPTION:` (design frame, not measured production data) | Labelled inline |

## How to cite

Cite `https://sujeet.pro/foundations-f4-3-change-data-capture/`. For PostgreSQL, MySQL, Debezium, Kafka Connect, and AWS DMS parameters and defaults, cite the linked primary sources directly with as-of date `2026-12-22`. Do not present Northloom design-frame assumptions as measured production outcomes.
