# Session 001 — decisions log (2026-11-23)

> **Superseded 2026-12-03 (v2 reframe, appended below).** The v1 design (vanity-URL service, S3 redirect objects, Fargate service, Bloom filter at L3, click attribution, multi-tenant engine) is replaced. Decisions and review items below are kept as history; the v2 section at the end is authoritative.


Covers the preview review (`prototypes/v1.html`, `prototypes/v2.html`), the research pass (plan §8 6.1, claims V1–V12) and the production build of this article through Stage 6.5.

## Preview feedback and owner picks

| # | Topic | Decision | Source of the decision |
| :--- | :--- | :--- | :--- |
| D1 | Stage layout (v2 variant pick) | **`hybrid`**: `stacked` base, promoted to `split` at ≥ 1200px via CSS, plus an **Expand** button that opens the figure in a full-viewport dialog (`figureExpand: true`). Only `stacked` and `split` CSS ship; `scrolly` and `stepper` are not built. | Owner, in their words: "a combination of split and stacked, depending on the size and ideally a button to enlarge the interactive element — or maybe a configuration. Ideally stacked so it's easier to read." Recorded in `sp.config.ts` `layout` and `docs/implementation-plan.md` §4.1. |
| D2 | Why `hybrid` over a single layout | Preview §7.3 trade-offs: `split` shrinks diagram sub-labels to ~8px in a ~470px column at L3–L5; `stacked` keeps diagrams legible and prints well but leaves whitespace on wide screens. `hybrid` reads like `stacked` by default and uses the width when it exists; Expand covers the small-figure case. The breakpoint is config, not code (`hybrid.wideMinPx`). | `docs/preview-guide.md` §7.3 |
| D3 | Quick Read label | UI copy says **"Summary"**, never "Principal Engineer Summary" or any label naming the audience's seniority. Applies to headings, aria-labels, OG text, LinkedIn copy, audio scripts and `llms.txt`. | `ai-guidelines/voice-and-quality.md`; `src/components/ui/QuickRead.astro` |
| D4 | Prototype numbers | Every preview number was treated as illustrative and replaced from primary sources; nothing was copied from v1/v2 into production data. | Plan §8 6.1 |
| D5 | Site-wide WIP banner | **Kept.** The "Work in progress" banner in `src/layouts/BaseLayout.astro` stays until the owner removes it; agents don't remove it. | Owner |

## Research-driven redesigns (6.1 → 6.8 → 6.2)

The research pass changed the design, not only the numbers. Each change below is reflected in `data/evolution.json` and cited on the page.

| Level | Preview design | Finding (primary source) | Production design |
| :--- | :--- | :--- | :--- |
| L0 | A static redirect map served by the CDN | CloudFront has no declarative redirect rules; S3 website routing rules stop at 50 per configuration; S3 website endpoints don't serve HTTPS; a CloudFront Function's code is capped at 10 KB | Zero-byte S3 objects with `x-amz-website-redirect-location` (always 301) behind CloudFront; Amplify Hosting or Cloudflare Bulk Redirects when 302s matter |
| L3 | Bloom filter at the edge | A 10M-slug filter at 1% FP ≈ 12 MB (9.585 bits/key, k = 7; Broder & Mitzenmacher §2.1). KVS allows a 1 KB value and a 5 MB store; CloudFront Functions allow 10 KB of code and 2 MB of memory (quotas re-confirmed against `cloudfront-limits.html`) | Filter runs in-process in the regional Fargate service in front of DynamoDB; the edge keeps the KVS hot set and caches 404s; Lambda@Edge listed as the alternative at $0.60 vs $0.10 per 1M requests with no KVS access |
| L4 | Firehose → S3 → Athena with an illustrative cost formula | Firehose bills each record rounded up to 5 KB, so a ~250 B click line bills at 20× its size | Aggregate before Firehose; the cost model shows the unaggregated worst case and says so; standard logs to S3 when minutes of delay are fine |
| L5 | Active-active Regions on global tables | DynamoDB global tables default to last-writer-wins, replicating "typically within a second or less" | One write Region per tenant; strong-consistency mode deferred until a tenant contract requires zero data loss |
| Lab | Ownership FTE (0.05 / 0.25 / 0.5 × $18k/month) and "~2–3× faster first drafts" (V12) | No primary source | Dropped from the cost model; the enterprise discount range (25–40%) stays, labelled ASSUMPTION |

Cost tiers are one per level (`l0`…`l5`, E7). Prices are `us-east-1` list as of 2026-11-23; volumes are labelled modelling assumptions.

## Audio

