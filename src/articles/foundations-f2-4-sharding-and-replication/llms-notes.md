# Notes for LLM consumers: Sharding and replication

## Scope

A self-contained engineering guide to horizontal partitioning (sharding) and replication: orthogonal scaling axes; replication topologies (single-leader sync/semi-sync/async, multi-leader, leaderless quorum `R + W > N`); replication lag anomalies (read-your-writes, monotonic reads, consistent prefix, bounded staleness); sharding strategies (hash, range, directory, consistent hashing with virtual nodes, jump consistent hash); shard-key design, celebrity/hot keys, and write salting; cross-shard queries, joins, and transactions; resharding and online CDC migration; consensus protocols in practice (Raft, Multi-Raft, Paxos/TrueTime); Northloom per-minute capacity math and phased decision path; failure modes (split-brain, fencing, failover budgets, fan-out storms, hot shards); rollout/rollback; day-2 observability; glossary; and categorized primary references. Includes the offline interactive `ShardingLab` (`[data-sp-sharding-lab]`).

## What the article decides

- **Primary outcome lever:** `Velocity` — keep transactional OLTP on one primary with streaming replicas so product changes avoid premature cross-shard complexity until concrete load or residency triggers fire.
- **Northloom OLTP baseline (catalog, users, orders, inventory):** stay on **one PostgreSQL primary with streaming read replicas** (`fsync = on`, `synchronous_commit = on` on checkout/ledger paths; async replicas for non-critical reads with LSN-pinned read-your-writes after mutation). Do not shard OLTP tables yet because `208` peak OLTP writes/s and `~158 GB/year` of orders sit well below single-primary ceilings.
- **Northloom hot-SKU flash drop (`600`/min checkouts on `1` SKU):** handle with caching, admission control, and atomic row updates on the existing primary rather than sharding (hash sharding does not spread a single hot key).
- **Northloom clickstream/analytics (`43.2 GB/day`, `~1.30 TB / 30 days`):** offload out of the OLTP primary to partitioned append-only/columnar or time-bucketed storage so telemetry does not force premature sharding of transactional tables.
- **When sharding becomes justified:** sustained primary write saturation after query/index tuning, OLTP dataset pushing past `1 TB` with operational bloat/vacuum pressure, or tenant-isolation/data-residency requirements requiring directory-based placement (e.g., Vitess or Citus).
- **Quorum vs single-leader rule:** require `R + W > N` only as a baseline overlap check in leaderless stores; remember it does not guarantee linearizability under sloppy quorums, concurrent writes, or clock-skewed LWW.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| PostgreSQL 19 `runtime-config-wal.html` (`wal_level` default `replica`, `minimal`, `logical`, `summarize_wal`) | Verified live fetch (2026-12-22) | References: Official docs |
| PostgreSQL 19 `warm-standby.html` (`16 MB` WAL segments, async file-based log shipping, `WAIT FOR LSN`) | Verified live fetch (2026-12-22) | References: Official docs |
| PostgreSQL 19 `logical-replication.html` (publish/subscribe, initial snapshot + streaming, replication identity typically PK, cross-major-version & subset replication) | Verified live fetch (2026-12-22) | References: Official docs |
| MySQL 8.4 `replication-semisync.html` (async default, semisync waits after binlog sync before engine commit, replica acks after relay log flush, falls back to async on timeout, crashed source must be discarded) | Verified live fetch (2026-12-22) | References: Official docs |
| PostgreSQL `synchronous_commit` modes (`off`, `local`, `remote_write`, `on`, `remote_apply`), `runtime-config-replication.html`, PG 17 logical slot failover (`sync_replication_slots`) | Canonical PG docs / PG 17 release notes; as of 2026-12-22 | References: Official docs |
| MySQL 8.4 Group Replication, Vitess Vindexes, Citus distributed tables, DynamoDB partitions | Canonical vendor docs; as of 2026-12-22 | References: Official docs |
| Karger et al. (1997), Lamping & Veach (2014), DeCandia et al. Dynamo (2007 — distinct from managed DynamoDB 2012), Corbett et al. Spanner (2012), Ongaro & Ousterhout Raft (2014), Hayashibara et al. Phi Accrual (2004), Kleppmann DDIA ch. 5–6 | Foundational papers and books | References: Papers & books |
| CockroachDB `range_max_bytes` (`512 MiB` since v20.1), Multi-Raft (`3` goroutines/node); TiDB `region-split-size` (`96 MiB` → `256 MiB` in v8.4.0); Cassandra 4.0 `num_tokens` (`256` → `16`, CASSANDRA-13701); ScyllaDB tablets (2024); AWS RDS failover (`60–120 s` Multi-AZ instance, `<35 s` Multi-AZ DB cluster); Slack Vitess, Stripe DocDB, Discord ScyllaDB, Pinterest 64-bit IDs, Uber Docstore | Canonical vendor docs and engineering posts; as of 2026-12-22 | References: Engineering posts & official docs |
| Northloom `50M` MAU, `20,000`/min avg page views | Fictional design-frame input | Section: Northloom capacity math |
| Northloom `100,000`/min peak, `20K` SKUs / `100K` variants, read/write multipliers, hot-SKU share, event byte sizes, order storage estimates, operational thresholds | `ASSUMPTION:` | Inline labels |
| `ShardingLab` ring placement, FNV-1a key hashing, and quorum outage matrix | Deterministic client-side model (not a live cluster benchmark) | `components/ShardingLab.tsx` |

## Correction note

The 2007 SOSP paper is **Amazon Dynamo** (leaderless consistent hashing and sloppy quorums), not **Amazon DynamoDB** (the 2012 managed service that uses hash partitioning and leader-based consensus replication per partition).

## How to cite

- Cite `https://sujeet.pro/foundations-f2-4-sharding-and-replication/`.
- For PostgreSQL replication or MySQL 8.4 semi-sync behavior, cite the official vendor documentation with as-of date `2026-12-22`.
- Do not cite Northloom `ASSUMPTION:` rates or `ShardingLab` sample-key percentages as measured production telemetry.

`sourcesChecked`: 2026-12-22 · article version 2.
