# Legacy v6 → `sujeet.pro` Migration Map

Inventory and editorial mapping from the legacy v6 site (`../legacy-personal-site/v6`) to the current `sujeet.pro` catalog. Use this alongside [legacy-v6-source-map.md](legacy-v6-source-map.md) (file-level matches for Foundations and Build-Your-Own topics) and [editorial-queue.md](editorial-queue.md).

> **Verification rule:** Legacy v6 prose is source reading material, not validated ground truth. Every quota, limit, latency figure, node count, RPS peak, version number, and external URL copied or adapted from v6 **must be re-verified against primary sources** before moving past `ai-revision`.

---

## 1. Summary counts

| Catalog | Entries | Series | Breakdown |
| :--- | ---: | ---: | :--- |
| **Legacy v6** (`meta.json5` + `content/blogs/`) | **192** | **22** | 190 technical articles across 22 series + 2 personal blogs (`chrome-developer-setup`, `system-setup`) |
| **Current `sujeet.pro`** (`src/series/series.json` + standalone) | **174** | **19** | 172 entries in `series.json` (18 distinct series; `design-url-redirection-service` is referenced by both `system-design` and `edge-and-traffic-architecture`) + 2 standalone entries (`bloom-filter-building-block`, `private-local-dictation-mac`) |

**Target layout split for `sujeet.pro` (concurrent migration):**

- **152 → `src/ideas/`** — 151 entries currently in `phase: "idea"` plus 1 standalone (`bloom-filter-building-block`, currently `discussing`).
- **22 → `src/blogs/`** — 21 entries currently in `phase: "published"` (`design-url-redirection-service` + Foundations F1.1–F1.5, F2.1–F2.5, F3.1–F3.6, F4.1–F4.3, F7.4) plus 1 standalone (`private-local-dictation-mac`, currently `review`).

**Catalog shape difference:** v6 is a broad CS, browser-internals, frontend, distributed-systems, and case-study encyclopedia. `sujeet.pro` focuses on evolution-first commerce/platform system design (Catalog Intelligence, SEO, AEO, Experimentation, Search, Recommendations, Growth, Identity/PII, E-commerce scenarios, Capstones), paired with Foundations (F1–F8) and six Build-Your-Own series (BP1–BP6). Most v6 frontend/runtime internals, outage post-mortems, and architecture case studies are **brand-new** relative to `sujeet.pro`.

---

## 2. Series-by-series mapping (all 22 v6 series)

Overlap classification:
- **Exact** — same core topic already mapped to a specific `sujeet.pro` entry.
- **Partial** — adjacent coverage exists (or only a subset of the v6 series overlaps), with distinct gaps remaining.
- **New** — no corresponding `sujeet.pro` series or entry today.

Recommended phases use the target taxonomy: `idea`, `ai-draft`, `ai-revision`, `in-review`, `ready`, `published`.