| # | Decision | Why |
| :--- | :--- | :--- |
| A1 | Loudness chain: `alimiter` (limit 0.2) before both `loudnorm` passes | Kokoro output has a ~20 dB peak-to-loudness ratio; without the limiter `loudnorm` falls back to dynamic mode and lands at −17.1 LUFS (fails −16 ± 1). With it, −16.3 LUFS. Plan §8 4.3. |
| A2 | Never `npm run audio -- --force` casually | Kokoro synthesis is not deterministic; the lock skip protects the committed MP3. |
| A3 | `audio/script.json` follows the evolution: ladder → L0–L1 → L2 → L3 → L4 → L5 → lab | Plan §8 6.4 amendment; chapters jump to `evolution-ladder`, `stage-l<n>` and the lab's `topology-simulator`. Spoken numbers and units are expanded in `spoken`; acronyms go through the lexicon. |
| A4 | `features.audio` stays `false` until the pipeline has produced `episode.mp3` + `chapters.json` | `ai-guidelines/workflows/article-media.md` |

## Social

- `social/linkedin.md` drafted (≤ 1,300 characters, one link, two hashtags); hook is the 200-object starting point, the surprising fact is that the 12 MB Bloom filter can't live in edge KV.
- `social/linkedin.json`: `drafted`, synced to article version 1. The owner posts manually.

## Open items

- Run `npm run visuals`, `npm run audio`, `npm run pdf` on the owner's machine, then flip `features.audio` / `features.pdf`.
- `tests/article.e2e.ts` (6.5) and hardened CI (6.7).
- Lab page prose still carries a `TODO(S6)` placeholder line under "Topology simulator".

## v2 reframe 2026-12-03

### Owner feedback

The article was framed as a URL shortener / vanity-URL service. The owner's correction: this is a redirection layer for an **existing site** (one source domain; path and optionally query params) that sits between the requester and the actual server (an SSR origin) and decides **before the origin parses the path**. Example: a retired PDP `/p/<product-name>` would otherwise be rendered by SSR and 404. Product wants a 30x to a similar collection, a **rewrite** (e.g. `/p/*` to `/pdp/*` with no client redirect), or a **410 Gone** instead of the SSR 404. Cover query-param support and its complexity (exact vs duck typing; forward/drop/allowlist/denylist), few defined patterns vs full regex, precedence, and everything a production service handles.

### Decisions

| # | Decision | Notes |
| :--- | :--- | :--- |
| V2-1 | Ladder L0-L5: middleware map, rules DB + compiler, edge evaluation (replace), pattern tier + query modes + rewrite, Bloom-filter long tail via Lambda@Edge, governance | Owner-approved ladder; slug unchanged |
| V2-2 | No regex; exact, longest prefix, segment patterns with named captures | ReDoS [OWASP], opaque edge compute limit, 10 KB code, testability; Akamai and Cloudflare gate or price regex |
| V2-3 | Query: per-rule match `ignore` (default), `exact`, `subset`; policy `forward-all` (default), `drop-all`, `allowlist`, `denylist`; target's params win; sorted signature key | Preserves utm/gclid attribution |
| V2-4 | L2 is `replace`: the SSR middleware is removed, not kept as fail-safe | Two evaluators for one rule language drift; fail-open to origin accepted (SSR 404 during a fault); S3 snapshot stays as audit/rollback/rebuild |
| V2-5 | Cost model is incremental to the site's own CloudFront/SSR bill; functions billed on **all** page requests | Generated responses are not cached, so the function runs on cache hits too |
| V2-6 | Bloom filter moves to L4 and is justified on latency and table shielding, not dollars | Modelled saving is ~$2.87/month; an SSR tombstone lookup is listed as the cheaper alternative |
| V2-7 | Claims not made: 410 faster than 404; origin 410 CloudFront caching | Google treats 4xx alike; 410 caching unverified |

### What changed

- Rewrote `article.json` (title "Designing a URL Redirection Service", version 2, updatedAt 2026-12-03), `data/*.json`, `pages/index.mdx` (product use cases, rule model, query and precedence detail, production checklist, status code cheat sheet, 45 numbered sources), `pages/interactive-lab.mdx` prose, `audio/script.json`, social files, `llms-notes.md`.
- Lab opens on L4 (Bloom-filter long tail).
- Tests updated for Bloom moving from L3 to L4 (see the session report).
- Binaries (diagrams, thumbnails, audio, PDF) are stale by design: run `npm run visuals`, `npm run audio`, `npm run pdf` locally.

### Superseded v1.1 review items

All v1.1 review items (the aborted pass: vanity-URL framing, Fargate/Valkey cost lines, click attribution at L4, multi-tenant L5) are superseded by the v2 design above.

## v2.1 review fixes (2026-12-03)

Adversarial review of v2 found two blockers and 28 smaller items. Applied to `evolution.json`, `topology.json`, `cost-models.json`, `index.mdx`, `interactive-lab.mdx`, `audio/script.json`, `llms-notes.md`, `social/linkedin.md`, `article.json` quickRead. `phase: published`, version 2 unchanged; the owner deploys after review. Binaries (diagrams, audio, PDF) are stale.

### Blockers

