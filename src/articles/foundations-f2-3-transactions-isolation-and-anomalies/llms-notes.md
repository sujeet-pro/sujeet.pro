# Notes for LLM consumers: Transactions, isolation, and anomalies

## Scope

A self-contained guide to database transactions, concurrency control, and isolation guarantees: ACID mechanisms (WAL, ARIES, `fsync` vs `synchronous_commit`, `innodb_flush_log_at_trx_commit`, shadow paging), MVCC implementations (PostgreSQL heap tuples, MySQL InnoDB undo logs, SQL Server tempdb RCSI/Snapshot, Oracle undo segments), anomaly taxonomies (ANSI SQL-92 `A1`–`A3`, Berenson et al. 1995 `P0`–`P4`/`A5A`/`A5B`, Adya 1999 `G0`–`G2`), real-engine isolation matrix, optimistic vs pessimistic locking (`FOR UPDATE`, `FOR NO KEY UPDATE`, `SKIP LOCKED`, advisory locks), SSI retry discipline (`SQLSTATE 40001`), deadlocks (`40P01`) and lock ordering, distributed transaction boundaries (2PC/3PC/Spanner/Calvin vs Outbox/Saga/idempotency keys), Northloom checkout/inventory/gift-card decisions, failure modes, rollout/rollback, and day-2 observability. Includes the offline interactive `IsolationLab` (`[data-sp-isolation-lab]`).

## What the article decides

- **Northloom inventory decrement (single row):** atomic conditional `UPDATE inventory SET available = available - $qty WHERE sku_id = $1 AND available >= $qty` under `READ COMMITTED` — simplest zero-round-trip invariant enforcement.
- **Northloom checkout order creation:** single local PostgreSQL transaction combining order insert, inventory reservation, idempotency record, and outbox row; no synchronous 2PC across payment gateway or message broker.
- **Northloom gift-card redemption (cross-row invariant):** `SERIALIZABLE` (SSI) with a bounded `SQLSTATE 40001` retry loop (restarting from `BEGIN`, external payment side effects kept outside the transaction) OR `READ COMMITTED` + `SELECT ... FROM gift_cards WHERE id = $1 FOR UPDATE` anchor-row lock.
- **Background outbox/job workers:** `SELECT ... FOR UPDATE SKIP LOCKED` to claim disjoint queued rows without head-of-line blocking (never for reporting totals).
- **Default durability:** `fsync = on` and `synchronous_commit = on` (PostgreSQL) / `innodb_flush_log_at_trx_commit = 1` (MySQL InnoDB) on financial, checkout, and ledger paths. Never set `fsync = off` in production.
- **Cross-service boundaries:** transactional outbox (+ polling or CDC) for DB + broker atomicity; sagas with idempotent semantic compensations and explicit reservations for multi-service workflows; idempotency keys at payment API boundaries.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| PostgreSQL 13.2 isolation (`READ UNCOMMITTED` → `READ COMMITTED`, `REPEATABLE READ` = SI blocking phantoms / allowing write skew, `SERIALIZABLE` = SSI / `SIReadLock` / `40001`, `READ ONLY DEFERRABLE`, seq scan escalation, `idle_in_transaction_session_timeout`) | Verified primary docs (2026-12-22, PG current/v19) | References: PostgreSQL |
| PostgreSQL 13.3 explicit locking (table lock matrix, row locks `FOR UPDATE` / `FOR NO KEY UPDATE` / `FOR SHARE` / `FOR KEY SHARE`, deadlock `accounts` ordering, advisory locks + `LIMIT` caveat) | Verified primary docs (2026-12-22, PG current/v19) | References: PostgreSQL |
| PostgreSQL async commit (`synchronous_commit`, DDL/`PREPARE TRANSACTION` forced sync, `commit_delay` sync-only, `fsync=off` corruption risk) | Verified primary docs (2026-12-22, PG current/v19) | References: PostgreSQL |
| PostgreSQL `16 MB` WAL default, `data_sync_retry = off` default | Verified primary docs (2026-12-22) | References: PostgreSQL |
| PostgreSQL `wal_writer_delay` `200 ms` (3× = `~600 ms`), `40001` / `40P01` SQLSTATEs, `SKIP LOCKED` | Official PostgreSQL specification — verify exact defaults against deployed version | References: PostgreSQL |
| MySQL InnoDB (`REPEATABLE READ` default, undo logs, next-key/gap locks on locking reads, `innodb_flush_log_at_trx_commit` 0/1/2), SQL Server (RCSI/Snapshot `tempdb`, range locks), Oracle (`SERIALIZABLE` = SI) | Official vendor documentation — verify exact defaults against deployed engine version | References: Other engines |
| ANSI SQL-92, Berenson et al. (1995), Adya (1999), Fekete et al. (2005), Cahill et al. (2008), Ports & Grittner (2012), Mohan et al. (1992 ARIES), Skeen (1981), Corbett et al. (2012 Spanner), Thomson et al. (2012 Calvin) | Foundational peer-reviewed papers / thesis | References: Papers |
| Northloom `50M` MAU, `20,000`/min avg page views | Fictional design-frame input | Section: Northloom design frame |
| Northloom `100,000`/min peak, `20K` SKUs / `100K` variants, checkout/redemption rates, hot-SKU contention shares, retry/ops assumptions | `ASSUMPTION:` | Inline labels |
| `IsolationLab` schedules | Deterministic illustrative model (not a live DB engine or benchmark) | `components/IsolationLab.tsx` |

## How to cite

- Cite `https://sujeet.pro/foundations-f2-3-transactions-isolation-and-anomalies/`.
- For PostgreSQL isolation, locking, or async-commit semantics, cite the official PostgreSQL docs with as-of date `2026-12-22`.
- Do not cite Northloom `ASSUMPTION:` rates or `IsolationLab` schedules as measured production benchmarks.

`sourcesChecked`: 2026-12-22 · article version 2.
