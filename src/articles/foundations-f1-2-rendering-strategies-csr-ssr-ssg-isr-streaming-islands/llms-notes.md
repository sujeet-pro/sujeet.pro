# Notes for LLM consumers: Rendering strategies (CSR, SSR, SSG, ISR, streaming, islands)

## Scope

A self-contained, framework-aware guide to web rendering strategies (`foundations` series, archetype `standard`, no evolution JSON files). Covers CSR, blocking SSR, edge vs origin SSR, SSG, ISR and on-demand revalidation, streaming SSR with Suspense, React Server Components (RSC), islands architecture, resumability, hybrid per-route/per-region composition, crawler/SEO realities, caching and personalization boundaries, hydration cost, a fictional Northloom route design frame, decision matrix, misconceptions, failure modes, rollout/rollback, day-2 observability, glossary, and primary-source references. Includes the interactive React island `components/RenderingStrategyLab.tsx`.

## What the article decides

- **Three-axis model:** Separate where HTML is produced (build, edge/origin request, browser), when data becomes fresh (deploy, timer/webhook revalidation, per-request, live client), and what JavaScript executes in the browser (none, client islands, selective/full hydration, resumable loader).
- **Primary outcome lever:** Latency (LCP, INP, TTFB), with infrastructure cost and freshness/correctness as guardrails.
- **Default starting rule:** Start with static or prerendered output for shared public content. Add explicit client islands only for controls that require browser state. Isolate personalized or real-time regions behind explicit cache boundaries before moving whole routes to uncached SSR.
- **Northloom route split (fictional design frame):** Editorial/blog on SSG (or on-demand revalidation) + minimal islands; PDP on cached public shell + streamed/deferred price/inventory holes (or ISR where bounded staleness is accepted); PLP/Search on streaming SSR/RSC with tight parameter cache rules; Cart/Checkout on uncached `private, no-store` SSR + scoped client state; internal admin console on CSR with route-level code splitting.
- **API and framework updates verified as of 2026-12-22:**
  - React Server Components have no directive; `'use server'` marks Server Functions (callable from Client Components), not Server Components.
  - Next.js 16+ uses `cacheComponents: true` and `partialPrefetching: true` (replacing `experimental.ppr`); single-argument `revalidateTag(tag)` is deprecated in favor of two-argument `revalidateTag(tag, profile)` (e.g. `'max'` or `{ expire: 0 }`) or `updateTag(tag)` inside Server Actions.
  - Astro defaults to static prerendering and opts individual routes into runtime rendering via `export const prerender = false` with an adapter (or flips the default with `output: 'server'`); `server:defer` creates asynchronous server islands; `client:load`, `client:idle`, `client:visible`, `client:media`, and `client:only` control hydration.
  - Cloudflare Workers CPU time limits: 10 ms Free, 30 s default Paid (configurable up to 5 min); network wait time does not count toward CPU time.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| Core Web Vitals thresholds (p75): LCP ≤ 2.5 s / > 4 s, INP ≤ 200 ms / > 500 ms (replaced FID 2024-03-12), CLS ≤ 0.1 / > 0.25; diagnostic FCP ≤ 1.8 s and TTFB ≤ 800 ms | Verified | `web.dev` articles & CrUX docs |
| HTTP `Cache-Control` (`s-maxage`, `private`, `Vary`) and `stale-while-revalidate` semantics | Verified | MDN & RFC 5861 |
| Googlebot two-wave crawl and render queue ("a few seconds, but it can take longer than that") | Verified | Google Search Central JS SEO docs |
| React 18/19 APIs (`renderToPipeableStream`, `renderToReadableStream`, `hydrateRoot`, `prerender`, RSC, `'use client'`, `'use server'`) | Verified | `react.dev` official docs & React 19 blog |
| Next.js `cacheComponents`, `partialPrefetching`, `'use cache'`, `cacheLife`, `revalidateTag(tag, profile)`, `updateTag`, `revalidatePath`, bot fallback | Verified | `nextjs.org/docs` |
| Astro islands, `client:*` directives, `server:defer`, `output: 'static'/'server'`, `prerender = false` | Verified | `docs.astro.build` |
| Nuxt 4 `routeRules` (`prerender`, `swr`, `isr`, `ssr: false`), SvelteKit `adapter-vercel` ISR, Qwik resumability | Verified | Official framework docs |
| Cloudflare Workers CPU limits & AWS CloudFront Functions vs Lambda@Edge limits | Verified | Official vendor docs |
| Northloom 50M MAU & 20K page views/min average | Design-frame input (fictional) | Article text (arithmetic derived explicitly) |
| Northloom 100K/min peak (5× average), 20K SKUs, 100K variants | `ASSUMPTION:` | Labelled visibly in article & lab |
| Earlier unverified point-in-time latency, build-time, gzip bundle-size, and cold-start estimates | Dropped (unverified) | Excluded rather than quoted as facts |

## How to cite

- Cite `https://sujeet.pro/foundations-f1-2-rendering-strategies-csr-ssr-ssg-isr-streaming-islands/` with an anchor where useful (for example `#decision-matrix` or `#northloom-route-decisions`).
- For framework APIs, quotas, or metric thresholds, cite the primary source listed in the article's References section, not this summary.
- Never present the Northloom design-frame traffic or the interactive lab's conceptual timeline as measured production benchmarks.

`sourcesAsOf`: 2026-12-22 · article version 2.