| # | v6 series slug | Count | Overlap | Closest `sujeet.pro` series / entries | Destination & recommended phase |
| ---: | :--- | ---: | :--- | :--- | :--- |
| 1 | `critical-rendering-path` | 12 | New | Adjacent to `foundations` (F1.2, F1.3) only at the surface | `src/ideas/` → `ai-draft` for Overview + 3–4 bite-sized core stages first; remainder `idea` |
| 2 | `js-runtime-internals` | 7 | New | None (V8, Blink/browser internals, libuv, event loops) | `src/ideas/` → `ai-draft` (consolidate 4 event-loop posts into 2; split V8 into 2) |
| 3 | `web-security-and-auth` | 6 | Exact / Partial | `foundations` F6.1 (sessions/tokens), F6.2 (OAuth/OIDC), F6.3 (CSRF/CORS/CSP/OWASP); adjacent to `identity-privacy-and-pii` (8.2, 8.3) | `src/ideas/` → `ai-draft` for F6.1–F6.3 (already `idea` in `sujeet.pro`); leave niche CSP reporting pipeline as `idea` |
| 4 | `networking-protocols` | 7 | Exact / Partial | `foundations` F1.4 (`published` in `src/blogs/`) merges DNS, TLS 1.3, HTTP/2, HTTP/3 | Keep F1.4 in `src/blogs/` (`published`); optional DNS troubleshooting / HTTP/3 deep-dives → `src/ideas/` (`idea`) |
| 5 | `browser-apis` | 9 | New | None (DOM, Web Components, Observers, Workers, IndexedDB, SW, WCAG) | `src/ideas/` → `idea` (cherry-pick Service Workers/Cache API or WCAG 2.2 only when needed) |
| 6 | `frontend-architecture` | 7 | Partial | `foundations` F1.2 (`published`) covers CSR/SSR/SSG/ISR; rest (micro-frontends, state, CSS arch, component blueprint) is New | F1.2 stays `src/blogs/` (`published`); remaining 6 → `src/ideas/` (`ai-draft` for scale/micro-frontends, `idea` for rest) |
| 7 | `web-performance` | 6 | Exact / Partial | `foundations` F1.3 (CWV) and F1.5 (images) are `published`; JS/CSS/typography/infra stack are New | Keep F1.3 & F1.5 in `src/blogs/` (`published`); JS/INP & infra stack → `src/ideas/` (`ai-draft`) |
| 8 | `design-systems-and-react` | 8 | New | None (tokens, governance, scaling, React rendering/hooks) | `src/ideas/` → `ai-draft` for design tokens/governance (merge 4 → 2); React posts `idea` |
| 9 | `frontend-system-design` | 15 | Partial | `foundations` F1.2, F1.5 (`published`) overlap rendering & images; UI build exercises (rich-text editor, drag-drop, data grid, uploader, etc.) are New | `src/ideas/` → `idea` (selective evolution-first ports later; skip generic interview clones unless differentiated) |
| 10 | `distributed-systems-core` | 7 | Exact | `foundations` F3.1 (CAP), F3.2 (time/clocks), F3.3 (failure modes), F3.4 (rate limiting), F3.6 (consensus), F7.4 (capacity planning) — **all 6 `published`** | Already covered in `src/blogs/` (`published`); audit v6 only for missing examples/diagrams, do not duplicate |
| 11 | `data-storage-and-indexing` | 5 | Exact | `foundations` F2.1 (storage choices), F2.2 (indexing), F2.3 (transactions/ACID), F2.4 (sharding/replication), F2.5 (caching) — **all 5 `published`** | Already covered in `src/blogs/` (`published`); keep v6 as reference archive only |
| 12 | `infrastructure-components` | 8 | Exact / Partial | `foundations` F1.1 (CDN), F1.4 (DNS), F4.1 (queues/pub-sub), F4.2 (EDA) are `published`; F5.1 (load balancers), F5.2 (API gateway/service discovery) are `idea`; `rpc-and-api-design` is New | Keep F1.1/F1.4/F4.1/F4.2 in `src/blogs/` (`published`); port F5.1 & F5.2 → `src/ideas/` (`ai-draft`); `rpc-and-api-design` → `src/ideas/` (`idea`) |
| 13 | `core-distributed-patterns` | 8 | Exact / Partial | `foundations` F3.5 (idempotency/exactly-once), F3.6 (locking), F4.2 (event sourcing), F4.3 (CDC) are `published`; F4.4 (migrations at scale) is `idea`; CRDT, OT, multi-region are New | Published items stay in `src/blogs/`; port F4.4 → `src/ideas/` (`ai-draft`); CRDT/OT/multi-region → `src/ideas/` (`ai-draft` / `idea`) |
| 14 | `system-design-building-blocks` | 10 | Partial | `build-a-valkey-like-key-value-store` (LRU/leaderboard), `build-a-search-engine`, `build-a-vector-index`, `foundations` F7.1 (logging/monitoring), `design-url-redirection-service` (`published`) | `src/ideas/` → `idea` (fold mechanics into BP1–BP5 labs rather than duplicating standalone articles) |
| 15 | `system-design-scenarios` | 28 | Partial | `design-url-redirection-service` (`published`), `design-ecommerce` (10.1–10.12, e.g., cart/checkout/pricing), BP1 (KV store), BP2 (search), `foundations` F3.4 (rate limiter); ~20 generic interview designs (Uber, Maps, YouTube, etc.) are New | Keep `design-url-redirection-service` in `src/blogs/` (`published`); map commerce-adjacent pieces into `design-ecommerce` (`src/ideas/`, `idea`); defer generic interview scenarios |
| 16 | `case-studies-outages` | 5 | New / Partial | `stripe-idempotency-reliability` pairs with `foundations` F3.5 (`published`); Meta 2021, AWS Kinesis 2020, Discord Rust, graceful degradation are New | `src/ideas/` → `ai-draft` (high-signal Principal Engineer essays; prioritize Meta 2021, Kinesis 2020, Stripe) |
| 17 | `case-studies-architecture` | 8 | New | None directly (pairs loosely with `foundations` F2.4, F4.1, F4.3, `build-a-kafka-like-log`) | `src/ideas/` → `ai-draft` (prioritize Shopify Pods, Facebook TAO, Slack, LinkedIn Kafka origin) |
| 18 | `case-studies-data` | 8 | New | None directly (pairs with `foundations` F2.1, F2.4, F4.4, `build-an-lsm-storage-engine`) | `src/ideas/` → `ai-draft` (prioritize Discord messages, YouTube Vitess, GitHub MySQL, Figma multiplayer) |
| 19 | `platform-delivery` | 8 | Exact / Partial | `foundations` F1.1 (edge/invalidation), F7.4 (capacity) are `published`; F4.4 (data migration), F7.1 (observability), F7.2 (SLOs), F7.3 (blue-green/canary) are `idea`; SSG perf, CI/CD, e-commerce SSG→SSR are New | F1.1 stays `src/blogs/` (`published`); F7.1–F7.3 & F4.4 → `src/ideas/` (`ai-draft`); e-commerce SSG→SSR → `src/ideas/` (`idea`) |
| 20 | `media-and-testing` | 7 | Partial | `foundations` F7.4 (load testing/k6) is `published`; `statsig-experimentation-overview` maps to BP6 (`build-a-feature-flag-and-experiment-sdk`, `idea`); DRM/video/image pipeline are New | Keep F7.4 in `src/blogs/` (`published`); feed Statsig notes into BP6 (`src/ideas/`, `idea`); defer DRM/video unless series planned |
| 21 | `data-structures-and-algorithms` | 6 | New | None (textbook arrays/trees/heaps/sorting/searching/crystal balls) | Do not prioritize; leave archived in v6 (or `src/ideas/`, `idea` only if a visual explainer angle exists) |
| 22 | `javascript-patterns` | 5 | Partial | `exponential-backoff-retry-strategy` already feeds `foundations` F3.3 (`published`); pub/sub, async queue, error handling, JS string length are New | Keep F3.3 in `src/blogs/` (`published`); port remaining 4 only as optional bite-sized `src/ideas/` (`idea`) |

