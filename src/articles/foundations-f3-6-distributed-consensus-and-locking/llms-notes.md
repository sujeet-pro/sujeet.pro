# Notes for LLM consumers: Distributed consensus and locking

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article covering why consensus exists (FLP 1985, safety vs liveness, quorum intersection `2f+1` vs `3f+1`), Raft mechanics (terms, randomized timeouts, vote restriction, Pre-Vote, `AppendEntries`, `commitIndex` and Figure 8, ReadIndex vs LeaseRead, joint consensus vs single-server membership + Learner), Paxos / Multi-Paxos / Flexible Paxos / Zab / PBFT / HotStuff comparison, distributed locking (efficiency vs correctness, leases, NTP clock jumps, GC-pause zombie writers, end-to-end monotonic fencing tokens), the Redlock debate (Kleppmann vs Antirez), production backends (Redis, Redlock, PostgreSQL advisory locks, etcd v3.6, ZooKeeper 3.10.0, Consul, Chubby), and lock-free alternatives. Includes an interactive offline React lab (`components/ConsensusLab.tsx`, Quorum, Split-Brain & Fencing Token Simulator).

## What the article decides

- **Northloom SKU inventory reservation (primary outcome lever: `Risk`):** atomic conditional SQL `UPDATE ... WHERE available >= qty` in PostgreSQL (zero external lock service needed). Rejected: Redis/Redlock locks and external etcd locks on the hot SKU path.
- **Northloom single-database batch coordination:** PostgreSQL transaction-level advisory locks (`pg_advisory_xact_lock`) — safe under PgBouncer transaction pooling. Rejected: session-level `pg_advisory_lock` behind connection pools.
- **Northloom cross-service cron-leader election:** 3-node etcd v3.6 cluster (or managed equivalent) using lease-backed election with `mutex.Header().Revision` (or lease key `mod_revision`) passed as a fencing token and checked atomically by the target state table. Rejected: Redlock without fencing; 2-node or 4-node Raft groups.
- **Efficiency-only deduplication (cache stampede, best-effort job dedup):** single-node Redis `SET key token NX PX ttl` with atomic release via Redis 8.4 `DELEX key IFEQ token` (or Lua check-and-delete on older versions).

## Verified vs estimated

| Kind | Status | Source |
| :--- | :--- | :--- |
| FLP (1985), DLS (1988), Chandra–Toueg (1996), Paxos (1998/2001), Paxos Made Live (2007), Flexible Paxos (2016), Zab (2011), Raft (2014 + dissertation), Chubby (2006), Byzantine Generals (1982), PBFT (1999), HotStuff (2019) | Primary papers | References section |
| etcd v3.6 (`--heartbeat-interval=100`, `--election-timeout=1000`, upper limit `50000` ms, `--snapshot-count=10000`, `--pre-vote=true`, `--strict-reconfig-check=true`, `election-timeout >= 10x RTT`, `wal_fsync_duration_seconds` p99 `< 10 ms`) | Official etcd v3.6 docs, checked `2026-12-22` | `etcd.io/docs/v3.6/` |
| etcd 3.4.3 Jepsen analysis (`~18%` lost updates under 2s leases + 5s pauses, `etcd-io/etcd#11456`) | Jepsen analysis report, checked `2026-12-22` | `jepsen.io/analyses/etcd-3.4.3` |
| ZooKeeper 3.10.0 lock recipe (`EPHEMERAL_SEQUENTIAL`, predecessor watch, herd effect) | Official ZooKeeper 3.10.0 docs, checked `2026-12-22` | `zookeeper.apache.org/doc/r3.10.0/developer/recipes` |
| Apache Kafka 4.0.0 KRaft (ZooKeeper removed) | Official release announcement (`2025-03-18`), checked `2026-12-22` | `kafka.apache.org` |
| Redis distributed locks (`DELEX ... IFEQ` in Redis 8.4, non-monotonic TTL expiry, fencing guidance) | Official Redis docs, checked `2026-12-22` | `redis.io` |
| PostgreSQL advisory locks (`pg_advisory_xact_lock`, `bigint` or `(int, int)`, application-enforced) | Official PostgreSQL current docs, checked `2026-12-22` | `postgresql.org/docs/current/` |
| Consul sessions (`LockIndex` monotonic on re-acquire, `LockDelay`) | Official HashiCorp Consul docs, checked `2026-12-22` | `developer.hashicorp.com/consul/` |
| Northloom rates (100K peak page views/min, 200 avg / 1,000 peak checkouts/min, 3 line items/cart, 200/min hot SKU, 1–6/min cron jobs), effort estimates, alert thresholds, Chubby default numbers noted as paper-derived | `ASSUMPTION:` (design frame or labelled inline) | Labelled inline |

## Corrections vs common outdated guides

- Updated etcd documentation links from `v3.4`/`v3.5` to `v3.6`, and replaced broken `/dev-guide/api_concurrency_ref/` with `/dev-guide/api_concurrency_reference_v3/`.
- Noted that `--pre-vote` defaults to `true` and `--strict-reconfig-check` defaults to `true` in etcd v3.6.
- Updated ZooKeeper recipes link from 404 `/doc/current/recipes.html` to `/doc/r3.10.0/developer/recipes` (Apache ZooKeeper 3.10.0).
- Noted Apache Kafka 4.0.0 (March 2025) operates entirely on KRaft without ZooKeeper.
- Noted Redis 8.4's `DELEX key IFEQ value` command as the native alternative to the Lua check-and-delete script while preserving the warning that Redis TTL expiry still does not use a monotonic clock.

## How to cite

Cite `https://sujeet.pro/foundations-f3-6-distributed-consensus-and-locking/`. For defaults, protocol behavior, and limits, cite the linked primary sources directly with as-of date `2026-12-22`. Do not present Northloom design-frame assumptions as measured production outcomes.
