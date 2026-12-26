# Notes for LLM consumers: Load testing and capacity planning

## Scope

Self-contained published article (`archetype: "standard"`, `primarySeries: "foundations"`, `version: 2`, published/updated `2026-12-22`). Covers hypothesis-driven load testing across six test families (smoke, average load, stress, spike, soak, breakpoint), open vs closed workload models and coordinated omission, Grafana k6 v2 architecture, executors, metrics, and CI gating, queueing and scalability laws (Little's Law, M/M/1, Pollaczek-Khinchine, Kingman, Amdahl, Universal Scalability Law, fan-out tail amplification), capacity estimation arithmetic, the Northloom 20K avg / 100K peak page views/min worked example, test-data isolation, failure modes, rollout/canary checks, day-2 capacity review loop, and glossary.

Includes the deterministic client-side React island `components/CapacityLab.tsx` (`<CapacityLab client:visible />`).

## Verified facts and legacy corrections (as of 2026-12-22)

- **Grafana k6 v2.0.0** (released `2026-05-11`) removed the `externally-controlled` executor along with `k6 pause`, `k6 resume`, `k6 scale`, and `k6 status`. k6 v2 ships **six** built-in executors (`shared-iterations`, `per-vu-iterations`, `constant-vus`, `ramping-vus`, `constant-arrival-rate`, `ramping-arrival-rate`), not seven.
- **k6 exit codes (v2.0+):** `0` finished with passing thresholds, `99` threshold breach, `97` non-threshold Grafana Cloud abort (user/system/timeout/script error; previously `0` in v1).
- **k6 v1.0.0** release date is `2025-05-07` (GrafanaCON 2025). `k6/websockets` stabilized in `v1.6.0` (Feb 2026). Latest verified v2.x release note referenced: `v2.3.0` (`2026-09-21`, adds `--scenario` and `K6_PROMETHEUS_RW_LABELS`).
- **k6 `running-large-tests` conversion correction:** Grafana's guide writes `"100,000-300,000 requests per second (6-12M requests per minute)"`; exact arithmetic gives `300,000 × 60 = 18M req/min` (not 12M).
- **IEC 80000-13 unit correction:** `1 GB = 10⁹ B` is `6.87%` smaller than `1 GiB = 2³⁰ B` (`1 GiB` is `7.37%` larger). `1 TB = 10¹² B` is `9.05%` smaller than `1 TiB = 2⁴⁰ B` (`1 TiB` is `9.95%` larger). Commonly misquoted as ~7%, which conflates TB/TiB with the GB/GiB gap.
- **86,400 rule correction:** Dividing daily volume by `10⁵` instead of `86,400` yields an estimate `13.6%` lower than the true value (equivalently, the true value is `15.7%` higher than the shortcut).
- **Legacy video-streaming upload math correction:** `500,000 × 5 min (300 s) × 4 Mbps (0.5 MB/s) = 75 TB/day` raw (150 MB per video), not `750 TB/day`; 10 equal-bitrate renditions would be `750 TB/day` (`273.75 PB/year`), not `7.5 PB/day` (`2.7 EB/year`).
- **Queueing distinction:** M/M/1 total response time `R = S / (1 − ρ)` (factor `1/(1−ρ)`) vs queueing wait time `W_q = S · ρ / (1 − ρ)` (factor `ρ/(1−ρ)`). Explicitly labelled as an illustrative single-server Markovian model, not a production latency prediction.

## Key assumptions (`ASSUMPTION:`)

- Northloom is a fictional direct-to-consumer brand used solely for the worked design frame: `50M MAU` and `20,000` avg page views/min are supplied by the editorial design frame; `5×` peak (`100,000` pv/min), `20K SKUs` / `100K variants`, `6` dynamic requests per page view, `80%` shared-cache hit ratio, `50 ms` mean origin service time, `70%` target max utilization, `25 KB` average dynamic payload, `1 KB` log record, and `4 KB` variant JSON are `ASSUMPTION:` values.
- No production measurements or vendor cloud pricing are claimed.

## How to cite

- Cite `https://sujeet.pro/foundations-f7-4-load-testing-and-capacity-planning/` for the synthesis and worked Northloom model.
- For k6 behavior, queueing theorems, or unit standards, cite the primary sources linked in the article's References section (as-of date `2026-12-22`).