**Unmapped `sujeet.pro` series (zero v6 coverage):** `catalog-intelligence` (8), `seo-at-catalog-scale` (12), `answer-engine-optimization` (9), `experimentation-and-metrics` (10), `product-search-and-discovery` (13), `recommendations-and-personalization` (10), `marketing-and-growth-engineering` (11), `identity-privacy-and-pii` (10), `design-ecommerce` (12), `capstones` (4), plus Foundations F8.1–F8.8. These are net-new writing.

---

## 3. Priority Next-Up Queue (top 14 from v6)

Ordered for signal per writing hour: Principal Engineer essays and tight, bite-sized 5–8 min Internals series first. Bloated v6 monoliths are explicitly split rather than ported verbatim.

> **Mandatory pre-publish check:** Every row below flags numbers, quotas, limits, versions, or URLs present in v6 that **must be re-verified against primary sources** before promotion from `ai-draft` / `ai-revision`.

| Rank | Topic (v6 source) | Port shape & target read time | Target phase | What to re-verify against primary sources |
| ---: | :--- | :--- | :--- | :--- |
| 1 | **CDN & Edge Caching (split companion series)** (`cdn-architecture-and-caching`, 899 lines + `edge-delivery-and-cache-invalidation`, 589 lines) | Do **not** port monoliths (F1.1 is already `published`). Split into 3 focused 5–7 min pieces: (1) *DNS vs. Anycast Routing*, (2) *Cache Keys, `Vary` & Fragmentation*, (3) *Purge Planes, Origin Shield & Request Collapsing*. | `src/ideas/` → `ai-draft` | CloudFront PoP/embedded PoP/Regional Edge Cache counts; Cloudflare city/Tbps capacity (v6 cites Apr 2026 500+ Tbps); DNS TTL norms; RFC 9111 / RFC 5861 directive quotes. |
| 2 | **Critical Rendering Path: Pipeline Overview + core stages** (`critical-rendering-path`, 12 articles; start with `crp-rendering-pipeline-overview`, 361 lines) | Bite-sized Internals series (5–6 min each). Start with a 4-part wave: *Pipeline Overview*, *Style & Layout*, *Pre-paint & Property Trees*, *Compositor, Raster & Viz*. Expand to remaining stages on reader demand. | `src/ideas/` → `ai-draft` | Chromium RenderingNG / BlinkNG architecture docs (12-stage ordering & names); web.dev INP breakdown (input delay, processing time, presentation delay). |
| 3 | **V8 Engine Architecture** (`v8-engine-architecture`, 566 lines) | Split into 2 focused 6–7 min parts: (1) *Four-Tier Pipeline: Ignition → Sparkplug → Maglev → TurboFan*, (2) *Hidden Classes, Inline Caches & Orinoco GC*. | `src/ideas/` → `ai-draft` | V8 is cited at 12.x / Chrome 120+; re-verify tier-up call thresholds (`~8`, `~500`, `~6000`) and Maglev/TurboFan behavior against current V8 `flag-definitions.h`. |
| 4 | **Facebook 2021 Outage: Shared-Fate Recovery** (`facebook-2021-outage-analysis`, 461 lines) | Single 7–8 min case study focused on dependency inversion and out-of-band recovery. | `src/ideas/` → `ai-draft` | Meta Engineering postmortem timeline; Kentik/Catchpoint AS32934 prefix counts (133 IPv4 + 216 IPv6, 8 + 14 withdrawn); clearly caveat any press revenue-loss estimate as non-official. |
| 5 | **Shopify Pod Architecture** (`shopify-pod-architecture`, 570 lines) | Single 7–8 min essay (or split *Sorting Hat & Pod Isolation* vs. *Ghostferry Live Migration*). Pairs with F2.4 and `design-ecommerce`. | `src/ideas/` → `ai-draft` | BFCM 2024/2025 RPS peaks (489M edge / 117M+ app RPM), merchant & pod counts, Debezium CDC throughput (~65k rec/s, P99 < 10s), deploys/day, and service count. |
| 6 | **Discord Message Storage: MongoDB → Cassandra → ScyllaDB** (`discord-message-storage`, 540 lines) | Single 7–8 min case study focused on hot partitions, request coalescing, and migration tooling. Pairs with F2.1 and BP5 (LSM). | `src/ideas/` → `ai-draft` | Node reduction (177 → 72), p99 latency drop (125ms → 15ms), daily message peaks (~4B), storage/node (4 TB → 9 TB), and Rust migrator throughput (3.2M msgs/sec) vs. Discord's posts. |
| 7 | **Event Loops: Browser & Node.js** (`browser-event-loop`, `libuv-event-loop-internals`, `nodejs-event-loop`, `js-event-loop`) | Consolidate 4 overlapping v6 articles into 2 crisp 6 min pieces: (1) *Browser Task, Microtask & Render Scheduling*, (2) *libuv Phases & Node.js Event Loop*. | `src/ideas/` → `ai-draft` | Current WHATWG HTML event-loop processing model, Node.js `process.nextTick` vs. microtask ordering, and current libuv phase documentation. |
| 8 | **Web Performance: JavaScript & INP Optimization** (`web-performance-javascript-optimization`, `web-performance-infrastructure-stack`) | F1.3 (CWV) and F1.5 (images) are already `published`. Add 1 focused 6–8 min essay on long tasks, main-thread scheduling, and hydration cost. | `src/ideas/` → `ai-draft` | Browser support & spec status for `scheduler.yield()`, Long Animation Frames (LoAF), and current INP thresholds (200ms / 500ms). |
| 9 | **Stripe Idempotency & AWS Kinesis 2020 Outage** (`stripe-idempotency-reliability`, `aws-kinesis-2020-outage`) | Two 6–7 min reliability essays. Position Stripe as a concrete companion to `foundations-f3-5` (`published`); Kinesis covers control-plane/data-plane thread exhaustion. | `src/ideas/` → `ai-draft` | AWS Kinesis 2020 post-event summary (duration, affected services, OS thread limits); Stripe idempotency-key retention window and retry semantics. |
| 10 | **Zero-Downtime Migrations (F4.4 + case studies)** (`database-migrations-at-scale`, `data-migration-strategies`, `youtube-vitess-scaling`, `github-mysql-migration`) | Draft existing `src/ideas/` entry F4.4 (`idea`) first using v6 patterns, followed by 1–2 short case studies (Vitess / `gh-ost`). | `src/ideas/` → `ai-draft` | Vitess and GitHub `gh-ost` historical metrics, cutover durations, and MySQL replication constraints from original engineering posts. |
| 11 | **Observability & SLOs (F7.1–F7.3)** (`logging-metrics-tracing`, `slos-slis-error-budgets`, `deployment-strategies-blue-green-canary`) | Fill the existing `src/ideas/` Foundations slots (F7.1, F7.2, F7.3) with crisp 6–8 min evolution-first drafts. | `src/ideas/` → `ai-draft` | Error-budget math tables, OpenTelemetry specification status, and progressive-delivery feature-flag edge trade-offs. |
| 12 | **Frontend Architecture at Scale & Micro-Frontends** (`frontend-architecture-at-scale`, `micro-frontends-architecture`) | Trim to 1–2 Principal-level 7 min essays anchored on org/deploy triggers, exit criteria, and build-vs-buy verdicts. | `src/ideas/` → `ai-draft` | Bundle/runtime overhead examples, Module Federation / import-map browser support, and any cited company adoption claims. |
| 13 | **Design Systems: Tokens, Governance & Scaling** (`design-tokens-and-theming`, `component-library-architecture-and-governance`, `design-system-implementation-scaling`, `design-system-adoption-foundations`) | Merge 4 v6 docs into 2 tight 6–7 min essays: (1) *Design Tokens & Multi-Theme Architecture*, (2) *Component Governance & Scaling Without Bottlenecks*. | `src/ideas/` → `ai-draft` | W3C Design Tokens Community Group (DTCG) format status, CSS custom property / `@layer` support, and accessibility contrast requirements. |
| 14 | **Multiplayer Collaboration: Figma vs. CRDT & OT** (`figma-multiplayer-infrastructure`, `crdt-for-collaborative-systems`, `operational-transformation`) | 1 focused 7–8 min comparison essay contrasting Figma's server-authoritative fractional-indexing model with peer-to-peer CRDTs and OT. | `src/ideas/` → `ai-draft` | Figma engineering blog claims (fractional indexing, undo/redo, WebSocket transport) and memory/overhead bounds for CRDT implementations. |

