# Notes for LLM consumers: Indexing and query optimization

## Scope

A self-contained guide to database indexing and query optimization: B+tree structure and heap-vs-clustered storage layouts, composite index leftmost-prefix and ESR/EOR rules (plus PostgreSQL 18+ skip scan), covering `INCLUDE` indexes and the visibility map, partial and expression indexes, specialized index types (Hash, GIN, GiST, SP-GiST, BRIN), cost-based planner selection and statistics, reading `EXPLAIN (ANALYZE, BUFFERS)`, join algorithms (Nested Loop, Hash Join, Merge Join), write amplification and HOT updates, bloat and reclamation (`VACUUM`, `REINDEX CONCURRENTLY`, PostgreSQL 19 `REPACK (CONCURRENTLY)`), non-blocking builds, keyset vs `OFFSET` pagination, Northloom catalog and order query decisions with per-minute arithmetic, failure modes, rollout/rollback, and day-2 observability. Includes the offline interactive `IndexPlannerLab` (`[data-sp-index-lab]`).

## What the article decides

- **Default index type:** Use B-tree for general equality, range, prefix, and ordering queries. Reach for GIN (`jsonb_path_ops` for containment, `pg_trgm` for substring search), GiST (ranges/geometry/nearest-neighbor), SP-GiST (non-balanced space-partitioned trees), BRIN (physically ordered append-only columns), or Hash (single-column equality when measured) only when the operator or size constraint justifies it.
- **Composite order:** Order composite B-trees around actual query predicates: equality columns first, then `ORDER BY` or range columns depending on whether avoiding sort or narrowing range dominates.
- **Covering indexes:** Use `INCLUDE` for hot, read-heavy projections where the table's visibility map stays largely `all-visible`; avoid wide payloads and churn-heavy tables where B-tree deduplication loss and heap fetches erase the win.
- **Pagination:** Use keyset (cursor) pagination with a deterministic tie-breaker (e.g., `(created_at, id)`) for user feeds and APIs past shallow pages; restrict `OFFSET` to small bounded offsets or admin exports.
- **Online operations:** Build production indexes with `CREATE INDEX CONCURRENTLY`, monitor `pg_stat_progress_create_index`, inspect for `INVALID` / `_ccnew` leftovers on failure, and drop zero-scan non-constraint indexes after a full traffic cycle.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| PostgreSQL 19.0 (current docs, released 2026-11-19) index types, B-tree max 32 columns (incl. `INCLUDE`), `fillfactor` defaults (`90` B-tree, `100` table), deduplication disabled for `INCLUDE` | Verified primary docs (2026-12-22) | References: PostgreSQL internals & index types |
| PostgreSQL 18+ features: B-tree skip scan, `EXPLAIN ANALYZE` auto-`BUFFERS` & index lookup counts, `autovacuum_vacuum_max_threshold = 100,000,000`, `uuidv7()` | Verified PG 18 release notes (2026-12-22) | References: PostgreSQL release notes |
| PostgreSQL 19 `REPACK (CONCURRENTLY)` | Verified PG 19 release notes & SQL ref (2026-12-22) | References: PostgreSQL release notes |
| PostgreSQL 10 WAL-logged Hash indexes | Verified PG 10 release notes (2026-12-22) | References: PostgreSQL release notes |
| Cost & resource defaults (`seq_page_cost = 1.0`, `random_page_cost = 4.0`, `cpu_tuple_cost = 0.01`, `cpu_index_tuple_cost = 0.005`, `cpu_operator_cost = 0.0025`, `default_statistics_target = 100`, `work_mem = 4MB`, `maintenance_work_mem = 64MB`, `gin_pending_list_limit = 4MB`, `jit_above_cost = 100000`, `jit_inline_above_cost = 500000`, `jit_optimize_above_cost = 500000`) | Verified primary docs (2026-12-22) | References: Planner, EXPLAIN & statistics |
| Autovacuum defaults (`vacuum_scale_factor = 0.2`, `vacuum_threshold = 50`, `vacuum_insert_scale_factor = 0.2`, `vacuum_insert_threshold = 1000`, `analyze_scale_factor = 0.1`, `analyze_threshold = 50`, `naptime = 1min`, `vacuum_max_threshold = 100000000`) | Verified primary docs (2026-12-22) | References: Maintenance & observability |
| BRIN `pages_per_range = 128`, `minmax` / `minmax-multi` / `bloom`, HOT summarizing-index exemption | Verified primary docs (2026-12-22) | References: PostgreSQL index types |
| `CREATE INDEX CONCURRENTLY` lock (`SHARE UPDATE EXCLUSIVE`), `_ccnew` / `INVALID` recovery, `pg_stat_user_indexes.last_idx_scan` | Verified primary docs (2026-12-22) | References: Maintenance & observability |
| MySQL 8.4 InnoDB docs (`dev.mysql.com/doc/refman/8.4/en/...`) | Could not be automatically fetched on 2026-12-22; verify exact defaults against your deployed MySQL 8.4 manual. Architectural behavior is documented with explicit caveats and numeric sample defaults marked `ASSUMPTION:` | References: MySQL InnoDB & cross-engine |
| Omitted generic/unverified claims (corpus-dependent GIN-vs-GiST fixed multipliers, single-run latency headlines) | Intentionally omitted; measure on your own corpus and hardware | Section: References & scope note |
| Northloom `50M` MAU, `20K` avg views/min | Fictional design-frame input | Section: Northloom catalog and order query decisions |
| Northloom `100K` peak/min, `20K` SKUs, `100K` variants, order volume, query fan-out, write ratios, SSD `random_page_cost` tuning band, bloat rebuild threshold, zero-scan retention window | `ASSUMPTION` | Inline labels |
| `IndexPlannerLab` classification & row-scan counts | Deterministic conceptual planner model (not a live PostgreSQL optimizer) | `components/IndexPlannerLab.tsx` |

## How to cite

- Cite `https://sujeet.pro/foundations-f2-2-indexing-and-query-optimization/`.
- For PostgreSQL defaults, flags, and limits, cite the linked PostgreSQL 19.0 / 18 / 10 documentation pages with as-of date `2026-12-22`.
- Do not cite `IndexPlannerLab` classifications or Northloom `ASSUMPTION:` traffic figures as measured production benchmarks.

`sourcesChecked`: 2026-12-22 · article version 2.