| # | Finding | Resolution |
| :--- | :--- | :--- |
| B1 | Edge viewer-request runs before tail origin-request, so an edge pattern could shadow a tail key | Compiler invariant "no edge rule may shadow a tail key": matching tail keys are promoted to KVS as exact entries, or the pattern is demoted to the tail tier; edge rewrites stamp `x-redirect-original-uri`. New "pattern ∩ tail key" check (table in index.mdx) |
| B2 | Lambda@Edge "fails open" was wrong for platform faults | Platform faults surface as CloudFront 5xx; code fails open only on caught errors. Lambda@Edge attached only to a dedicated tail-namespace behaviour; alarm on error and throttle graphs; sized against 1,000 concurrent executions per Region, 10 RPS per instance, 10,000 RPS per Region |

### Should-fix and nits

| # | Change |
| :--- | :--- |
| 3 | Bloom filter versioned per publish; warm containers re-check a version object every 60 s (assumed); absent is not final until reload; bundling with the function costs a distribution update (up to 15 min replication) |
| 4 | Tail responses cached: invalidate changed tail paths (first 1,000 free, $0.005 each, 150 paths/s) + short s-maxage (300 s, assumed); new $10.00 line at L4 |
| 5 | Compiler-written versioned serving table for Lambda@Edge reads (new `tailtbl` node); authoring DB never serves |
| 6 | Query signature and prefix walk moved to L3; L2 = exact path keys only (prefixes expanded by the compiler); L2 reads 1.0 per request ($3.00), L3 5.3 ($15.90, max prefix depth 3 assumed) |
| 7 | Matched params consumed by default; `exact` compares after removing the attribution set; query tables updated; `keepMatched` in the type |
| 8 | Normalization table: dot segments, hex case, unreserved decode, %2F, double slashes, UTF-8; compiler and edge share one function |
| 9 | Methods: GET/HEAD by default, others pass through unless opted in, HEAD without body |
| 10 | One function per event type per behaviour: host canonicalization and cache-key normalization share the 10 KB / compute budget (L2 key point, exit criterion, checklist) |
| 11 | Non-atomic UpdateKeys: ordered writes; pointer-key variant needs ~2x headroom and +1 read/request ($3.00 per 100M), not adopted; rollback time to be measured |
| 12 | Staged rollout bullet at L2: TestFunction, DEVELOPMENT to LIVE, continuous deployment |
| 13 | L5 pipeline options: CloudWatch Logs from the function (~$0.84), provisioned Kinesis (~$10.95 + $0.014/M PUT units), on-demand ($29.20 floor). Verdict changed: function logs + standard logs/Athena chosen; Kinesis only for alerting or request-level joins. Tier total drops |
| 14 | Rewrite: cache key = rewritten URI; origin switch not in cache key, invalidate; destination page emits rel=canonical |
| 15 | Cache-policy claim reworded: 10 query strings per cache policy (adjustable) [21]; Lambda@Edge origin-request sees the query only with All forwarded [46]; tail rules are path-only with drop-all |
| 16-17 | Bloom wording ("~99% of the misses that are not tail URLs, at 1% FP"); L2 reads wording |
| 18 | Figures: `rulesdb to compiler` labelled "rules"; tail edges (`compiler to tailtbl`, `lae to tailtbl`) exist only at L4; shorter edge labels. Not rendered in this pass |
| 19 | CostModelCalculator: cents below $100, sub-label "page requests / month (modelled)"; e2e helper, `labels.ts` and `synthesize.ts` formatters aligned |
| 20 | Far-Region p95 added to the Global Tables defer item; Lambda@Edge duration recomputed (7.28 ms average incl. cross-Region reads) |
| 21-30 | Citations ([27], [10], nginx location [16], [36]); prefix depth; pass-through outcome; Google parameter warning vs forward-all; "cost section"; DynamoDB eventually consistent GetItem 0.5 RRU; 180 B KVS entry vs ~0.5 KB DynamoDB item reconciled; cost band left as is (component thresholds are fixed in `costBand()`: every level is band 1 of 4) |
| coordinator | Raw "ASSUMPTION:" removed from reader-facing evolution.json text (now "(assumed ...)"); the literal prefix stays only in cost-models.json |

### New totals (list, per month)

L0 $0.00 · L1 $0.01 · L2 $13.21 (was $14.11) · L3 $26.11 (was $23.11) · L4 $53.33 (was $39.21) · L5 $54.47 (was $68.78).

### New sources

CloudFront edge-function restrictions (46), Lambda@Edge test/debug (47), edge function logs (48), DynamoDB read operations (49), CloudFront Functions test (50), continuous deployment (51), CloudWatch pricing (52), S3 pricing (53); nginx `location` replaces `map` at [16]. Not verified: S3 storage price, CloudWatch Logs us-east-1 rate (pricing-page examples only), viewer-facing result of a CloudFront Function over its compute limit, whether a viewer-request header reaches the origin-request trigger.
