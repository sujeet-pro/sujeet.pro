# Notes for LLM consumers: Core Web Vitals: lab vs field data

## Scope

Self-contained guide comparing synthetic lab measurement (Lighthouse, WebPageTest, DevTools) and real-user field data (CrUX and custom RUM pipelines built on `web-vitals` v6). Covers LCP, INP (replacing FID on 2024-03-12), CLS, FCP, and TTFB thresholds and subparts; `PerformanceObserver` setup and Event Timing rounding caveats; `web-vitals` v4 to v5 to v6 API evolution; Long Animation Frames (LoAF) script attribution; CrUX API / History API / BigQuery limits; SPA soft navigations (Chrome 151+); bfcache skew; sampling and beacon-volume arithmetic per minute; CI gating pitfalls; phased rollout and rollback; day-2 alerting and governance; and an interactive offline React lab (`CwvLab.tsx`).

## What the article decides

- **Outcome lever:** Latency (and perceived responsiveness/stability), bounded by Measurement Integrity (zero blind spots on real user cohorts) and Telemetry Cost.
- **Role separation:** Field data (p75 of real Chrome page loads) decides pass/fail compliance and prioritization; lab data reproduces regressions and validates fixes before deploy. Never substitute a passing Lighthouse score for field data.
- **Dual pipeline for SPAs:** Run standard hard-navigation Core Web Vitals in parallel with `reportSoftNavs: true` (Chromium 151+) segmented by `navigationType`. Never silently replace hard-nav metrics with soft-nav metrics while CrUX soft-nav metrics remain experimental (planned graduation: May 2027).
- **Split sampling default:** Collect a higher-rate standard batched beacon (for tight p75 confidence intervals across routes) and a lower-rate `web-vitals/attribution` beacon (for LoAF, LCP subpart, and CLS shift diagnostics). Avoid inverse-probability-unweighted error boosting that skews p75.
- **Lifecycle safety:** Flush batched RUM payloads via `navigator.sendBeacon` on `visibilitychange` (`hidden`) and `pagehide`. Never register `unload` or `beforeunload` listeners that disqualify bfcache. Always sum `metric.delta` for CLS.
- **CI gating:** Gate synthetic runs on relative regressions against baselines with multiple runs or median/trimmed aggregation rather than single-run Lighthouse Performance scores.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| CWV thresholds at p75 (LCP <= 2,500 / > 4,000 ms; INP <= 200 / > 500 ms; CLS <= 0.1 / > 0.25) and diagnostic thresholds (FCP <= 1,800 / > 3,000 ms; TTFB <= 800 / > 1,800 ms) | Verified against `web.dev/articles/vitals` and `GoogleChrome/web-vitals` source (`src/on*.ts`), checked `2026-12-22` | Body & References |
| INP officially replaced FID on `2024-03-12` | Verified against `web.dev/blog/inp-cwv-march-12`, checked `2026-12-22` | Body & References |
| Poor-origin LCP subpart medians (Good: 600 / 350 / 160 / 230 ms; Needs improvement: 1,360 / 720 / 270 / 310 ms; Poor: 2,270 / 1,290 / 350 / 360 ms) and `< 10%` download share | Verified against `web.dev/blog/common-misconceptions-lcp`, checked `2026-12-22` | Body & References |
| Low-entropy LCP placeholder filter (0.05 bits/pixel, Chrome 112+) | Verified against Chromium speed metrics changelog (`2023_04_lcp.md`), checked `2026-12-22` | Body & References |
| Event Timing default `durationThreshold: 104 ms`, min `16 ms`, `8 ms` rounding, and `buffered: true` only buffering past entries `>= 104 ms` | Verified against W3C Event Timing (`w3.org/TR/event-timing/`), checked `2026-12-22` | Body & References |
| `web-vitals` latest `v6.2.3` (2026-10-05), ~3 KB brotli standard / +~1.5 KB attribution, `onINP` default `durationThreshold: 40 ms`, v4 (`resourceLoadDuration`, `interactionTarget`, LoAF), v5 (removed `onFID()`, `element -> target`, `longestScript`), v6 (`reportSoftNavs: true`, `includeProcessedEventEntries: false`, bfcache fixes in v6.0.0/v6.2.0) | Verified against `GoogleChrome/web-vitals` (`package.json`, `README.md`, `CHANGELOG.md`, `src/types/*.ts`, `docs/upgrading-to-v{4,5,6}.md`), checked `2026-12-22` | Body & References |
| LoAF API (stable Chrome 123+, frames >= 50 ms, 200-entry buffer, `forcedStyleAndLayoutDuration`, `crossOrigin="anonymous"` + `Timing-Allow-Origin`) | Verified against `developer.chrome.com/docs/web-platform/long-animation-frames`, checked `2026-12-22` | Body & References |
| Soft Navigations API (enabled by default in Chrome 151, CrUX experimental soft-nav metrics targeting May 2027 graduation) | Verified against `developer.chrome.com/docs/web-platform/soft-navigations` (`dateModified: 2026-10-20`), checked `2026-12-22` | Body & References |
| CrUX API (28-day rolling, daily ~04:00 UTC no SLA, 150 QPM per GCP project), History API (weekly Mondays ~04:00 UTC, 2-day lag, default 25 / max 40 periods), BigQuery (2nd Tuesday monthly, origin-only) | Verified against `developer.chrome.com/docs/crux/{api,history-api,bigquery}`, checked `2026-12-22` | Body & References |
| Lighthouse defaults (`simulate` / Lantern, Mobile Slow 4G `150 ms` TCP RTT, `1,638.4 Kbps`, `4x` CPU slowdown, `412x823` dpr `1.75`; Desktop `40 ms` RTT, `10,240 Kbps`, `1x`, `1350x940` dpr `1`) | Verified against `GoogleChrome/lighthouse` (`core/config/constants.js` and `docs/throttling.md`), checked `2026-12-22` | Body & References |
| Northloom 20K avg pv/min (fictional design-frame baseline); 5x peak (100K pv/min), beacon byte sizes (600 B standard / 2,000 B attribution), sampling rates, bot/traffic mix, commercial RUM 1–2 week setup, 1% beacon error rollback trigger, CI variance thresholds, and alert thresholds | `ASSUMPTION:` (design frame / operational starting points) | Body, Lab & References |

## How to cite

- Cite `https://sujeet.pro/foundations-f1-3-core-web-vitals-lab-vs-field/`.
- For thresholds, API behavior, library versions, or CrUX quotas, cite the linked primary documentation (web.dev, Chrome for Developers, W3C, Lighthouse, or `GoogleChrome/web-vitals`) with verification date `2026-12-22`.
- Do not present Northloom traffic volumes, payload byte estimates, or alert thresholds as observed production measurements.

`asOf`: 2026-12-22 · article version 2.
