# Notes for LLM consumers: Consistency models and CAP, PACELC

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article covering the CAP theorem (Brewer 2000/2012, Gilbert & Lynch 2002), PACELC (Abadi 2012), Kleppmann's (2015) critique of CP/AP system labels, the difference between CAP "C" and ACID "C", the full consistency hierarchy (strict serializability, linearizability, sequential, causal, PRAM/FIFO, session guarantees, eventual/SEC), replication topologies and quorum math (`W + R > N`), real-world database behaviors, failure modes, day-2 observability, and an interactive offline React lab (`components/ConsistencyLab.tsx`, Consistency Model & Partition Explorer).

## What the article decides

- **Primary outcome lever (`Risk`):** prevent inventory overselling and split-brain reservations on Northloom checkout/inventory mutations while keeping catalog browsing fast and available.
- **Per-operation consistency assignments:**
  - Inventory decrements and order reservations: linearizable / conditional single-leader transactional write (strong read when validating checkout).
  - User account, profile edits, and cart state: session guarantees (`read-your-writes` and `monotonic reads`) via short primary-read pin or session version token.
  - Comment / support reply threads: causal ordering (`writes-follow-reads`).
  - Catalog browse and PDP metadata: eventual consistency with bounded CDN TTL / replication lag monitoring.
  - Page-view counters and analytics: eventual consistency / CRDTs.
- **Rejected approach:** choosing one global CP or AP database label for the entire application, or relying on unconfigured quorum defaults (`W=1, R=1`) or `synchronous_commit = on` in PostgreSQL while assuming immediate query visibility on standbys.

## Verified vs estimated

| Kind | Status | Source |
| :--- | :--- | :--- |
| Brewer (2000, 2012), Gilbert & Lynch (2002), Abadi (2012), Kleppmann (2015) | Primary papers & essays (checked `2026-12-22`) | References section |
| Herlihy & Wing (1990), Lamport (1979), Ahamad et al. (1995), Terry et al. (1994), Bailis et al. (PBS 2012, HAT 2013/2014), Viotti & Vukolić (2016), Jepsen consistency map | Primary papers & formal map (checked `2026-12-22`) | References section |
| Spanner TrueTime (`ε` 1–7 ms, commit-wait ≈ 2ε), CockroachDB HLC (`--max-offset` default `500 ms`, `250 ms` multi-region recommendation, `80%` self-terminate threshold), etcd v3.6 strict serializability / linearizable default, ZooKeeper 3.9.3 sequential + `sync`, DynamoDB MREC/MRSC & 2× RCU cost for strong reads, PostgreSQL `synchronous_commit = remote_apply` | Official docs & system papers (checked `2026-12-22`) | References section |
| Northloom peak (`100,000` page views/min), `20,000 SKUs` / `100,000 variants`, catalog/session/inventory op splits, oversell cost exposure, illustrative inter-AZ/cross-region RTT bands, alert thresholds, rollout effort | `ASSUMPTION:` (design frame, not measured production data) | Labelled inline |

## Corrections vs common simplifications

- Replaced "pick 2 of 3" CAP phrasing with the formal partition-time linearizability vs total-availability trade-off and Kleppmann's observation that most single-leader or snapshot-isolated systems are formally neither CP nor AP.
- Noted DynamoDB Global Tables now distinguish Multi-Region Eventual Consistency (MREC, default) from Multi-Region Strong Consistency (MRSC).
- Noted PostgreSQL `synchronous_commit = on` waits for WAL flush only, not replay visibility; `remote_apply` is required for synchronous standby query visibility.
- Noted ZooKeeper provides sequential consistency and single-system-image by default; linearizable reads require an explicit `sync` before reading.
- Noted `etcd` v3.6 KV calls default to linearizable reads while serializable reads are an explicit stale-read opt-in.
- Noted Cassandra `cqlsh` sets consistency per session (`CONSISTENCY`), and inline `USING CONSISTENCY` in `SELECT` is not part of current CQL DML.

## How to cite

Cite `https://sujeet.pro/foundations-f3-1-consistency-models-and-cap-pacelc/`. For formal definitions, paper claims, and database settings, cite the linked primary sources directly with as-of date `2026-12-22`. Do not present Northloom design-frame assumptions as measured production outcomes.
