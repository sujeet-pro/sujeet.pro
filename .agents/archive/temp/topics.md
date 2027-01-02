# Interactive engineering series: topic plan

Dec 21, 2026 · @Sujeet Jaiswal

## TL;DR

The plan is a foundations track of about 35 base-knowledge posts plus 11 series of roughly 110 articles, split into three tracks: **business verticals** (what an e-commerce org must solve), **building blocks** (build the components yourself), and **design e-commerce** (system design scenarios with your own catalog as the running example).

The purpose is positioning: each article reads as a case study of a problem solved, with a measured outcome on revenue, cost, latency, risk, or velocity, so staff and principal peers see earned e-commerce expertise.

- Every article starts from a problem a principal engineer is handed, not from a definition. It ends with a working POC and the metric that proves it worked.
- One fictional company runs through every article: Northloom, a fictional DTC apparel and home brand, designed for 50M MAU and 20K page views per minute, with about 20k SKUs. Every article uses the same design baseline (below) so articles can reference each other.
- Every solution is delivered in phases and costed: Phase 1 ships working functionality in weeks so adoption starts, later phases expand and onboard more teams, and every phase carries a list-price cost band.
- Your 190 existing articles become the “deep dive” layer. New articles link to them for fundamentals (DNS, caching, auth, rendering) and spend their own words on the applied problem.
- One recommendation that differs from your suggested order: start with **Catalog intelligence** (AI attribute extraction and content generation). SEO, AEO, search, and recommendations all consume its output, so writing it first makes every later article shorter and more concrete.
- The second change: write the first 3 articles of **Experimentation and metrics** early. Every SEO, search, and recommendation article needs to say how you would prove it worked.

## Design baseline: scale and units

Every solution is designed for **50M MAU and 20K page views per minute**, and every metric is stated per minute, because CloudWatch and Datadog report at one-minute granularity.

| Quantity | Design value | Basis |
| --- | --- | --- |
| Monthly active users | 50M | Owner baseline |
| Page views, average | 20K/min (about 333/s) | Owner baseline. Cross-check: 50M MAU × 3 visits × 6 pages is about 900M views a month, or about 21K/min |
| Page views, peak | 100K/min | ASSUMPTION: 5x average for launches, drops, and Black Friday |
| Backend requests per page view | 10 to 30 | ASSUMPTION: API, search, recommendation, pricing, and inventory calls per page |
| Backend requests, average | 200K to 600K/min | Derived from the two rows above |
| Backend requests, peak | 1M to 3M/min | Derived |
| Catalog | About 20k SKUs, about 100k variants | ASSUMPTION |

**Data rules.** Every claim is backed by data, but never by your employer’s production data and never by an invented metric.

| Allowed | Example | How it is marked |
| --- | --- | --- |
| Generic design numbers derived from the baseline | 20K page views/min × 10 to 30 calls is 200K to 600K backend requests/min | Shown with the arithmetic; assumptions labeled `ASSUMPTION:` |
| Public data with a citation | Vendor list prices, published limits, public engineering blogs, papers, public industry studies | Linked inline with an as-of date |
| Reproducible numbers from the northloom repo | A POC benchmark: p95 latency, recall, NDCG, cost per 1K requests | Linked to the `article/<slug>` tag and the benchmark script |

| Not allowed | Why |
| --- | --- |
| Any number from your employer’s systems, dashboards, or experiments | Belongs to the company |
| Invented outcome metrics (“conversion rose 3%”, “cut cost 40%”) | Cannot be verified; this audience discounts them on sight |
| Results attributed to a named real company without a public source | Unverifiable and a confidentiality risk |

Outcomes are described by direction and mechanism: which metric moved, which way, which guardrails held, and why.

## Principles and post structure

Each article is a self-contained interactive app that solves one bounded problem; a series is a set of problems that together solve a bigger one.

**Principles**

- **Problem first.** The opening is a ticket or a brief: “Organic sessions dropped after the PDP redesign. Find out why and fix it.”
- **Decisions, not definitions.** Each article names the options, the trade-offs, and the call you would make at 20k SKUs versus 2M SKUs.
- **AI as the default operator.** Anything that would need manual configuration per product (metadata, keywords, FAQs, synonyms, merchandising rules) is generated, evaluated, and only escalated to a human by exception.
- **Measured.** Every solution names its success metric, its guardrail metric, and how you would test it.
- **Runnable.** The POC runs in the browser where possible (in-browser search with an inverted index, embeddings via a WASM model, simulated traffic), so the reader experiments without setting up infrastructure.

**Vertical post structure**

| Section | What it holds | Interactive element |
| --- | --- | --- |
| TL;DR | The problem, the decision, the phase plan, the outcome direction, in five lines | None |
| Problem statement | The situation as it arrived (vague ask, conflicting stakeholders, unknowns), the clarifying questions, the real constraints they surfaced at the design baseline, what “done” means | Toggle traffic between average and peak to see which constraints bind |
| Base knowledge | What the reader needs, in at most three bullets, each linking a foundations post | None |
| Candidate solutions | 2 to 4 real options, each as Definition, Mechanism, Trade-offs, Real-world, with cost and time to first value | Side-by-side simulator: same inputs, each option’s latency, cost, and failure behavior |
| Why we picked one | The right-sized pick for the current state (not necessarily the ideal design), the decision matrix, the deciding constraint, what would have changed the call | Weight sliders on the decision matrix |
| Phased delivery and cost | Phase 1 slice that ships in weeks, later phases, what each phase defers, who adopts when, cost per phase, exit criteria to move on | Phase picker: scope, adopters, and monthly cost change per phase |
| How we implemented it | Architecture per phase, data flow, key code, scale breakpoints | Clickable topology with fault injection, per phase |
| Rollout and rollback | Flags, canary and shadow traffic, go/no-go metrics per minute, rollback trigger and procedure, data reversibility | Rollout timeline: step through, trip a rollback trigger |
| How the pick did | Direction of the outcome metric per phase, adoption, guardrails held, surprises, what we would do differently; no actual numbers | Before/after view of the mechanism, not the result |
| Failure modes and day 2 | What breaks in production, the alert, the runbook, the cost to run | “Break it” toggles |
| Appendix | Glossary, references, related posts | None |

