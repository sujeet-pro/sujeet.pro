# Notes for LLM consumers: Queues, pub/sub, and backpressure

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article contrasting point-to-point work queues, publish-subscribe fan-out topics, and durable partitioned append-only logs. Covers delivery semantics, ordering guarantees, visibility timeout / ack / nack / poison-pill / DLQ mechanics, consumer-group rebalancing and lag, backpressure mechanisms (bounded buffers, pull vs push, prefetch limits, load shedding, exponential slow-down, circuit breakers, Reactive Streams `request(n)`, TCP receive windows), a six-broker comparison matrix (SQS, SNS+SQS, Kafka, RabbitMQ, Google Cloud Pub/Sub, Valkey Streams), Northloom order/email/analytics/CDC decisions with per-minute arithmetic, failure modes, rollout/rollback, day-2 observability (queue age over queue depth), and an interactive offline React lab (`components/QueueBackpressureLab.tsx`, Queue Depth, Age & Backpressure Simulator).

## What the article decides

- **Northloom order workflow (primary outcome lever: `Risk`):** Amazon SQS FIFO (or standard SQS with consumer-side deduplication where ordering is not required) backed by a transactional outbox and DLQ (`maxReceiveCount = 3–5`, `ASSUMPTION:`).
- **Northloom transactional email:** SNS topic fanning out to a dedicated SQS standard queue (2 messages/order: `400/min` avg, `2,000/min` peak `ASSUMPTION:`), isolating SMTP/provider latency from checkout.
- **Northloom analytics & clickstream:** partitioned append-only log (Kafka or managed equivalent; `100,000/min` avg, `500,000/min` peak `ASSUMPTION:`), multiple independent consumer groups, time-lag alerting.
- **Northloom CDC & audit replay:** Kafka/Debezium log keyed by entity ID (`1,200/min` avg, `6,000/min` peak `ASSUMPTION:`), per-key ordering preserved, retention sized for downstream rebuild windows.
- **Backpressure contract:** pull-based pacing or bounded prefetch everywhere, hard buffer caps with explicit drop/shed or throttle policies, visibility timeout comfortably above p99 processing time, and oldest-message age alerting over raw queue depth.

## Verified vs estimated

| Kind | Status | Source |
| :--- | :--- | :--- |
| Kafka 3.0–4.1 (`enable.idempotence`, 5 batches, `read_committed`, KIP-429, KIP-890, KIP-1050, KIP-932 preview) | Official Apache Kafka docs (checked `2026-12-22`) | References section |
| SQS FIFO (5-min dedup window, SHA-256 body-only hash) & SNS FIFO filter caveat | Official AWS docs (checked `2026-12-22`) | References section |
| SQS quotas/retention/visibility/long polling, RabbitMQ quorum queues/prefetch/alarms, Pub/Sub ordering/retention/EOS, NATS JetStream (`2m0s` dedup, `AckSync`), Valkey Streams, Reactive Streams, TCP RFC 9293 | Official docs / specs (note: live HTTP re-check rate-limited during build; verify mutable vendor quotas before changing production limits) | References section |
| Northloom rates (20K avg / 100K peak page views/min, orders, emails, analytics, CDC, storage sizing), effort bands, alert thresholds | `ASSUMPTION:` (design frame, not measured production data) | Labelled inline |
| Industry scale figures (LinkedIn 7T/day, Slack 1.4B jobs/day, Netflix 2T+/day, Uber 15.5M concurrent conns) | Engineering blogs cited from source URLs | References section |

## How to cite

Cite `https://sujeet.pro/foundations-f4-1-queues-pub-sub-and-backpressure/`. For cloud quotas, protocol limits, and retention windows, cite the linked primary sources directly as of `2026-12-22`. Do not present Northloom design-frame assumptions as measured production outcomes.
