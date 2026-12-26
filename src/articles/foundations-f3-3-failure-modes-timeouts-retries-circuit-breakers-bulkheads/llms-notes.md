# Notes for LLM consumers: Failure modes: timeouts, retries, circuit breakers, and bulkheads

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article covering cascading failures, gray failures (observer divergence), and metastability alongside mechanics, verified defaults, and trade-offs for timeouts and deadline propagation, exponential backoff with jitter, retry amplification `(1 + r)^h` and retry budgets, circuit breakers vs adaptive throttling, bulkheads, blast-radius isolation, and fallbacks. Includes an interactive offline React lab (`components/ResilienceLab.tsx`, Retry Amplification & Circuit Breaker Simulator).

## What the article decides

- **Northloom resilience policy (primary outcome lever: `Risk`):**
  - Composition order: `Bulkhead → Circuit Breaker → Retry (single layer + budget + full jitter) → Per-Attempt Timeout → Dependency`.
  - **Checkout → Payment API (`1,000/min` peak):** connect `500 ms`, read `2 s`, propagated deadline `4 s`, 1–2 retries only with `Idempotency-Key`, 10% retry budget, hard per-dependency breaker, dedicated bulkhead (`40` concurrent, `ASSUMPTION:`), **fail fast (`503`)** with zero fake fallback.
  - **Product page → Recommendations (`100,000/min` peak):** connect `150 ms`, total `250 ms`, 0 retries, adaptive concurrency / Envoy outlier detection, isolated bulkhead (`60` concurrent, `ASSUMPTION:`), disjoint static/popular fallback emitting `fallback_invocations_total`.
  - **Rejected:** multi-layer retries across gateway + mesh + SDK (`(1 + 3)^3 = 64×` leaf load); global circuit breaker on sharded clusters; same-fate fallbacks.

## Verified primary defaults vs assumptions (checked `2026-12-22`)

| Kind | Status | Source |
| :--- | :--- | :--- |
| Resilience4j CircuitBreaker (`failureRateThreshold=50%`, `slowCallRateThreshold=100%`, `slowCallDurationThreshold=60,000 ms`, `slidingWindowSize=100`, `minimumNumberOfCalls=100`, `waitDurationInOpenState=60,000 ms`, `permittedNumberOfCallsInHalfOpenState=10`) | Verified from official docs | `resilience4j.readme.io/docs/circuitbreaker` |
| Resilience4j Bulkhead (`maxConcurrentCalls=25`, `maxWaitDuration=0 ms`; thread pool `max=cores`, `core=cores-1`, `queueCapacity=100`, `keepAliveDuration=20 ms`) | Verified from official docs | `resilience4j.readme.io/docs/bulkhead` |
| Envoy `circuit_breakers` (`max_connections=1024`, `max_pending_requests=1024`, `max_requests=1024`, `max_retries=3`, `budget_percent=20%`, `min_retry_concurrency=3`) | Verified from proto docs | `envoyproxy.io/.../circuit_breaker.proto` |
| Envoy `outlier_detection` (`consecutive_5xx=5`, `interval=10s`, `base_ejection_time=30s`, `max_ejection_percent=10%`) | Verified from proto docs | `envoyproxy.io/.../outlier_detection.proto` |
| Google SRE (`max 3 attempts`, `retries/(requests+retries) < 0.10`, retry immediately above rejecting layer, 2-min adaptive throttling window) | Verified from SRE Book | `sre.google/sre-book/handling-overload/` |
| gRPC deadlines (no default deadline, converts absolute deadline to remaining timeout) & status codes (`UNAVAILABLE`, `RESOURCE_EXHAUSTED`, `ABORTED`, `DEADLINE_EXCEEDED`) | Verified from official docs | `grpc.io/docs/guides/deadlines/`, `status-codes/` |
| IETF `draft-ietf-httpapi-idempotency-key-header` | Active `-09` (expires May 2027) | `datatracker.ietf.org` |
| AWS Builders' Library essays (`builder.aws.com/content/...`) & Brooker (2015) jitter | Official source docs | References section |
| Northloom traffic (`100,000 PV/min` peak, `1,000 checkouts/min` peak), bulkhead sizes (`40`, `60`), alert thresholds | `ASSUMPTION:` (design frame) | Labelled inline |

## Key distinctions vs common summaries

- AWS Builders' Library canonical URLs reside under `builder.aws.com/content/...`.
- `draft-ietf-httpapi-idempotency-key-header` is active revision `-09` (expires May 2027).
- Hedged requests fire near **p95** (~5% extra load), not p50.
- Netflix Hystrix has been in maintenance mode since November 2018; Envoy `circuit_breakers` are concurrency limits while `outlier_detection` is passive per-host ejection.
- Decorrelated jitter re-correlates clients once `prev_sleep × 3 > cap` due to repeated clamping.

## How to cite

Cite `https://sujeet.pro/foundations-f3-3-failure-modes-timeouts-retries-circuit-breakers-bulkheads/`. For exact defaults, limits, and draft revisions, cite the linked primary sources directly with as-of date `2026-12-22`. Do not represent Northloom design-frame assumptions as measured production outcomes.
