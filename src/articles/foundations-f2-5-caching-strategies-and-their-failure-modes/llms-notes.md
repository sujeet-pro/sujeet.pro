# Notes for LLM consumers: Caching strategies and their failure modes

## Scope

A self-contained guide to application and distributed caching (distinct from HTTP/CDN edge caching covered in `foundations-f1-1-http-caching-cdns-and-cache-invalidation`). Covers locality and memory hierarchy, L1/L2/tiered/negative-caching topologies, consistent hashing with virtual nodes, read/write policies (cache-aside, read-through, refresh-ahead, write-through, write-back, write-around), eviction algorithms and Valkey/Redis internals (`maxmemory`, `allkeys-lru`, `volatile-lfu`, approximate sampling, Morris counters, fragmentation, single-threaded command execution with I/O threads), PostgreSQL clock-sweep vs InnoDB midpoint-insertion buffer pools, eight production failure modes (thundering herd, TTL avalanche, penetration, hot key, concurrent read-miss/write race, split-brain/replication lag, cache poisoning, OOM eviction cliff), mitigations (singleflight, Facebook Memcache leases and gutter pool, TTL jitter, XFetch, Bloom filters, L1 near-caches, circuit breakers), Northloom per-minute arithmetic, rollout/rollback, and day-2 observability. Includes the offline interactive `CacheFailureLab` (`[data-sp-cache-failure-lab]`).

## What the article decides

- **Primary outcome lever:** Latency, bounded by staleness contract, origin saturation ceiling, memory headroom, and operational simplicity.
- **Default architecture:** Cache-aside over a single managed distributed cache (Valkey/Redis or Memcached) with bounded TTLs and ±10–20% jitter; keep origin sized to degrade rather than collapse during a cold cache.
- **Stampede & staleness policy:** Add in-process singleflight plus XFetch or stale-while-revalidate on high-miss-cost keys; use delete-after-write with lease/version checks where stale concurrent writes violate invariants.
- **When to tier or guard:** Add L1 near-caching (1–5 s TTL) only on verified single-shard hot keys; add Bloom filters or negative caching only on verified nonexistent-key penetration; keep `maxmemory` below host RAM with headroom for `mem_not_counted_for_evict` and allocator fragmentation.
- **Boundary rule:** Keep HTTP/CDN cache keys, `Vary`, and surrogate-key purging separate from application object caches; never use asynchronous Valkey/Redis replication (`WAIT`) as CP consensus for locks or balances.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| Valkey/Redis eviction policies (`noeviction`, `allkeys-lru`, `allkeys-lfu`, `volatile-*`, Redis 8.6 `*-lrm`, Redis 8.12 `BLESS SET`), `maxmemory-samples` (default 5), `lfu-log-factor 10`, `lfu-decay-time 1`, `mem_not_counted_for_evict` | Verified primary docs (`2026-12-22`) | References: Valkey & Redis |
| Valkey/Redis memory optimization, RSS retention, `INFO` metrics (`mem_fragmentation_ratio`, `allocator_frag_ratio`, `evicted_keys`, `total_eviction_exceeded_time`, `keyspace_hits`/`misses`), listpack thresholds | Verified primary docs (`2026-12-22`) | References: Valkey & Redis |
| Redis 6.0+ single-threaded command execution with I/O thread offload; asynchronous replication, `WAIT` non-CP semantics, `min-replicas-to-write` / `min-replicas-max-lag` | Verified primary docs (`2026-12-22`) | References: Valkey & Redis |
| Memcache leases, gutter pool, regional architecture (Nishtala et al., NSDI 2013); XFetch formula and `beta = 1.0` (Vattani et al., VLDB 2015); consistent hashing (Karger et al., STOC 1997); ARC (FAST 2003); TinyLFU (2015/2017) | Verified primary papers (`2026-12-22`) | References: Research papers |
| PostgreSQL clock-sweep + 256 KB ring buffers; InnoDB midpoint-insertion LRU; Memcached `-t 4` default; `valkey-bloom` commands (`BF.RESERVE`, `BF.ADD`, `BF.EXISTS`) | Verified primary docs (`2026-12-22`) | References: Engines & clients |
| Netflix EVCache scale (~22,000 servers, 200 clusters, 400M ops/sec, 14.3 PB, 30M repl events/sec); Salesforce Marketing Cloud migration (1.5M RPS, ~1 ms P50, ~20 ms P99, Dynamic Cache Router, Count-Min Sketch) | Verified published engineering articles (`2026-12-22`) | References: Production case studies |
| Bloom filter sizing formula (`m = -n ln(p) / (ln 2)^2`, `k = (m/n) ln 2`) | Standard probabilistic analysis (Bloom 1970) | Section: Mitigations |
| Northloom 50M MAU, 20K avg views/min | Fictional design-frame input | Section: Northloom design frame |
| Northloom 100K peak/min, 20K SKUs, 100K variants, cache hit ratios, miss query fan-out, alert thresholds, latency bands | `ASSUMPTION:` | Inline labels |
| `CacheFailureLab` numbers (`10` app pods, `200` shard cap, L1 80% shield, 50% duplicate false positives) | Deterministic illustrative model (not a benchmark) | `components/CacheFailureLab.tsx` |

## How to cite

- Cite `https://sujeet.pro/foundations-f2-5-caching-strategies-and-their-failure-modes/`.
- For Valkey/Redis behavior, eviction policies, or paper results, cite the primary documentation or paper linked in References with verification date `2026-12-22`.
- Do not cite `CacheFailureLab` outputs or Northloom `ASSUMPTION:` rates as measured production benchmarks.

`sourcesChecked`: 2026-12-22 · article version 2.
