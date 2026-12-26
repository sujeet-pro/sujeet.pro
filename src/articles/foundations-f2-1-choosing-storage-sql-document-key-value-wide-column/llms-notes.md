# Notes for LLM consumers: Choosing storage: SQL, document, key-value, wide-column

## Scope

A self-contained storage-selection guide comparing relational SQL, document, key-value, and wide-column databases from first principles: workload operations and invariants, B-tree vs LSM-tree storage-engine mechanics (RUM Conjecture, EDBT 2016), verified engine limits and consistency knobs (as of 2026-12-22), Northloom workload mapping with per-minute arithmetic, real-world tradeoff patterns, migration triggers, four-step online cutover, and day-2 operations. Includes the offline interactive `StoragePickerLab` (`[data-sp-storage-lab]`).

## What the article decides

- **Default starting point:** Start with managed relational SQL (PostgreSQL) for connected OLTP entities and multi-entity invariants; use typed columns for filtered attributes and bounded `jsonb` + GIN (`jsonb_ops` or `jsonb_path_ops`) for sparse attributes.
- **When to specialize:** Add Document for bounded evolving aggregates, Key-Value for exact-key/TTL state and hot caches, and Wide-Column (LSM) for append-heavy, partition-ordered time-series or event logs with TTL expiry.
- **Northloom mapping:** Product Catalog -> PostgreSQL (SQL + `jsonb`); Orders & Inventory -> PostgreSQL with strict stock-reservation locking; Session Store -> Key-Value (Valkey/Redis or DynamoDB) with TTL; Clickstream/Telemetry -> Wide-Column (TWCS) or DynamoDB.
- **Migration pattern:** Four-step dual-write/CDC + backfill (sorted by B-tree index key when applicable) -> shadow-read verification -> read flip & reversed write order -> delayed retirement after restore drill.
- **Build vs buy:** Default to managed services until control, compliance, or unit-economics justify dedicated storage operations.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| PostgreSQL MVCC, isolation, `json`/`jsonb`, GIN, hard limits (32 TB relation, 1 GB field, 1,600 cols) | Verified primary docs (2026-12-22) | References: Relational SQL |
| MongoDB limits (16 MiB BSON, 100 nesting, 100k batch, 60 s default tx), `$jsonSchema`, unbounded arrays | Verified primary docs (2026-12-22) | References: Document |
| DynamoDB limits (400 KB item, 3,000 RCU / 1,000 WCU per partition, 10 GB LSI collection, 100-item / 4 MB tx, 25-item / 16 MB batch, 12k/4k warm throughput, 0.5/1/2 RCU ratios) | Verified primary docs (2026-12-22) | References: Key-Value |
| Cassandra LSM/SSTables, STCS/LCS/TWCS/UCS, tombstones (`1,000` warn / `100,000` fail), tunable CL, ScyllaDB shard-per-core | Verified primary docs (2026-12-22) | References: Wide-Column & LSM |
| RUM Conjecture (EDBT 2016) & Discord, Uber, Slack, Stripe case-study details | Verified primary paper / engineering blogs (2026-12-22) | References: Theory & production case studies |
| Northloom 50M MAU, 20K avg views/min | Fictional design-frame input | Section: Northloom design frame |
| Northloom 100K peak/min, 20K SKUs, 100K variants, 30% miss rate, 3 queries/view, self-hosted ops cost band | `ASSUMPTION` | Inline labels |
| `StoragePickerLab` 0–100 scores | Deterministic heuristic rubric (not a benchmark) | `components/StoragePickerLab.tsx` |
| Unverified historical numbers (e.g., Netflix 2011 1M wps, Stack Overflow RAM, EC2 U7i specs, LinkedIn Liquid QPS) | Intentionally omitted | Design-frame inputs note |

## How to cite

- Cite `https://sujeet.pro/foundations-f2-1-choosing-storage-sql-document-key-value-wide-column/`.
- For engine quotas, limits, or pricing ratios, cite the primary vendor documentation listed in the article's References section with as-of date `2026-12-22`.
- Do not cite `StoragePickerLab` scores or Northloom `ASSUMPTION:` rates as measured benchmarks.

`sourcesChecked`: 2026-12-22 · article version 2.
