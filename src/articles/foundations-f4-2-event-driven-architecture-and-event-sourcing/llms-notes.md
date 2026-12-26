# Notes for LLM consumers: Event-driven architecture and event sourcing

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article disambiguating event-driven architecture (integration pattern) from event sourcing (storage pattern) and CQRS (read/write model split). Covers message taxonomy (commands, event notifications, ECST, document messages), choreography vs orchestration sagas, transactional outbox, explicit criteria for when **not** to use event sourcing, append-only store mechanics (optimistic concurrency, snapshots), CQRS projections and eventual-consistency UX, schema evolution and upcasting (Avro/Protobuf/JSON Schema compatibility modes), GDPR Article 17 erasure strategies (crypto-shredding vs separate PII vault, key-backup traps), failure modes, rollout/rollback, day-2 observability, and a Northloom domain decision frame. Includes an interactive offline React lab (`components/EventSourcingLab.tsx`, Event Log, Replay & Projection Explorer).

## What the article decides

- **Primary outcome lever: `Risk`** (financial/inventory reconciliation integrity, audit durability, and GDPR Article 17 compliance), with `Latency`, `Cost`, and `Velocity` tracked as guardrails.
- **Northloom hybrid domain split:**
  - **Product catalog:** CRUD in PostgreSQL + transactional outbox → search/read projection. Explicitly **not** event sourced.
  - **Order lifecycle:** Hybrid — transactional state table + append-only order history/events via outbox until support/dispute replay volume earns full event sourcing.
  - **Inventory movements:** Event-sourced append-only ledger partitioned by `<sku, warehouse>` (following the Walmart Inventory pattern), with materialized availability projections.
  - **Gift cards / store credit:** Append-only financial ledger (event sourced) enforcing deterministic balance replay, strict optimistic concurrency, and zero-PII payloads.
- **Event store selection:** Partitioned PostgreSQL (`UNIQUE (stream_id, version)` + outbox/CDC) at Northloom's starting rate (`44 writes/sec` avg, `220 writes/sec` peak `ASSUMPTION:`), migrating hot bounded contexts to KurrentDB (formerly EventStoreDB) only if write/subscription pressure justifies a new engine. Apache Kafka stays strictly on the transport/fan-out bus, never as the event store.
- **GDPR Article 17 erasure:** Default to forgettable payloads (separate mutable PII vault referenced by opaque `customer_ref`). Use per-subject crypto-shredding only when encrypted PII must travel inside immutable events, and explicitly track KMS retention, offsite backups, and projection redaction with legal review.

## Verified vs estimated

| Kind | Status | Source |
| :--- | :--- | :--- |
| Event Notification vs ECST vs Event Sourcing vs CQRS definitions | Primary pattern references | Martin Fowler (`201701-event-driven.html`, `eaaDev/EventSourcing.html`, `bliki/CQRS.html`), checked `2026-12-22` |
| Event versioning rule | Primary guide | Greg Young, *Versioning in an Event Sourced System* |
| Sagas, pivot transactions, compensating actions | Primary paper + vendor docs | Garcia-Molina & Salem (1987); AWS & Microsoft Learn saga docs |
| Schema Registry compatibility modes (`BACKWARD` default, `FORWARD`, `FULL`, `NONE`, `*_TRANSITIVE`) | Official Confluent Platform 8.3 docs, checked `2026-12-22` | `docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html` |
| CloudEvents 1.0.2 & AsyncAPI 3.0 specs | Official specs | CNCF CloudEvents GitHub, AsyncAPI docs |
| KurrentDB (EventStoreDB rebrand, 2024) | Official vendor docs | `kurrent.io` |
| GDPR Article 17 & crypto-shredding / forgettable payloads caveats | Regulation + primary pattern essays | Regulation (EU) 2016/679 Art. 17; Mathias Verraes (2019) |
| Northloom baseline (`50M MAU`, `20K` avg PV/min), peak (`100K` PV/min), order/inventory/gift-card event rates, `1 KB`/event storage estimates, alert thresholds, effort bands | `ASSUMPTION:` (design frame, not observed production data) | Labelled inline with arithmetic |

## Corrections vs common outdated guides

- Uses **KurrentDB** alongside its legacy name **EventStoreDB** (rebranded in 2024 under Kurrent).
- Explicitly rejects **Apache Kafka as an event store** (no cheap per-aggregate reads, no optimistic concurrency, log compaction destroys history).
- Promotes shared replayable topics from Confluent's non-transitive `BACKWARD` default to `BACKWARD_TRANSITIVE` (or `FULL_TRANSITIVE`) so historical events remain readable.
- Flags the **GDPR crypto-shredding backup trap**: encrypted payloads stay personal data while keys survive in KMS soft-delete queues, offsite snapshots, or unredacted downstream caches.
- Separates **event-driven integration** from **event sourcing** so teams do not adopt an event store merely to publish webhooks or update search indexes.

## How to cite

Cite `https://sujeet.pro/foundations-f4-2-event-driven-architecture-and-event-sourcing/`. For schema compatibility rules, standards, and GDPR text, cite the linked primary sources directly with as-of date `2026-12-22`. Do not present Northloom design-frame assumptions as measured production outcomes.