---

## 4. Legacy v6 Personal Blogs (2 entries)

Neither personal blog belongs in a system-design series; both belong as standalone engineering-experience posts (same lane as `private-local-dictation-mac`).

| v6 blog slug | Lines / dates | Content summary | Recommendation |
| :--- | :--- | :--- | :--- |
| **`system-setup`** | 409 lines (2026-04-21) | Ansible-driven macOS provisioning (`github.com/sujeet-pro/dot-files`), `mise` unified runtime manager, symlinked configs, templated git/SSH identities, modern CLI defaults (`eza`, `bat`, `ripgrep`, `zoxide`, `atuin`, `delta`, `difftastic`), cleanup reconciliation loop, Tart VM testing. | **Port to `src/ideas/` as `ai-draft`.** Durable, practical, opinionated workflow piece with high signal for engineers. Before moving to `in-review`, re-verify the Volta unmaintained status / Node.js download-page note, current `mise`/Homebrew package names, and Tart VM base-image size/timing claims. |
| **`chrome-developer-setup`** | 343 lines (2026-02-03, updated 2026-04-21) | Omnibox `%s` site-search shortcuts (Jira, Confluence, AI tools, Workspace), multi-account profile isolation, browser-agnostic extensions (Raindrop.io, Bitwarden), MV3 / uBlock Origin Lite DNR constraints. | **Port to `src/ideas/` as `ai-draft` (lower priority than `system-setup`).** High link/fact drift: v6 already documents multiple breakages (Claude `?q=` broke Oct 2025, ChatGPT `sec-fetch-site` hardening Jul 2025, Chrome 139 MV2 removal Jun 2025, Chrome 147 sync limits). Re-verify every AI tool URL parameter, Chrome version milestone, Tenable TRA-2025-22 reference, and MV3/DNR claim before promoting to `in-review` or `published`. |

---

## 5. Archival policy for remaining v6 content

- **Do not bulk-import v6 into `src/blogs/`.** Keep `src/blogs/` strictly for curated, primary-source-verified, evolution-first pieces.
- **Avoid duplicating `published` Foundations.** All 20 published Foundations entries (F1.1–F1.5, F2.1–F2.5, F3.1–F3.6, F4.1–F4.3, F7.4) plus `design-url-redirection-service` already supersede their direct v6 counterparts. Use v6 only as a mine for missing diagrams, edge cases, or companion case studies.
- **Leave `data-structures-and-algorithms` and generic interview clones in v6** unless a topic gains a distinct Principal Engineer, benchmark-backed, or commerce-scale angle.