**Reusable interactive primitives** worth building once and sharing across articles: a pipeline step-through, a before/after toggle, a parameter-slider simulator, an embedded code playground, a metrics calculator, and a “crawler view versus human view” page renderer.

**Phased delivery and cost: required in every vertical and design post**

No real team gets months to build one thing end to end. Every solution ships in phases: Phase 1 puts working functionality in front of real users within weeks so adoption can start, and each later phase expands scope, onboards more teams, and automates what was manual. The “best” design is the end state, not the first release.

| Phase | Goal | Typical shape | Must state |
| --- | --- | --- | --- |
| Phase 1: first value | Something works in production for one surface, category, or team | Configure or buy over build, manual fallbacks allowed, narrow scope, behind a flag | Scope, what is deliberately left out, the first adopter, cost per month at list price, the adoption signal that unlocks Phase 2 |
| Phase 2: expand and onboard | More coverage, more teams | Automate Phase 1’s manual steps, self-serve tooling, docs, onboarding path | New adopters and how they onboard, cost at the new scale, what is still deferred |
| Phase 3: scale and optimize | Full design baseline, lower unit cost | Platformize, replace bought parts only where cost or control justify it | Unit cost (per 1K page views, per SKU, per 1K requests), the build-vs-buy revisit, ownership model |

Cost rules: every option and every phase shows a cost band from list prices with an as-of date, a unit cost tied to per-minute traffic, the people cost as a labeled assumption, and the cost guardrail (budget alert) that watches it. In sujeet.pro terms each phase is a ladder level with a `business` or `org` trigger.

## Positioning: reading as earned experience

The series positions you as a principal engineer for an audience of staff and principal engineers, directors, and VPs. That audience cares less about the final architecture than about how the result was reached from vague requirements and organizational noise, so every article is a judgment case study, not an explainer.

**The narrative arc of every post**

1. **Situation:** the ask as it actually arrived. It is vague, stakeholders disagree, and some facts are unknown.
2. **Clarify:** the questions you asked, who you asked, and the real constraints those answers surfaced: scope, timeline, team, budget, risk.
3. **Options:** the realistic choices, including the simplest one that could work.
4. **The right-sized pick:** the option that gives the best result for the current state. Say plainly when it is not the ideal design, and why the ideal design was not needed yet.
5. **What we deferred, and the trigger:** the signal that would force the next step.
6. **Evolution:** how the design changed as new requirements arrived, and what each change cost.
7. **Trade-offs owned:** what the pick gave up, who felt it, and how you managed it.

**Example.** The first redirection ask was “path A should go to path B”, and path A was not being taken down. An in-memory hash map in the existing service solved it in days, with no new infrastructure. Query-aware rules, bulk moves, and an edge evaluator came later, each unlocked by a specific new requirement. The point of the article is the judgment to not build the complex version first.

**What this audience scans for:** scoping under ambiguity, cost and time to first value, sequencing and adoption, risk and reversibility, and saying no to over-engineering with a reason.

**Every article declares one outcome lever** and reports its direction and mechanism, never an actual result: Revenue, Margin, Conversion, Cost, Latency, Risk, or Velocity. The headline reads like an impact line without the number: “Cutting enrichment cost per SKU with tiered models and content-hash caching.”

**Credibility comes from artifacts, not claims.** Senior readers and interviewers probe; a fabricated production result costs more than it earns. So the evidence in each article is real and reproducible:

- Numbers you measured: POC benchmarks, p95 latency, recall, NDCG, cost from current vendor pricing.
- A public repo per article, with the POC and the benchmark script.
- An ADR block: the options, the call, and what would change it.
- Scale breakpoints: what changes at 10x SKUs or traffic, and the migration path.
- Day-2 reality: the alert, the runbook, the cost to run, who owns it, and how you got marketing or merchandising to trust it.
- Where you have done this for real, say so in first person with the lesson; where it is a POC, label it as one. Mixing the two honestly reads as more senior than pretending everything shipped.

**Signals that separate staff-level writing:** naming the option you rejected and why, the organizational cost of a solution, and the metric that would prove you wrong.

**Portfolio packaging:** an index page grouped by outcome lever, a one-paragraph LinkedIn post per article leading with the number, and the four capstones pinned as the top case studies.

## Fit with sujeet.pro: pillars, archetypes, and self-contained posts

