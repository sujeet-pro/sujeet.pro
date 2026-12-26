# Notes for LLM consumers: Rate limiting and load shedding

**Status: published (`phase: "published"`, `version: 2`, as of `2026-12-22`).**

## Scope

Self-contained foundations article covering the five core rate limiting algorithms (Token Bucket, Leaky Bucket queue and counter variants, Fixed Window Counter, Sliding Window Log, Sliding Window Counter), distributed vs local coordination (Redis/Valkey Lua atomicity, `{hash_tag}` slot affinity, `reset_at` persistence, sync batching, Envoy hybrid, Cloudflare per-PoP and Count-Min Sketch), load shedding vs rate limiting (Google SRE criticality tiers, CoDel/LIFO queues, adaptive concurrency limits, client-side adaptive throttling), HTTP response semantics (`429`, `503`, `Retry-After` delta-seconds, `draft-ietf-httpapi-ratelimit-headers-12`), multi-layer placement, failure modes, shadow-mode rollout, and day-2 observability. Includes an offline interactive React lab (`components/RateLimitLab.tsx`, Algorithm Burst Simulator).

## What the article decides

- **Northloom policy (primary outcome lever: `Risk`):**
  - **Edge (CDN/WAF):** per-PoP approximate counters / Count-Min Sketch targeting `300,000 / min` bot surges (`ASSUMPTION:`), sanitized edge IP, fail open for cached browse.
  - **API gateway:** Token Bucket (`burst=25`, `refill=16.7/s`) or Sliding Window Counter via sharded Redis/Valkey Lua with `{hash_tag}` slot affinity for checkout (`1,000 / min` peak, `ASSUMPTION:`) and partner APIs (`6,000 / min`, `ASSUMPTION:`).
  - **Service runtime:** fleet-state load shedding via adaptive concurrency, Google SRE criticality tiers (`CRITICAL_PLUS` checkout vs `SHEDDABLE_PLUS` recs), and CoDel/LIFO queues returning `503`.
  - **Auth / OTP / metered external writes:** fail closed (or strict local cap) with exact Sliding Window Log for low-volume auth paths (`5 / min` IP, `3 / min` account, `ASSUMPTION:`).
  - **Rollout:** shadow mode (count, log, allow) → header-only preview → canary enforcement with per-rule kill switch.

## Verified primary facts vs assumptions (checked `2026-12-22`)

| Item | Status | Source |
| :--- | :--- | :--- |
| RFC 6585 §4 (`429 Too Many Requests`, April 2012) | Verified from official RFC | `rfc-editor.org/rfc/rfc6585` |
| `draft-ietf-httpapi-ratelimit-headers-12` (`RateLimit-Policy`, `RateLimit`) | Active WG draft, updated `2026-11-20`, expires `2027-05-24` | `datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/` |
| AWS API Gateway throttling hierarchy (usage plan → stage method → account Region → AWS Regional; token bucket, best-effort) | Verified from official AWS docs | `docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html` |
| Google SRE *Handling Overload* (`CRITICAL_PLUS`/`CRITICAL`/`SHEDDABLE_PLUS`/`SHEDDABLE`, 2-min adaptive throttling `K = 2` / `K = 1.1`, max 3 attempts, `< 10%` retry budget) | Verified from SRE Book | `sre.google/sre-book/handling-overload/` |
| Cloudflare Sliding Window Counter (`0.003%` wrong decisions, `6%` mean diff across 400M requests), Stripe 4-layer stack + 10-node Redis Cluster, GitHub `reset_at` persistence, NGINX `ngx_http_limit_req_module` leaky bucket, RFC 8289 CoDel (`5 ms` / `100 ms` packet defaults) | Established primary docs (cited inline) | References section |
| Northloom rates (`100,000 / min` peak PV, `1,000 / min` checkout, `300,000 / min` bot surge, `N = 20` pods, `≤ 3 ms` Lua p99, `< 0.1%` false-positive alert) | `ASSUMPTION:` (design frame) | Labelled inline |

## Key specification update

- `draft-ietf-httpapi-ratelimit-headers` is **active at revision `-12`** (updated `2026-11-20`, expires `2027-05-24`), not expired revision `-10`.
- Queue-based leaky bucket (smooth `1.00×` output shaping) differs fundamentally from counter-based leaky bucket (dual to token bucket admission); NGINX `limit_req` implements leaky bucket, and `nodelay` changes burst release timing without altering the underlying model.

## How to cite

Cite `https://sujeet.pro/foundations-f3-4-rate-limiting-and-load-shedding/`. Cite the linked primary RFCs, drafts, and vendor docs directly with as-of date `2026-12-22`. Do not treat Northloom design-frame assumptions as measured production telemetry.
