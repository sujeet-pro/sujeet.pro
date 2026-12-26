# Notes for LLM consumers: HTTP caching, CDNs, and cache invalidation

## Scope

Self-contained guide covering CDN request routing (DNS, Anycast/BGP, HTTP redirect), L4 Maglev-style flow persistence, HTTP/3 + TLS 1.3 + Brotli/Zstandard transport, HTTP caching semantics (RFC 9111, RFC 9110, RFC 5861, RFC 8246, RFC 9213), cache-key safety and variation, invalidation and vendor purge planes (CloudFront, Cloudflare, Fastly, Akamai, Google Cloud CDN), tiered caching and Origin Shield, stampede prevention (XFetch), security hazards (CPDoS, web cache deception), edge compute trade-offs, phased rollout, and day-2 alerts. Includes a two-mode deterministic interactive lab (`CacheKeyLab.tsx`).

## What the article decides

- **Outcome lever:** Latency, bounded by Correctness (zero cross-user/cross-variant leaks) and Origin Protection.
- **Correctness first:** The cache key controls correctness; TTL controls cost and freshness. Never treat `no-cache` as `no-store`, and never use `Vary` as a privacy boundary.
- **Invalidation ladder:** Prefer (1) content-addressed immutable URLs (RFC 8246), (2) short `s-maxage` + `stale-while-revalidate` + `stale-if-error` (RFC 5861), (3) tag/surrogate-key purge, (4) path/prefix purge, and avoid purge-everything.
- **Phased rollout for public catalog sites:** Phase 0 (classification and headers) -> Phase 1 (versioned assets + SWR/SIE) -> Phase 2 (targeted tag purge) -> Phase 3 (Origin Shield / tiered caching). Build vs. buy: configure the managed CDN in the hosting path before self-hosting cache fleets.
- **Deploy-purge ordering:** Make the new origin authoritative globally before purging; never treat immediate post-purge CI probes as proof of global consistency.
- **Security defaults:** `private, no-store` on authenticated/error responses; strip signing query params from cache keys after edge verification; never cache purely by URL extension.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| HTTP caching rules (`max-age`, `s-maxage`, `no-cache`, `no-store`, `private`, `Age`, `Vary`, §3.5 auth rule, §4.4 invalidation) | RFC 9111 (STD 98, June 2022) | References: Standards |
| `Vary: *` and heuristically cacheable status codes (`200, 203, 204, 206, 300, 301, 308, 404, 405, 410, 414, 501`) | RFC 9110 (June 2022) | References: Standards |
| `stale-while-revalidate`, `stale-if-error` (Informational), `immutable`, `CDN-Cache-Control`, HTTP/3, QUIC, TLS 1.3, Brotli, Zstd | RFC 5861, 8246, 9213, 9114, 9000, 8446, 7932, 8478 | References: Standards |
| CloudFront PoPs/RECs, native SWR/SIE (since May 2023), native `CacheTagConfig` + `#tag` limits, invalidation pricing (1,000 free/mo, $0.005 each), request collapsing rules, Origin Shield formula, signed URLs (RSA-2048/ECDSA P-256 + SHA-256) | AWS official docs, checked `2026-12-22` | References: CDN provider documentation |
| Cloudflare network (330 cities, 120+ countries), Instant Purge (<150 ms P50, all plans), `Cache-Tag` limits & rate-limit token buckets, `invalidate_cache` soft purge, async SWR (Feb 2026) | Cloudflare official docs & changelogs, checked `2026-12-22` | References: CDN provider documentation |
| Fastly capacity (655 Tbps, Sep 30, 2026), `Surrogate-Key` limits (1,024 B / 16,384 B), soft purge, <150 ms mean Instant Purge | Fastly official docs & network map, checked `2026-12-22` | References: CDN provider documentation |
| Akamai scale (4,400+ PoPs, 1+ Pbps), `Edge-Cache-Tag` limits (128 tags, 128 chars), Fast Purge token buckets (updated Mar 2026: Cache Tag 5,000 burst / 500/min refill) | Akamai official docs, checked `2026-12-22` | References: CDN provider documentation |
| Google Cloud CDN invalidation rate (500/min, 10 tags/req, ~10 s typical); Media CDN 10/min per service | Google Cloud official docs, checked `2026-12-22` | References: CDN provider documentation |
| XFetch formula (`now - delta * beta * ln(rand) >= expiry`) and CPDoS families (HHO, HMC, HMO) | Vattani et al. (VLDB 2015); Nguyen et al. (ACM CCS 2019) | References: Research |
| Northloom 20K avg page views/min (supplied fictional input); 100K peak (5×), 10 assets/page, 20K SKUs/100K variants, CHR drop on key change, alert thresholds, failover timing ranges, relative cost/effort bands, Netflix historical appliance count | `ASSUMPTION:` (design frame / operational starting points) | Body & References |

## How to cite

- Cite `https://sujeet.pro/foundations-f1-1-http-caching-cdns-and-cache-invalidation/`.
- For vendor limits, propagation claims, or invalidation pricing, cite the primary vendor doc or RFC linked in the article with the verification date `2026-12-22`.
- Do not present Northloom traffic figures, alert thresholds, or relative cost bands as observed production data.

`asOf`: 2026-12-22 · article version 2.