Each series gets one **pillar post** shaped as an evolution ladder (L0 to Ln, as in [Design a URL Redirection Service](https://sujeet.pro/design-url-redirection-service/)), and every level of that ladder links to a self-contained deep-dive post. The series reads as a story; any single post still stands alone.

| Series | Pillar post (archetype `design-x` or `business-story`) | Ladder sketch | Deep-dive posts mostly use |
| --- | --- | --- | --- |
| 1. Catalog intelligence | Design the catalog enrichment platform | L0 templates and manual copy → L1 batch LLM generation → L2 attribute extraction → L3 eval harness and claim guards → L4 CDC-driven regeneration → L5 review by exception | `business-story` |
| 2. SEO at catalog scale | SEO platform for a 20k-SKU store | L0 hand-written meta → L1 generated meta → L2 facet and crawl control → L3 keyword universe and landing pages → L4 intent-consistent linking → L5 SEO regression CI | `business-story`, `standard` |
| 3. AEO | Make the store answerable and transactable by agents | L0 robots policy → L1 agent-readable pages → L2 grounded FAQs → L3 feeds and catalog API → L4 agentic checkout | `business-story` |
| 4. Experimentation | Design the experimentation platform | L0 vendor SDK → L1 edge assignment → L2 metric tree and tracking contracts → L3 CUPED and sequential tests → L4 warehouse-native | `standard`, `design-x` |
| 5. Search | Design product search | L0 database LIKE → L1 OpenSearch BM25 → L2 query understanding → L3 re-ranking and LTR → L4 hybrid vector → L5 natural-language shopping | `design-x` |
| 6. Recommendations | Design the recommendation service | L0 rules → L1 co-occurrence → L2 embeddings → L3 two-stage ranking → L4 real-time session | `design-x` |
| 7. Marketing | Design the promotions and lifecycle platform | L0 hard-coded promos → L1 rules engine → L2 event triggers → L3 segments and reverse ETL → L4 generated creative | `business-story` |
| 8. Identity and PII | Design customer identity and PII containment | L0 sessions and accounts → L1 anonymous stitching → L2 PII vault → L3 consent enforcement → L4 deletion fan-out | `design-x` |
| 9. Build your own | One pillar per mini-series, for example Build a Valkey-like store | Each part is a level: a working store at every step | `building-block` |
| 10. Design e-commerce | Each scenario is its own `design-x` post | Per scenario | `design-x` |

**Self-contained rules for every post**

- Opens with its own brief and numbers, so it never depends on an earlier post to make sense.
- “What you need from earlier posts” is at most three bullets with links, restated in the post rather than assumed.
- Owns its lab, its outcome lever, and its sources.
- Links forward and back for depth, never for comprehension.

**Depth bar, taken from the CAP and consistency article**

| Element | What it looks like |
| --- | --- |
| Mental model in five lines | The whole post compressed, at the top |
| Precise definitions | Formal where a formal definition exists, with the primary source |
| Misconceptions | Numbered and corrected |
| Option spectrum | Each option as Definition, Mechanism, Trade-offs, Real-world |
| Decision matrix | Requirements mapped to the choice |
| Real-world implementations | Problem, Approach, Implementation details, Trade-off accepted, When to use |
| Pitfalls | The mistake, Why it happens, The consequence, The fix |
| How to choose | A short ordered procedure |
| Appendix | Prerequisites, glossary, categorized references |

The new layer on top of that bar is the e-commerce brief, the outcome lever, and a lab in the style of the redirection-service lab: level picker, fault injection, and a sourced cost panel.

### The reference pair: the bar every post must clear

The target for each post combines two existing pieces: the depth of the [legacy URL shortener post](https://projects.sujeet.pro/legacy-personal-site/v6/articles/url-shortener-design.html) and the interactivity of the [URL redirection service lab](https://sujeet.pro/design-url-redirection-service/).

| Keep from the depth post | Keep from the interactive post | Add (neither has it yet) |
| --- | --- | --- |
| Mental model up front, then a core-decisions table (Decision, Choice, Why) and “trade-offs you are explicitly accepting” | Evolution ladder with a level picker and “show changes” | The situation as it arrived, and the clarifying questions |
| Requirements with a “why this number” column, and scale estimates with the arithmetic shown | Topology with fault injection: blast radius and fallback per component | Phase 1 in weeks, with adopters and an adoption signal |
| Every option gets a figure, pros, cons, and a verdict; then a comparison table and an explicit decision | Generic vs AWS label toggle | Rollout and rollback with per-minute go/no-go metrics |
| API design with error and status tables; data model with real schemas; a store selection matrix | Cost panel per level with a Basis column and list-price sources | Migration path between levels |
| Low-level design as labeled code files (about 20 blocks) | Build-vs-buy per level, “defer until” and “move up when” conditions | Adoption and ownership: who onboards, who runs it |
| Failure modes, each with mechanism and mitigation; monitoring table (Metric, Alert at, Action) | Audio with chapters, PDF, Copy AI Prompt | Multi-region and security beyond rate limits, where relevant |
| Practical takeaways, appendix, about 14 footnoted sources | Summary up top with read time | An arithmetic check of every derived number |

The depth post runs about 8,000 to 9,000 words with 18 tables, 10 figures, and 20 code blocks. Treat that as the scale of a pillar post, not of every deep dive.

A review of the depth post found two arithmetic slips: the Snowflake aggregate is about 1,000x too low (4,096 IDs/ms × 1,024 nodes is about 4.2B IDs/s, not 4.1M), and a 100K RPS sustained target sits next to a 12K peak estimate without reconciling them. At this audience’s level, one wrong number undermines the rest, so every derived number gets an arithmetic check before publishing.

## Series map

A foundations track plus eleven series; the Order column is the recommended writing sequence.

| Order | Series | Track | Articles | Foundations it needs first |
| --- | --- | --- | --- | --- |
| 0 | Foundations | Base knowledge | 37 | Written just in time, ahead of the vertical post that links to it |
| 1 | Catalog intelligence: AI enrichment and content | Vertical | 7 | F8.3, F8.4, F4.1, F4.3 |
| 2 | SEO at catalog scale | Vertical | 11 | F8.6, F8.7, F1.2, F1.3, F1.1 |
| 3 | AEO: optimizing for answer engines and shopping agents | Vertical | 8 | F8.6, F8.7, F6.2, F3.4 |
| 4 | Experimentation and metrics | Vertical | 9 | F8.5, F1.1, F7.1 |
| 5 | Product search and discovery | Vertical | 12 | F8.1, F8.2, F4.3 |
| 6 | Recommendations and personalization | Vertical | 9 | F8.2, F2.5, F1.1 |
| 7 | Marketing and growth engineering | Vertical | 10 | F4.1, F3.5, F8.8 |
| 8 | Identity, privacy, and PII | Vertical | 9 | F6.1, F6.2, F6.3, F8.8 |
| 9 | Build your own: building blocks | Building blocks | 6 mini-series, about 30 parts | F2.1, F3.1, F8.1, F8.2 |
| 10 | Design e-commerce | Scenarios | 12 | F2.x, F3.x, F4.x |
| 11 | Capstones | Cross-series | 4 | All of the above |

Every vertical post’s rollout section also links F4.4, F7.2, and F7.3.

The order is a recommendation, not a dependency chain. Series 9 can run in parallel with the verticals as a separate track for weeks when you want to go low-level.

## Companion monorepo: northloom

Every article’s implementation lives in one public monorepo, `northloom`, that runs on a laptop with `docker compose`, including an emulated CDN. Readers clone it, start the profile an article names, and reproduce its lab and benchmarks.

```text
northloom/
  compose.yaml            base services; one compose profile per series and per article
  edge/                   CDN emulation: Varnish with surrogate-key purge, edge-function runtime
  apps/storefront/        SSR storefront: PLP, PDP, search, cart, the crawler and agent views
  services/               catalog, search, recs, pricing, inventory, cart, checkout, identity, experiments, enrichment
  platform/               Postgres, Valkey, OpenSearch, Kafka (KRaft), S3-compatible store
  observability/          OpenTelemetry collector, Prometheus, Grafana, Loki, Tempo; dashboards per minute
  data/                   synthetic catalog generator (20k SKUs, 100k variants), seed scripts
  loadgen/                k6 scenarios at 20K and 100K page views/min, scaled to the laptop
  labs/<article-slug>/    the POC, benchmark script, and README for each article
  build-your-own/         the KV store, search engine, vector index, log, LSM engine, flag SDK
  docs/                   one page per article linking back to the post
```

| Decision | Choice | Why |
| --- | --- | --- |
| CDN emulation | Varnish with the `xkey` module for surrogate-key purges, plus Cloudflare’s open-source `workerd` for edge functions | Real cache-key, TTL, stale-while-revalidate, and purge behavior, and edge logic without a cloud account. ASSUMPTION: `workerd` covers the edge-function cases the articles need; verify per article |
| AWS emulation | Avoid; run the open-source component directly | LocalStack’s free tier [now requires an account and auth token](https://blog.localstack.cloud/the-road-ahead-for-localstack/), so it is a poor fit for a public repo readers clone |
| Object storage | An S3-compatible store other than MinIO, such as SeaweedFS or Garage | MinIO community edition [is in maintenance mode and no longer ships images](https://www.docker.com/blog/minio-end-of-life-how-to-stay-patched-and-audit-ready-with-docker-els/) |
| Languages | TypeScript for services and the storefront; Java only where Lucene is required | Matches sujeet.pro and keeps one toolchain for readers |
| Reproducibility | Git tag `article/<slug>` per published article | The code a reader sees always matches the post, even after later refactors |
| Laptop budget | Compose profiles so each article starts only what it needs | ASSUMPTION: about 8 GB RAM per profile; OpenSearch heap is the largest cost |

The repo follows the same phased rule as the articles. Phase 1 ships the storefront, catalog, search, edge, observability, and the seed data: enough for the pilot posts. Each later series adds its services and profiles.

## Foundations track: base-knowledge posts

The new site has no articles yet, so the vertical posts need a foundations layer to link to. There are 37 posts: 29 are rewrites of legacy articles, and 8 are new posts the e-commerce series need. Each one is a reference post that meets the depth bar and has its own lab. Write each one just ahead of the first vertical post that needs it, not all of them up front.

| # | Post | Source | Lab | Needed by |
| --- | --- | --- | --- | --- |
| F1.1 | HTTP caching, CDNs, and cache invalidation | Rewrite: CDN Architecture and Edge Caching; Edge Delivery and Cache Invalidation | Cache-key builder: watch hit ratio change as headers, cookies, and variants change | SEO, recs, PDP, experimentation |
| F1.2 | Rendering strategies: CSR, SSR, SSG, ISR, streaming, islands | Rewrite: Rendering Strategies; Modern Rendering Architectures | One page rendered five ways, with TTFB, LCP, and crawler view | SEO, AEO, PDP |
| F1.3 | Core Web Vitals: lab vs field | Rewrite | Waterfall where you move resources and watch LCP, INP, CLS | SEO, PDP |
| F1.4 | The network path: DNS, TLS 1.3, HTTP/2, HTTP/3 | Rewrite: merges the DNS, TLS, HTTP/2, and HTTP/3 articles | Handshake step-through by protocol | Performance, edge |
| F1.5 | Image delivery and optimization | Rewrite | Format, size, and quality sliders with the byte cost | PDP, SEO |
| F2.1 | Choosing storage: SQL, document, key-value, wide-column | Rewrite | Workload picker that routes to a store with the reasons | Design e-commerce |
| F2.2 | Indexing and query optimization | Rewrite | Query planner explorer | Catalog, OMS |
| F2.3 | Transactions, isolation, and anomalies | Rewrite | Interleave two transactions, watch the anomaly by isolation level | Checkout, inventory, ledger |
| F2.4 | Sharding and replication | Rewrite | Shard-key chooser with hot-spot heatmap | Design e-commerce |
| F2.5 | Caching strategies and their failure modes | Rewrite | Stampede and stale-read simulator | Everything |
| F3.1 | Consistency models and CAP, PACELC | Rewrite (reference depth) | Partition injector with per-operation consistency choice | Inventory, cart, checkout |
| F3.2 | Time, ordering, and clocks | Rewrite | Clock-skew simulator | Events, orders |
| F3.3 | Failure modes: timeouts, retries, circuit breakers, bulkheads | Rewrite: merges three articles | Retry storm simulator | Everything |
| F3.4 | Rate limiting and load shedding | Rewrite | Token bucket vs sliding window at 100K/min | Edge, APIs, AEO |
| F3.5 | Idempotency and exactly-once effects | Rewrite: Exactly-Once Delivery; Stripe Idempotency | Duplicate-request replay | Checkout, triggers |
| F3.6 | Distributed consensus and locking | Rewrite | Leader election step-through | Inventory, schedulers |
| F4.1 | Queues, pub/sub, and backpressure | Rewrite | Producer and consumer rate sliders with lag | Catalog sync, triggers |
| F4.2 | Event-driven architecture and event sourcing | Rewrite: merges two | Rebuild state from an event log | Orders, identity |
| F4.3 | Change data capture | Rewrite | Row change to index update, step by step | Search freshness, enrichment |
| F4.4 | Zero-downtime migrations: backfills, dual writes, cutovers | Rewrite | Migration timeline with a rollback at each step | Every rollout section |
| F5.1 | Load balancing: L4 vs L7 | Rewrite | Algorithm comparison under uneven load | Platform |
| F5.2 | API gateways and service discovery | Rewrite: merges two | Request routing walk-through | Platform, AEO |
| F6.1 | Authentication: sessions, tokens, and trust | Rewrite | Session vs JWT trade-off explorer | Identity |
| F6.2 | OAuth 2.0 and OIDC with PKCE | Rewrite | Flow step-through with attacker toggles | Identity, AEO agent auth |
| F6.3 | Web security: CSRF, CORS, CSP, OWASP Top 10 | Rewrite: merges four | Attack-and-defend sandbox | Identity, checkout |
| F7.1 | Logs, metrics, and traces, per minute | Rewrite | Same incident seen through each signal | Every day-2 section |
| F7.2 | SLOs, SLIs, and error budgets | Rewrite | Burn-rate alert simulator on one-minute windows | Every rollout section |
| F7.3 | Deployment and progressive delivery: blue-green, canary, flags | Rewrite: Deployment Strategies, plus feature flags | Canary with auto-rollback on a per-minute metric | Every rollout section |
| F7.4 | Load testing and capacity planning | Rewrite: Load Testing Strategy; k6; Capacity Planning | Capacity calculator from 20K page views/min | Every scale section |
| F8.1 | Information retrieval: inverted index, BM25, NDCG | New | Hand-scored query set with live NDCG | Search, SEO keyword mapping |
| F8.2 | Embeddings and vector similarity | New | 2D projection; nearest neighbors by metric | Search, recs, AEO |
| F8.3 | LLMs in production pipelines: batch inference, structured output, cost | New | Cost and throughput calculator by model tier | Catalog, SEO, AEO, marketing |
| F8.4 | Evaluating LLM output: golden sets, rubrics, LLM-as-judge | New | Judge-vs-human agreement explorer | Catalog, AEO |
| F8.5 | Statistics for experiments: power, variance, sequential tests | New | Simulated A/A and A/B runs | Experimentation, every outcome section |
| F8.6 | How search engines crawl, render, and index | New | Crawler queue simulator | SEO, AEO |
| F8.7 | Structured data and schema.org for commerce | New | Markup builder with validation | SEO, AEO |
| F8.8 | Privacy essentials for engineers: consent, PII, data subject rights | New | Data map with PII flows | Identity, marketing |

**Legacy topics not in this track yet:** the critical rendering path series, JavaScript and Node runtime internals, browser APIs, design systems and React, DSA, JavaScript patterns, media systems, and the case studies. They stay on the legacy site and can be rewritten later where a vertical post needs them.

## Vertical series

Each article title is phrased as the problem the reader is handed. The last column is the interactive centerpiece.

### 1. Catalog intelligence: AI enrichment and content

Goal: turn raw product data into clean attributes and generated content that SEO, AEO, search, and recommendations can all consume, with no per-SKU manual work.

| # | Article (the problem) | Outcome lever | What it covers | Interactive / POC |
| --- | --- | --- | --- | --- |
| 1.1 | “20k products, three copywriters”: design the enrichment pipeline | Cost, velocity | Batch vs real-time LLM jobs, content-hash caching, idempotency, cost per SKU, model tiering | Cost and latency calculator across model tiers and batch sizes |
| 1.2 | Extract structured attributes from messy product data | Revenue | Text and image extraction into a normalized taxonomy, confidence scores, unit normalization | Paste a product, see extracted attributes with confidence |
| 1.3 | Build the product knowledge graph | Revenue | Taxonomy, attribute schema, complements and substitutes, graph vs relational storage | Graph explorer over a sample catalog |
| 1.4 | Prove generated content is good: an eval harness | Risk | Golden sets, rubrics, LLM-as-judge, regression on every prompt change | Change a prompt, watch eval scores drift |
| 1.5 | Stop the model from inventing claims | Risk | Grounding against attributes, regulated claims (“100% cashmere”, “organic”), banned phrases, brand voice | Generated copy with unsupported claims highlighted |
| 1.6 | Keep content in sync with the catalog | Risk, cost | CDC from the PIM, regeneration triggers, versioning, human overrides that survive regeneration | Event timeline: price change, material change, override |
| 1.7 | Human review by exception | Velocity | Confidence routing, review queue design, feeding corrections back into prompts | Review queue simulator with routing thresholds |

### 2. SEO at catalog scale

Goal: own organic traffic as an engineering system where metadata, links, and landing pages are generated and verified automatically.

| # | Article (the problem) | Outcome lever | What it covers | Interactive / POC |
| --- | --- | --- | --- | --- |
| 2.1 | Organic traffic dropped after a redesign: audit what engineering owns | Revenue | Crawl, render, index, rank; where engineering breaks each stage | Pipeline step-through with failure toggles |
| 2.2 | Faceted navigation is eating the crawl budget | Revenue, cost | Indexable facet combinations, canonical vs noindex vs robots, URL design | Facet explosion calculator and indexability rule builder |
| 2.3 | Generate titles, descriptions, H1s, and alt text for every SKU | Revenue, velocity | Template plus LLM hybrid, pixel-width limits, uniqueness and duplicate checks | SERP preview with pixel truncation, before and after |
| 2.4 | Build the keyword universe from the catalog | Revenue | Keywords from attributes, Search Console data, LLM expansion, intent clustering | Keyword cluster visualizer |
| 2.5 | Map keywords to products and generate landing pages | Revenue | Reuse the search engine for keyword to product sets, thin content thresholds, cannibalization detection | Keyword to product map with a cannibalization heatmap |
| 2.6 | Show organic visitors what they searched for | Conversion | Intent-consistent product lists on landing (landing URL to keyword cluster, since Google withholds the query), server-rendered and deterministic, personalization as client islands | Same PDP rendered for an organic visitor vs a returning user vs a crawler |
| 2.7 | SEO-aware recommendations and the internal link graph | Revenue | Similar products by keyword overlap, link equity, orphan pages | Link graph simulator with a PageRank-style score |
| 2.8 | Structured data and merchant feeds without drift | Revenue, risk | Product, Offer, Review, Breadcrumb, shipping and return markup; CI validation; page vs feed consistency | JSON-LD generator and validator |
| 2.9 | What the crawler actually renders | Revenue, latency | SSR and streaming, JavaScript SEO pitfalls, Core Web Vitals as a ranking input | Render budget simulator |
| 2.10 | Out of stock, discontinued, seasonal, and multi-market URLs | Revenue | Keep vs redirect vs 404, variant URLs, hreflang, redirects at scale | Decision tree with outcomes |
| 2.11 | Catch SEO regressions before Google does | Risk | Search Console API, bot log analysis, SEO lint in CI, indexation alerts | Bot log analyzer over sample logs |

### 3. AEO: optimizing for answer engines and shopping agents

Goal: make the catalog the best-cited and most transactable source for LLM answer engines and shopping agents, without maintaining a second site by hand.

| # | Article (the problem) | Outcome lever | What it covers | Interactive / POC |
| --- | --- | --- | --- | --- |
| 3.1 | AI crawlers are a growing share of bot traffic: what are they doing? | Risk, revenue | Training vs retrieval crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended), robots controls, how citations are chosen | Bot traffic breakdown from sample logs |
| 3.2 | Serve agents a page they can read in 2k tokens | Revenue, cost | Semantic HTML or markdown representation, content negotiation, same facts in a different form so it is not cloaking | Human view vs agent view with token counts |
| 3.3 | Generate the FAQs agents keep asking | Revenue | Category-level FAQs, sizing, care, material, and comparison content grounded in catalog, reviews, policies, and support tickets | FAQ generator showing the grounding source of each answer |
| 3.4 | One source of product truth for page, feed, and API | Risk | Deep schema.org, product feeds to AI shopping surfaces, drift detection | Page vs feed vs API diff checker |
| 3.5 | Expose the catalog to agents safely | Revenue, risk | A catalog MCP server or commerce API, agent identification and auth, rate limits, scraping abuse | Live MCP-style catalog tool called from a sample agent |
| 3.6 | Let agents check out | Revenue | Agentic checkout protocols (OpenAI and Stripe ACP, Google UCP, AP2 for payments), what a merchant implements, trade-offs; verify the state of each at writing time | Sequence diagram you can step through |
| 3.7 | llms.txt and other proposals: what is worth shipping | Velocity | Separating standards from proposals, a cheap experiment to test each | Before/after citation test harness |
| 3.8 | Measure share of answer | Revenue | AI referral traffic, prompt panels for citation share, attribution gaps | Share-of-answer tracker over a prompt set |

Protocol landscape sources: [Checkout.com on ACP vs UCP](https://www.checkout.com/blog/openai-acp-google-ucp-difference), [The New Stack on UCP](https://thenewstack.io/shopify-walmart-endorse-googles-new-open-commerce-protocol/).

### 4. Experimentation and metrics

Goal: be able to prove, with numbers a CFO accepts, that any SEO, search, recommendation, or marketing change made money.

| # | Article (the problem) | Outcome lever | What it covers | Interactive / POC |
| --- | --- | --- | --- | --- |
| 4.1 | “Did it work?” Build the e-commerce metric tree | Revenue | Revenue per visitor, conversion, AOV, margin after returns; guardrails such as latency, errors, unsubscribes | Metric tree where moving one leaf shows the effect on the root |
| 4.2 | Design tracking you can trust | Risk, velocity | Event taxonomy, schema registry, tracking plan as code, contract tests; impression events with slot, position, and model version | Event validator against a schema |
| 4.3 | Assign users without flicker or cache fragmentation | Latency | Deterministic hashing, salts, layers and mutual exclusion, anonymous to logged-in, assignment at SSR or the CDN edge | Bucketing simulator with cache hit ratio |
| 4.4 | How long must this test run? | Velocity | Power, MDE, heavy-tailed revenue, CUPED variance reduction | Sample size and run-length calculator |
| 4.5 | Spot the broken experiment | Risk | Sample ratio mismatch, peeking and sequential tests, novelty, multiple comparisons, Simpson’s paradox | “Find the bug” quiz over simulated results |
| 4.6 | A/B testing SEO when you cannot randomize Googlebot | Revenue | Page-group split tests, synthetic control, causal impact | Synthetic control over a simulated traffic series |
| 4.7 | Testing search and recommendations faster | Velocity | Interleaving, offline-to-online metric correlation, counterfactual evaluation | Interleaving simulator vs A/B sample sizes |
| 4.8 | Holdouts and effects that outlive the test | Revenue | Long-term holdouts, inventory and promotion interference, novelty decay | Holdout decay chart |
| 4.9 | Build, buy, or go warehouse-native | Cost | Platform options, total cost, where each breaks | Cost model by traffic and test volume |

### 5. Product search and discovery

Goal: take search from a keyword box to a system that understands natural language, ranks for revenue, and can be tuned without a deploy.

| # | Article (the problem) | Outcome lever | What it covers | Interactive / POC |
| --- | --- | --- | --- | --- |
| 5.1 | Stand up product search that handles variants | Revenue | OpenSearch or Elasticsearch mappings, analyzers, nested vs flattened vs parent-child variants | Analyzer playground: type a query, see tokens |
| 5.2 | Facets that do not lie | Revenue, latency | Variant-aware counts, availability filters, aggregation cost | Facet counts with and without variant awareness |
| 5.3 | Price changed, search still shows the old one | Risk | CDC from catalog, inventory, and price; alias swaps; zero-downtime reindex | Freshness timeline with lag per source |
| 5.4 | Tune relevance with evidence, not opinions | Revenue | BM25, field boosts, function\_score, judgment lists (including LLM-generated), NDCG and MRR | Boost sliders with live NDCG |
| 5.5 | Too many searches return nothing | Revenue | Spell correction, synonyms mined from logs and LLMs, query classification into category and attribute filters | Query understanding pipeline step-through |
| 5.6 | Re-rank with business signals without losing relevance | Revenue, margin | Popularity, CTR, margin, inventory, freshness; position bias; guardrails on merchandising | Re-rank simulator with a relevance guardrail |
| 5.7 | Learning to rank on a mid-size catalog | Revenue | Features, click models, training pipeline, LTR plugin serving | Feature importance and ranking diff viewer |
| 5.8 | Semantic search with embeddings | Revenue | What text to embed, model choice, HNSW in OpenSearch, recall vs latency | 2D embedding map of the catalog |
| 5.9 | Hybrid search: when vectors help and when they hurt | Revenue | BM25 plus kNN, reciprocal rank fusion vs score normalization, exact matches such as SKU and brand | Fusion slider over sample queries |
| 5.10 | “Linen pants for a beach wedding under $100” | Revenue | LLM query to structured filters plus semantic retrieval, multi-turn refinement, latency and cost budgets, caching | Chat-to-filters demo |
| 5.11 | Give merchandisers control without code | Velocity | Pins, boosts, campaigns, a rules engine with LLM-assisted rule authoring | Rule builder with result preview |
| 5.12 | Run search as a product | Cost, latency | Query analytics, latency SLOs, cluster sizing and cost | Cluster sizing calculator |

### 6. Recommendations and personalization

Goal: recommendations that earn measurable revenue, respect inventory and size availability, and stay compatible with SEO and caching.

| # | Article (the problem) | Outcome lever | What it covers | Interactive / POC |
| --- | --- | --- | --- | --- |
| 6.1 | Eight rec widgets, one model: why that fails | Revenue | Each surface (PDP, cart, home, email, out-of-stock page) has a different objective | Surface map with objective per slot |
| 6.2 | Similar products from day one | Revenue | Attribute similarity, text and image embeddings, cold start for new SKUs | Pick a product, compare three similarity methods |
| 6.3 | Frequently bought together on small data | AOV | Co-occurrence, item-item CF, complete-the-look, minimum support thresholds | Co-occurrence matrix explorer |
| 6.4 | React to what the shopper did 10 seconds ago | Revenue, latency | Session features, streaming feature store, latency budget | Session simulator: clicks reshape the rail |
| 6.5 | Candidate generation, ranking, and business re-ranking | Revenue, margin | Two-stage architecture, diversity, inventory and margin constraints | Pipeline view with each stage’s output |
| 6.6 | Personalized and crawlable at the same time | Revenue, latency | Deterministic SEO blocks vs personalized client islands, edge caching with holes | Crawler vs user render of the same page |
| 6.7 | Do not recommend what is not in their size | Conversion, returns | Size-aware and stock-aware filtering, apparel fit signals | Toggle size, watch recs re-filter |
| 6.8 | How much revenue did recs actually drive? | Revenue | Attribution windows, offline vs online metrics, bandits for slot allocation | Attribution model comparison |
| 6.9 | Recommendations that explain themselves | Conversion | LLM-generated “why this” reasons grounded in attributes, cost control | Explanation generator with grounding |

### 7. Marketing and growth engineering

Goal: give marketing self-serve campaigns, trustworthy attribution, and AI-generated creative, without engineering in the loop for every launch.

| # | Article (the problem) | Outcome lever | What it covers | Interactive / POC |
| --- | --- | --- | --- | --- |
| 7.1 | Build a promotions engine marketing can configure | Velocity, margin | Discount types, stacking and exclusion rules, eligibility, evaluation at cart time | Cart simulator with stacking rules |
| 7.2 | A coupon code leaked to a deal site | Margin, risk | Single-use codes, velocity checks, abuse signals | Abuse detection over simulated redemptions |
| 7.3 | Ad platforms and the warehouse disagree on conversions | Revenue | UTMs, click IDs, server-side conversion APIs, dedup between browser and server events | Event dedup visualizer |
| 7.4 | Is paid social incremental? | Cost | MTA vs MMM vs geo holdout tests | Geo holdout simulator |
| 7.5 | Segments marketing can build themselves | Velocity | Warehouse-native CDP, reverse ETL, batch vs real-time segments | Segment builder with audience size |
| 7.6 | Abandoned cart, back-in-stock, and price-drop triggers | Revenue | Event-driven triggers, idempotency, frequency caps, quiet hours, suppression | Trigger timeline for one shopper |
| 7.7 | 500 email and ad variants a week, on brand | Velocity, revenue | Generated creative, brand voice evals, approval workflow, bandit allocation | Variant generator with eval scores |
| 7.8 | A large share of the shopping feed is disapproved | Revenue | Merchant feeds, generated titles, disapproval triage and auto-fix | Feed linter with fix suggestions |
| 7.9 | Campaign landing pages in hours, not sprints | Velocity, latency | Composable pages, scheduling and preview, edge personalization with caching | Page composer preview |
| 7.10 | The drop is at 9 AM: get ready for 100K page views per minute | Risk | Queueing, pre-warming, inventory fairness, graceful degradation (builds on Design a Flash Sale System) | Load ramp simulator |

### 8. Identity, privacy, and PII

Goal: one view of the customer across devices and sessions, with PII contained so analytics, search, and LLM pipelines never touch it in the clear.

| # | Article (the problem) | Outcome lever | What it covers | Interactive / POC |
| --- | --- | --- | --- | --- |
| 8.1 | The same shopper is four people in our data | Revenue | Anonymous IDs, login merge, cart and wishlist merge, cross-device, deterministic vs probabilistic identity graphs | Identity graph that merges as events arrive |
| 8.2 | Login is the biggest checkout drop-off | Conversion | Passkeys, magic links, social login, guest checkout, session at the edge | Checkout funnel with each auth option |
| 8.3 | Credential stuffing and card testing at 3 AM | Risk | Bot detection, risk scoring, step-up challenges | Attack traffic simulator with defenses |
| 8.4 | Where is our PII, exactly? | Risk | Data map, schema tagging, lineage, classification with LLMs | Lineage graph with PII highlighted |
| 8.5 | Keep PII out of logs, analytics, and search indices | Risk | Tokenization, vaulting, field-level encryption, log scrubbing | Request trace showing each hop’s view of the data |
| 8.6 | PII and LLM pipelines | Risk | Redaction before prompts, vendor retention terms, leakage evals | Redaction playground |
| 8.7 | Consent that is enforced, not just displayed | Risk | Global Privacy Control, consent mode, server-side enforcement of tags (builds on Design a Cookie Consent Service) | Consent toggles vs tags that fire |
| 8.8 | Delete this customer everywhere in 30 days | Risk | Data subject requests across warehouse, ESP, CDP, backups; verification | Deletion fan-out tracker |
| 8.9 | First-party data after third-party cookies | Revenue | Server-side tracking, first-party IDs, data quality under consent | Before/after signal loss comparison |

## Build your own: building blocks

Six mini-series where you build a working version of a component the verticals depend on, then benchmark it against the real thing. Each part ships code that runs, and each mini-series closes with a “where mine breaks vs the production system” benchmark.

| Mini-series | Parts | E-commerce tie-in | Leans on existing articles |
| --- | --- | --- | --- |
| **Build a Valkey-like key-value store** | 1. RESP protocol and a single-threaded event loop · 2. Hash table with incremental rehashing · 3. Data types: skiplist sorted sets, compact encodings · 4. Expiry (lazy and active) and approximate LRU/LFU eviction · 5. Persistence: snapshot via fork and copy-on-write, append-only log and rewrite · 6. Replication and partial resync · 7. Cluster hash slots and resharding | Sessions, carts, rate limits, trending products leaderboard | Design a Distributed Key-Value Store, LRU Cache Design, Leaderboard Design |
| **Build a search engine** | 1. Tokenizers and analyzers · 2. Inverted index and postings compression · 3. BM25 and top-k with WAND · 4. Segments, merges, near-real-time refresh · 5. Doc values and facets · 6. Term dictionary as an FST · 7. A mini Elasticsearch on top of Lucene: REST API, mappings, shards, scatter-gather | Every article in the Search series runs on this | Distributed Search Engine, Design Google Search |
| **Build a vector index** | 1. Brute force and distance metrics · 2. IVF clustering · 3. HNSW · 4. Quantization and filtered search | Semantic and hybrid product search | Distributed Search Engine |
| **Build a Kafka-like log** | 1. Segment files and offset index · 2. Producers, batching, durability · 3. Consumer groups and rebalancing · 4. Replication and in-sync replicas | CDC from catalog to search, event tracking pipeline | LinkedIn and the Birth of Apache Kafka, Change Data Capture |
| **Build an LSM storage engine** | 1. Memtable and write-ahead log · 2. SSTables and bloom filters · 3. Compaction strategies · 4. Snapshots and MVCC | Order and event storage | Storage Choices, Instagram Rocksandra |
| **Build a feature flag and experiment SDK** | 1. Rule evaluation and targeting · 2. Deterministic bucketing · 3. Edge evaluation and exposure logging | Every experiment in series 4 | Statsig Experimentation Platform |

Language choice: TypeScript for parts that run in the browser playground; Java for the Lucene part, since Lucene is a Java library. Go or Rust are reasonable alternatives for the KV store if you want a performance story.

## Design e-commerce

Twelve system design scenarios on the running company, each sized to its real constraints instead of “design Amazon”. They fill gaps your existing scenarios (Shopping Cart, Payment System, Flash Sale) do not cover.

| # | Scenario | The hard part | Outcome lever |
| --- | --- | --- | --- |
| 10.1 | Product catalog and PIM | Variants, localized content, and attribute schemas that change weekly | Velocity |
| 10.2 | Inventory and availability | Reservations, oversell prevention, multi-warehouse, availability at search time | Revenue, risk |
| 10.3 | Pricing and promotions service | Price at cart time vs display time, promotions that stack, auditability | Margin |
| 10.4 | Checkout orchestration | Sagas across payment, tax, inventory, fraud; idempotency; partial failure | Conversion, risk |
| 10.5 | Order management and returns | State machines, split shipments, refunds, return fraud | Cost |
| 10.6 | Product detail page at scale | Edge caching with personalized holes, streaming SSR, inventory freshness | Latency, revenue |
| 10.7 | Delivery date promise | Carrier SLAs, cutoffs, warehouse capacity, showing a date that holds | Conversion |
| 10.8 | Back-in-stock and price-drop alerts | Fan-out when 40k people wait on one SKU, fairness, dedup | Revenue |
| 10.9 | Reviews and UGC with moderation | LLM moderation, fake review detection, review summaries | Conversion, risk |
| 10.10 | Customer support assistant | Retrieval over orders and policies, PII guardrails, safe actions (refunds, address change) | Cost |
| 10.11 | Gift cards and store credit | A double-entry ledger, balance consistency, fraud | Risk |
| 10.12 | The commerce event platform | Client and server events into a warehouse and a feature store, with schemas and replay | Velocity |

## Capstones and roadmap

Capstones are the “bigger problem” articles: each stitches 4 to 6 earlier articles into one end-to-end outcome, and they are the strongest portfolio pieces.

| Capstone | Combines | The headline outcome |
| --- | --- | --- |
| From organic search to purchase | 2.5, 2.6, 5.9, 6.6, 4.6 | Organic landing conversion, measured with a page-group test |
| Launch a new category in a week with zero manual SEO | 1.1 to 1.5, 2.3, 2.5, 3.3, 7.8 | Time to indexed and cited, cost per SKU |
| Anonymous visitor to repeat customer | 8.1, 6.4, 7.5, 7.6, 4.1 | Repeat purchase rate, attributed revenue |
| Black Friday readiness | 7.10, 10.2, 10.4, 10.6, KV store and log mini-series | Peak throughput, error budget held |

**Roadmap**

1. **Pilot (6 posts):** F8.3 and F8.4 (the foundations the pilot links to), then 1.1, 1.2, 2.3, and 4.1. This tests the post structure, the reusable lab primitives, and the design baseline before scaling.
2. **SEO and AEO:** the rest of series 1, 2, and 3, with F8.6, F8.7, F1.1, F1.2, F1.3 written just ahead of them. This is your stated starting point and the least crowded topic among engineering writers.
3. **Reliability foundations:** F4.4, F7.1, F7.2, F7.3. Every rollout and rollback section links these, so they should exist before the backlog grows.
4. **Search, plus the search-engine mini-series in parallel:** series 5 and “Build a search engine”, with F8.1, F8.2, F4.3.
5. **Experimentation, recommendations, identity:** series 4, 6, 8, plus the KV store mini-series and their foundations.
6. **Marketing, design scenarios, capstones:** series 7, 10, 11, then the remaining foundations and mini-series.

With foundations included this is about 150 posts: roughly three years at one a week, or a year and a half at two a week. The pilot is the place to measure how long one interactive article really takes.

## Open questions

- [ ] Which topics can draw on work you have actually shipped? Those become first-person case studies and should lead each series; the rest stay labeled POCs.
- [ ] Site architecture: one site where each article is a route with its own interactive island bundle, or a separately deployed app per article? Recommendation: one site with shared primitives, which also lets you apply series 2 and 3 to your own blog and report the results.
- [ ] Public GitHub repo per article, or one monorepo for all POCs?
- [ ] Target cadence, which decides whether the roadmap is one year or two.
