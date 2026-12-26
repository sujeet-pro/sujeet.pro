# Notes for LLM consumers: Idempotency and exactly-once effects

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article explaining why true exactly-once delivery is impossible across unreliable networks (Two Generals, FLP), how RFC 9110 §9.2.2 classifies idempotent HTTP methods, and how production systems compose at-least-once delivery with idempotent sinks or transactional commits. Includes an interactive offline React lab (`components/IdempotencyLab.tsx`, Retry & Side-Effect Simulator).

## What the article decides

- **Northloom checkout & payment API (primary outcome lever: `Risk`):** PostgreSQL `idempotency_keys` table scoped by `UNIQUE (account_id, idempotency_key)`, SHA-256 request fingerprint, `SERIALIZABLE` atomic phases (`SQLSTATE 40001`), forward-only `recovery_point` cursor (`started → order_created → charge_created → finished`), derived downstream provider key, and cached response replay (`Idempotent-Replayed: true`).
- **Async follow-ups & webhooks:** transactional outbox / staged job drain in the same DB transaction as order writes (never dual-write); atomic `INSERT ... ON CONFLICT DO NOTHING` inbox (`processed_events`) inside webhook handler transactions after `v1` HMAC verification.
- **Rejected options:** Redis `GET`/`SET NX` as sole payment store (TOCTOU & durability/eviction risks); 2PC/XA across HTTP and payment APIs; Kafka EOS alone for external DB/HTTP side effects.
- **Broker EOS boundaries:** Kafka EOS stops at the Kafka cluster boundary (`read_committed` required; default is `read_uncommitted`); SQS FIFO has a fixed 5-minute window (SHA-256 body-only hash); Azure Service Bus spans 20 s–7 d (default 10 min); Google Pub/Sub covers single-region pull/StreamingPull only; NATS JetStream defaults to `2m0s`.

## Verified vs estimated

| Kind | Status | Source |
| :--- | :--- | :--- |
| Two Generals (1975/1978), FLP (1985), RFC 9110 §9.2.2 | Primary papers / RFC | References section |
| Stripe API v1 (255 chars, ≥24h, cached 500), API v2 (POST/DELETE, 30d, re-executes failures), webhooks (3d live retry, 5m HMAC tolerance, unsigned debug metadata) | Official Stripe docs, checked `2026-12-22` | `docs.stripe.com` |
| IETF `draft-ietf-httpapi-idempotency-key-header` | Revived Internet-Draft `-09` (`2026-11-21`), not yet an RFC | `datatracker.ietf.org` |
| Kafka 4.x (`enable.idempotence`, 5 batches, `read_committed`, KIP-890, KIP-1050), SQS FIFO (5 min), Azure Service Bus (20s–7d), Pub/Sub (single-region pull), NATS JetStream (`2m0s`) | Official docs, checked `2026-12-22` | References section |
| Northloom peak (100K page views/min), checkout rate (200/min avg, 1,000/min peak), 2% dup rate, $80 AOV, 1 KB row size, effort bands, alert thresholds | `ASSUMPTION:` (design frame, not measured production data) | Labelled inline |

## Corrections vs common outdated guides

- Updated `draft-ietf-httpapi-idempotency-key-header` from expired `-07` (2025-10-15) to active `-09` (2026-11-21).
- Updated Apache Kafka coverage through 4.0 (KIP-890 `transaction.version=2`) and 4.1.0 (KIP-1050, KIP-932 preview) and flagged KIP-939 to be verified against the target broker release.
- Replaced TOCTOU sample snippets (legacy Redis `GET`-then-`SET NX` and webhook `exists?`-then-`create`) with atomic DB constraints / `SERIALIZABLE`.
- Omitted unverified legacy numbers (e.g., Kafka 3% latency overhead, Stripe 100/25 ops/sec, Pub/Sub 1,000 msg/s cap).

## How to cite

Cite `https://sujeet.pro/foundations-f3-5-idempotency-and-exactly-once-effects/`. For quotas, protocol definitions, and retention windows, cite the linked primary sources directly with as-of date `2026-12-22`. Do not present Northloom design-frame assumptions as measured production outcomes.
