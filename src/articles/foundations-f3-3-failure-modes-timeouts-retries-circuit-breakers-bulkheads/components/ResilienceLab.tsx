import { useId, useMemo, useRef, useState } from 'react';

type TabId = 'retry-storm' | 'circuit-breaker';
type JitterMode = 'none' | 'equal' | 'full';
type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

interface CallOutcome {
  id: number;
  kind: 'success' | 'error' | 'slow';
  latencyMs: number;
  rejectedByBreaker: boolean;
}

interface BreakerLogEntry {
  id: number;
  message: string;
  tone: 'healthy' | 'degraded' | 'failed' | 'accent';
}

const NORTHLOOM_CHECKOUT_PEAK_PER_MIN = 1_000;
const NORTHLOOM_CATALOG_PEAK_PER_MIN = 100_000;
const RETRY_BUDGET_RATIO = 0.1; // Google SRE: retries / (requests + retries) < 0.10
const RETRY_BUDGET_MAX_MULTIPLIER = 1 / (1 - RETRY_BUDGET_RATIO); // ~1.1111x per hop
const SLOW_CALL_THRESHOLD_MS = 2_000;
const CONTENDING_CLIENTS = 100;
const WAVE_SLOTS = 10;

const LAB_CSS = `
.sp-res-lab {
  margin: 1.8rem 0;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
  overflow: hidden;
}
.sp-res-head {
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
}
.sp-res-kicker {
  margin: 0 0 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--sp-accent);
}
.sp-res-title {
  margin: 0 0 6px;
  font-size: 1.18rem;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--sp-ink);
}
.sp-res-sub {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--sp-ink-secondary);
  max-width: var(--sp-measure);
}
.sp-res-tablist {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 20px 0;
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-surface);
}
.sp-res-tab {
  padding: 10px 14px;
  margin-bottom: -1px;
  border: 1px solid transparent;
  border-bottom: 2px solid transparent;
  border-radius: var(--sp-radius-sm) var(--sp-radius-sm) 0 0;
  background: transparent;
  color: var(--sp-ink-secondary);
  font-size: 0.88rem;
  font-weight: 600;
}
.sp-res-tab:hover {
  color: var(--sp-ink);
  background: var(--sp-surface-subtle);
}
.sp-res-tab[aria-selected="true"] {
  color: var(--sp-ink);
  border-bottom-color: var(--sp-accent);
  background: var(--sp-surface-subtle);
}
.sp-res-panel {
  padding: 18px 20px 20px;
}
.sp-res-panel[hidden] {
  display: none;
}
.sp-res-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}
@media (max-width: 720px) {
  .sp-res-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.sp-res-control {
  display: grid;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-res-label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.sp-res-control-fs {
  margin: 0;
  min-width: 0;
}
.sp-res-legend-block {
  float: left;
  width: 100%;
  padding: 0;
  margin: 0 0 2px;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--sp-ink);
}
.sp-res-pair-grid {
  clear: both;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.sp-res-pair-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.sp-res-pair-label {
  font-size: 0.78rem;
  color: var(--sp-ink-secondary);
}
.sp-res-status {
  margin: 0 0 14px;
  padding: 8px 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.76rem;
  color: var(--sp-ink-secondary);
}
.sp-res-label {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--sp-ink);
}
.sp-res-hint {
  font-size: 0.76rem;
  color: var(--sp-ink-secondary);
}
.sp-res-num-input {
  width: 76px;
  padding: 4px 8px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-family: var(--sp-font-mono);
  font-size: 0.84rem;
  text-align: right;
}
.sp-res-range {
  width: 100%;
  accent-color: var(--sp-accent);
}
.sp-res-inline-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  padding: 12px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-res-fieldset {
  margin: 0;
  padding: 0;
  border: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.sp-res-legend {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--sp-ink-secondary);
  margin-right: 6px;
}
.sp-res-seg-btn {
  padding: 5px 11px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-size: 0.8rem;
  font-weight: 600;
}
.sp-res-seg-btn[aria-pressed="true"] {
  background: var(--sp-accent);
  border-color: var(--sp-accent);
  color: var(--sp-bg);
}
.sp-res-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--sp-ink);
  cursor: pointer;
}
.sp-res-toggle input {
  width: 17px;
  height: 17px;
  accent-color: var(--sp-accent);
}
.sp-res-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}
@media (max-width: 820px) {
  .sp-res-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 480px) {
  .sp-res-metrics {
    grid-template-columns: minmax(0, 1fr);
  }
}
.sp-res-metric {
  padding: 12px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-bg);
}
.sp-res-metric[data-sp-tone="failed"] {
  border-color: var(--sp-status-failed);
  background: var(--sp-status-failed-soft);
}
.sp-res-metric[data-sp-tone="degraded"] {
  border-color: var(--sp-status-degraded);
  background: var(--sp-status-degraded-soft);
}
.sp-res-metric[data-sp-tone="healthy"] {
  border-color: var(--sp-status-healthy);
  background: var(--sp-status-healthy-soft);
}
.sp-res-metric-label {
  display: block;
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
  margin-bottom: 4px;
}
.sp-res-metric-val {
  display: block;
  font-family: var(--sp-font-mono);
  font-size: 1.24rem;
  font-weight: 700;
  line-height: 1.2;
  color: var(--sp-ink);
}
.sp-res-metric-note {
  display: block;
  margin-top: 3px;
  font-size: 0.76rem;
  color: var(--sp-ink-secondary);
}
.sp-res-box {
  padding: 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-bg);
  margin-bottom: 14px;
}
.sp-res-box-title {
  margin: 0 0 8px;
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--sp-ink);
}
.sp-res-wave {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 6px;
  align-items: end;
  height: 92px;
  padding-top: 8px;
}
.sp-res-bar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  height: 100%;
}
.sp-res-bar {
  width: 100%;
  min-height: 3px;
  border-radius: 4px 4px 0 0;
  background: var(--sp-accent);
}
.sp-res-bar[data-sp-spike="true"] {
  background: var(--sp-status-failed);
}
.sp-res-bar-val {
  font-family: var(--sp-font-mono);
  font-size: 0.68rem;
  color: var(--sp-ink-secondary);
}
.sp-res-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
}
.sp-res-table {
  display: table;
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}
.sp-res-table th,
.sp-res-table td {
  padding: 8px 12px;
  border-top: 1px solid var(--sp-border);
  text-align: left;
  vertical-align: top;
}
.sp-res-table thead th {
  border-top: 0;
  background: var(--sp-surface-subtle);
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--sp-ink-secondary);
}
.sp-res-state-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface-subtle);
  margin-bottom: 14px;
}
.sp-res-state-banner[data-sp-state="CLOSED"] {
  border-color: var(--sp-status-healthy);
  background: var(--sp-status-healthy-soft);
}
.sp-res-state-banner[data-sp-state="OPEN"] {
  border-color: var(--sp-status-failed);
  background: var(--sp-status-failed-soft);
}
.sp-res-state-banner[data-sp-state="HALF_OPEN"] {
  border-color: var(--sp-status-degraded);
  background: var(--sp-status-degraded-soft);
}
.sp-res-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  font-family: var(--sp-font-mono);
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--sp-ink);
}
.sp-res-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.sp-res-btn {
  padding: 7px 13px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-size: 0.84rem;
  font-weight: 600;
}
.sp-res-btn:hover:not(:disabled) {
  border-color: var(--sp-accent);
  background: var(--sp-surface-subtle);
}
.sp-res-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.sp-res-btn-primary {
  background: var(--sp-accent);
  border-color: var(--sp-accent);
  color: var(--sp-bg);
}
.sp-res-btn-primary:hover:not(:disabled) {
  background: var(--sp-accent-hover);
  border-color: var(--sp-accent-hover);
}
.sp-res-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sp-res-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  font-family: var(--sp-font-mono);
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--sp-ink);
  background: var(--sp-surface);
}
.sp-res-pill[data-sp-kind="success"] {
  border-color: var(--sp-status-healthy);
  background: var(--sp-status-healthy-soft);
}
.sp-res-pill[data-sp-kind="error"] {
  border-color: var(--sp-status-failed);
  background: var(--sp-status-failed-soft);
}
.sp-res-pill[data-sp-kind="slow"] {
  border-color: var(--sp-status-degraded);
  background: var(--sp-status-degraded-soft);
}
.sp-res-log {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.76rem;
}
.sp-res-log li {
  padding: 6px 10px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  color: var(--sp-ink);
}
.sp-res-log li[data-sp-tone="failed"] {
  border-left: 3px solid var(--sp-status-failed);
}
.sp-res-log li[data-sp-tone="degraded"] {
  border-left: 3px solid var(--sp-status-degraded);
}
.sp-res-log li[data-sp-tone="healthy"] {
  border-left: 3px solid var(--sp-status-healthy);
}
.sp-res-log li[data-sp-tone="accent"] {
  border-left: 3px solid var(--sp-accent);
}
.sp-res-footnote {
  margin: 12px 0 0;
  font-size: 0.76rem;
  line-height: 1.5;
  color: var(--sp-ink-secondary);
}
`;

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function expectedAttemptsPerHop(retries: number, errorRatePct: number): number {
  const p = Math.min(1, Math.max(0, errorRatePct / 100));
  if (retries <= 0 || p === 0) return 1;
  if (p === 1) return 1 + retries;
  // Geometric sum: 1 + p + p^2 + ... + p^r
  return (1 - Math.pow(p, retries + 1)) / (1 - p);
}

/** Deterministic PRNG (Mulberry32) so wave distribution renders identically on SSR and client. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildRetryWaveBuckets(mode: JitterMode): { buckets: number[]; peakSlot: number; label: string } {
  const buckets = new Array<number>(WAVE_SLOTS).fill(0);
  if (mode === 'none') {
    buckets[9] = CONTENDING_CLIENTS;
    return {
      buckets,
      peakSlot: CONTENDING_CLIENTS,
      label: 'All 100 clients sleep for the exact full delay (slot 10) and strike together.',
    };
  }
  const rng = seededRandom(mode === 'equal' ? 4219 : 7331);
  for (let i = 0; i < CONTENDING_CLIENTS; i += 1) {
    const u = mode === 'equal' ? 0.5 + rng() * 0.5 : rng();
    const slot = Math.min(WAVE_SLOTS - 1, Math.floor(u * WAVE_SLOTS));
    buckets[slot] = (buckets[slot] ?? 0) + 1;
  }
  const peakSlot = Math.max(...buckets);
  return {
    buckets,
    peakSlot,
    label:
      mode === 'equal'
        ? 'Equal jitter constrains 100 clients to the upper half of the window (slots 6–10), halving spread.'
        : 'Full jitter spreads 100 clients across all 10 slots (0 to calculated delay), minimizing peak arrival rate.',
  };
}

function fmtNum(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

function fmtMultiplier(value: number): string {
  if (value >= 100) return `${Math.round(value).toLocaleString('en-US')}×`;
  if (Number.isInteger(value)) return `${value}×`;
  return `${value.toFixed(2)}×`;
}

export default function ResilienceLab() {
  const baseId = useId();
  const retryTabRef = useRef<HTMLButtonElement>(null);
  const breakerTabRef = useRef<HTMLButtonElement>(null);

  const [activeTab, setActiveTab] = useState<TabId>('retry-storm');

  // --- Tab 1: Retry Storm Calculator state (string drafts for numeric inputs) ---
  const [hopsDraft, setHopsDraft] = useState('3');
  const [retriesDraft, setRetriesDraft] = useState('3');
  const [errorRateDraft, setErrorRateDraft] = useState('30');
  const [budgetEnabled, setBudgetEnabled] = useState(false);
  const [jitterMode, setJitterMode] = useState<JitterMode>('none');

  const hops = clampInt(hopsDraft, 1, 5, 3);
  const retries = clampInt(retriesDraft, 0, 5, 3);
  const errorRatePct = clampInt(errorRateDraft, 0, 100, 30);

  const retryMath = useMemo(() => {
    const worstPerHop = 1 + retries;
    const worstUncapped = Math.pow(worstPerHop, hops);
    const worstBudgeted = Math.pow(Math.min(worstPerHop, RETRY_BUDGET_MAX_MULTIPLIER), hops);
    const activeWorst = budgetEnabled ? worstBudgeted : worstUncapped;

    const expectedPerHopUncapped = expectedAttemptsPerHop(retries, errorRatePct);
    const expectedPerHopActive = budgetEnabled
      ? Math.min(expectedPerHopUncapped, RETRY_BUDGET_MAX_MULTIPLIER)
      : expectedPerHopUncapped;
    const expectedTotalUncapped = Math.pow(expectedPerHopUncapped, hops);
    const expectedTotalActive = Math.pow(expectedPerHopActive, hops);

    const checkoutWorstPerMin = NORTHLOOM_CHECKOUT_PEAK_PER_MIN * activeWorst;
    const checkoutExpectedPerMin = NORTHLOOM_CHECKOUT_PEAK_PER_MIN * expectedTotalActive;
    const catalogWorstPerMin = NORTHLOOM_CATALOG_PEAK_PER_MIN * activeWorst;
    const catalogExpectedPerMin = NORTHLOOM_CATALOG_PEAK_PER_MIN * expectedTotalActive;

    const wave = buildRetryWaveBuckets(jitterMode);

    const hopRows = Array.from({ length: hops }, (_, idx) => {
      const hopNum = idx + 1;
      const cumWorstUncapped = Math.pow(worstPerHop, hopNum);
      const cumWorstActive = Math.pow(
        budgetEnabled ? Math.min(worstPerHop, RETRY_BUDGET_MAX_MULTIPLIER) : worstPerHop,
        hopNum,
      );
      const cumExpectedActive = Math.pow(expectedPerHopActive, hopNum);
      return {
        hopNum,
        cumWorstUncapped,
        cumWorstActive,
        cumExpectedActive,
        checkoutWorst: NORTHLOOM_CHECKOUT_PEAK_PER_MIN * cumWorstActive,
      };
    });

    return {
      worstPerHop,
      worstUncapped,
      worstBudgeted,
      activeWorst,
      expectedPerHopUncapped,
      expectedPerHopActive,
      expectedTotalUncapped,
      expectedTotalActive,
      checkoutWorstPerMin,
      checkoutExpectedPerMin,
      catalogWorstPerMin,
      catalogExpectedPerMin,
      wave,
      hopRows,
    };
  }, [hops, retries, errorRatePct, budgetEnabled, jitterMode]);

  // --- Tab 2: Circuit Breaker State Machine state ---
  const [windowSizeDraft, setWindowSizeDraft] = useState('6');
  const [minCallsDraft, setMinCallsDraft] = useState('4');
  const [failureThresholdDraft, setFailureThresholdDraft] = useState('50');
  const [slowRateThresholdDraft, setSlowRateThresholdDraft] = useState('50');
  const [cooldownSecDraft, setCooldownSecDraft] = useState('30');
  const [halfOpenProbesDraft, setHalfOpenProbesDraft] = useState('3');

  const windowSize = clampInt(windowSizeDraft, 3, 20, 6);
  const minCalls = Math.min(windowSize, clampInt(minCallsDraft, 2, 20, 4));
  const failureThresholdPct = clampInt(failureThresholdDraft, 10, 100, 50);
  const slowRateThresholdPct = clampInt(slowRateThresholdDraft, 10, 100, 50);
  const cooldownSec = clampInt(cooldownSecDraft, 5, 120, 30);
  const halfOpenProbes = clampInt(halfOpenProbesDraft, 1, 10, 3);

  const [cbState, setCbState] = useState<BreakerState>('CLOSED');
  const [closedWindow, setClosedWindow] = useState<CallOutcome[]>([]);
  const [halfOpenWindow, setHalfOpenWindow] = useState<CallOutcome[]>([]);
  const [elapsedOpenSec, setElapsedOpenSec] = useState(0);
  const [fastFailCount, setFastFailCount] = useState(0);
  const [totalCalls, setTotalCalls] = useState(0);
  const [nextId, setNextId] = useState(1);
  const [eventLog, setEventLog] = useState<BreakerLogEntry[]>([
    { id: 0, message: 'Breaker initialized in CLOSED state (thresholds ready).', tone: 'healthy' },
  ]);

  const closedErrors = closedWindow.filter((c) => c.kind === 'error').length;
  const closedSlow = closedWindow.filter((c) => c.kind === 'slow').length;
  const closedFailureRate = closedWindow.length > 0 ? Math.round((closedErrors / closedWindow.length) * 100) : 0;
  const closedSlowRate = closedWindow.length > 0 ? Math.round((closedSlow / closedWindow.length) * 100) : 0;

  const halfErrors = halfOpenWindow.filter((c) => c.kind === 'error').length;
  const halfSlow = halfOpenWindow.filter((c) => c.kind === 'slow').length;
  const remainingCooldownSec = Math.max(0, cooldownSec - elapsedOpenSec);

  function appendLog(message: string, tone: BreakerLogEntry['tone'], id: number) {
    setEventLog((prev) => [{ id, message, tone }, ...prev].slice(0, 8));
  }

  function resetBreaker() {
    setCbState('CLOSED');
    setClosedWindow([]);
    setHalfOpenWindow([]);
    setElapsedOpenSec(0);
    setFastFailCount(0);
    setTotalCalls(0);
    setNextId(1);
    setEventLog([{ id: 0, message: 'Breaker reset to CLOSED. Sliding window cleared.', tone: 'healthy' }]);
  }

  function injectCall(kind: 'success' | 'error' | 'slow') {
    const id = nextId;
    setNextId(id + 1);
    setTotalCalls((n) => n + 1);

    if (cbState === 'OPEN') {
      setFastFailCount((n) => n + 1);
      appendLog(
        `Call #${id} (${kind}) rejected locally — OPEN fast-fail (${remainingCooldownSec}s cooldown left).`,
        'failed',
        id,
      );
      return;
    }

    const latencyMs = kind === 'slow' ? 2_500 : kind === 'error' ? 120 : 45;
    const outcome: CallOutcome = { id, kind, latencyMs, rejectedByBreaker: false };

    if (cbState === 'CLOSED') {
      const updated = [...closedWindow, outcome].slice(-windowSize);
      setClosedWindow(updated);
      const errRateRaw = (updated.filter((c) => c.kind === 'error').length / updated.length) * 100;
      const slowRateRaw = (updated.filter((c) => c.kind === 'slow').length / updated.length) * 100;
      const errPct = Math.round(errRateRaw);
      const slowPct = Math.round(slowRateRaw);

      if (updated.length >= minCalls && (errRateRaw >= failureThresholdPct || slowRateRaw >= slowRateThresholdPct)) {
        const triggerReason =
          errRateRaw >= failureThresholdPct
            ? `failure rate ${errPct}% ≥ ${failureThresholdPct}%`
            : `slow-call rate ${slowPct}% ≥ ${slowRateThresholdPct}%`;
        setCbState('OPEN');
        setElapsedOpenSec(0);
        setHalfOpenWindow([]);
        appendLog(
          `Call #${id} (${kind}, ${latencyMs} ms) → CLOSED → OPEN (${triggerReason} across ${updated.length} calls).`,
          'failed',
          id,
        );
      } else {
        appendLog(
          `Call #${id} (${kind}, ${latencyMs} ms) recorded in CLOSED (${updated.length}/${windowSize} window; fail ${errPct}%, slow ${slowPct}%).`,
          kind === 'error' ? 'failed' : kind === 'slow' ? 'degraded' : 'healthy',
          id,
        );
      }
      return;
    }

    // HALF_OPEN
    const probes = [...halfOpenWindow, outcome].slice(0, halfOpenProbes);
    setHalfOpenWindow(probes);

    if (probes.length >= halfOpenProbes) {
      const errRateRaw = (probes.filter((c) => c.kind === 'error').length / probes.length) * 100;
      const slowRateRaw = (probes.filter((c) => c.kind === 'slow').length / probes.length) * 100;
      const errPct = Math.round(errRateRaw);
      const slowPct = Math.round(slowRateRaw);

      if (errRateRaw >= failureThresholdPct || slowRateRaw >= slowRateThresholdPct) {
        const reason =
          errRateRaw >= failureThresholdPct
            ? `probe failure rate ${errPct}% ≥ ${failureThresholdPct}%`
            : `probe slow-call rate ${slowPct}% ≥ ${slowRateThresholdPct}%`;
        setCbState('OPEN');
        setElapsedOpenSec(0);
        setHalfOpenWindow([]);
        appendLog(`Probe #${id} (${kind}) → HALF_OPEN → OPEN (${reason}).`, 'failed', id);
      } else {
        setCbState('CLOSED');
        setClosedWindow([]);
        setHalfOpenWindow([]);
        setElapsedOpenSec(0);
        appendLog(
          `Probe #${id} (${kind}) → HALF_OPEN → CLOSED (probe batch met thresholds (fail ${errPct}%, slow ${slowPct}%)).`,
          'healthy',
          id,
        );
      }
    } else {
      appendLog(
        `Probe #${id} (${kind}, ${latencyMs} ms) recorded in HALF_OPEN (${probes.length}/${halfOpenProbes} probes).`,
        kind === 'error' ? 'failed' : kind === 'slow' ? 'degraded' : 'accent',
        id,
      );
    }
  }

  function advanceCooldown() {
    if (cbState !== 'OPEN') return;
    const id = nextId;
    setNextId(id + 1);
    const nextElapsed = Math.min(cooldownSec, elapsedOpenSec + cooldownSec);
    setElapsedOpenSec(nextElapsed);
    if (nextElapsed >= cooldownSec) {
      setCbState('HALF_OPEN');
      setHalfOpenWindow([]);
      appendLog(
        `Cooldown elapsed (${cooldownSec}s) → OPEN → HALF_OPEN (admitting ${halfOpenProbes} probes).`,
        'degraded',
        id,
      );
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, current: TabId) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const target: TabId = current === 'retry-storm' ? 'circuit-breaker' : 'retry-storm';
      setActiveTab(target);
      if (target === 'retry-storm') retryTabRef.current?.focus();
      else breakerTabRef.current?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveTab('retry-storm');
      retryTabRef.current?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveTab('circuit-breaker');
      breakerTabRef.current?.focus();
    }
  }

  const retryTabId = `${baseId}-tab-retry`;
  const breakerTabId = `${baseId}-tab-breaker`;
  const retryPanelId = `${baseId}-panel-retry`;
  const breakerPanelId = `${baseId}-panel-breaker`;
  const headingId = `${baseId}-heading`;

  return (
    <section
      className="sp-res-lab"
      data-sp-resilience-lab
      data-sp-active-tab={activeTab}
      data-sp-cb-state={cbState}
      data-sp-budget={budgetEnabled ? 'on' : 'off'}
      data-sp-jitter={jitterMode}
      aria-labelledby={headingId}
    >
      <style>{LAB_CSS}</style>

      <header className="sp-res-head">
        <p className="sp-res-kicker">Interactive lab</p>
        <h3 id={headingId} className="sp-res-title">
          Retry Amplification &amp; Circuit Breaker Simulator
        </h3>
        <p className="sp-res-sub">
          Runs offline in your browser. Model how retries multiply across hops at Northloom peak traffic, then step a count-based circuit breaker through CLOSED, OPEN, and HALF_OPEN transitions.
        </p>
      </header>

      <div className="sp-res-tablist" role="tablist" aria-label="Resilience simulator modes">
        <button
          ref={retryTabRef}
          id={retryTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'retry-storm'}
          aria-controls={retryPanelId}
          tabIndex={activeTab === 'retry-storm' ? 0 : -1}
          className="sp-res-tab"
          onClick={() => setActiveTab('retry-storm')}
          onKeyDown={(e) => handleTabKeyDown(e, 'retry-storm')}
        >
          Retry Storm Calculator
        </button>
        <button
          ref={breakerTabRef}
          id={breakerTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'circuit-breaker'}
          aria-controls={breakerPanelId}
          tabIndex={activeTab === 'circuit-breaker' ? 0 : -1}
          className="sp-res-tab"
          onClick={() => setActiveTab('circuit-breaker')}
          onKeyDown={(e) => handleTabKeyDown(e, 'circuit-breaker')}
        >
          Circuit Breaker State Machine
        </button>
      </div>

      {/* ---------- TAB 1: RETRY STORM CALCULATOR ---------- */}
      <div
        id={retryPanelId}
        role="tabpanel"
        aria-labelledby={retryTabId}
        hidden={activeTab !== 'retry-storm'}
        className="sp-res-panel"
      >
        <div className="sp-res-grid">
          <div className="sp-res-control">
            <div className="sp-res-label-row">
              <label htmlFor={`${baseId}-hops`} className="sp-res-label">
                Service hops (h)
              </label>
              <input
                id={`${baseId}-hops-num`}
                type="text"
                inputMode="numeric"
                aria-label="Service hops numeric value"
                className="sp-res-num-input"
                value={hopsDraft}
                onChange={(e) => setHopsDraft(e.target.value)}
                onBlur={() => setHopsDraft(String(hops))}
              />
            </div>
            <input
              id={`${baseId}-hops`}
              type="range"
              min={1}
              max={5}
              step={1}
              className="sp-res-range"
              value={hops}
              onChange={(e) => setHopsDraft(e.target.value)}
            />
            <span className="sp-res-hint">Call chain depth retrying independently (1–5 hops).</span>
          </div>

          <div className="sp-res-control">
            <div className="sp-res-label-row">
              <label htmlFor={`${baseId}-retries`} className="sp-res-label">
                Retries per hop (r)
              </label>
              <input
                id={`${baseId}-retries-num`}
                type="text"
                inputMode="numeric"
                aria-label="Retries per hop numeric value"
                className="sp-res-num-input"
                value={retriesDraft}
                onChange={(e) => setRetriesDraft(e.target.value)}
                onBlur={() => setRetriesDraft(String(retries))}
              />
            </div>
            <input
              id={`${baseId}-retries`}
              type="range"
              min={0}
              max={5}
              step={1}
              className="sp-res-range"
              value={retries}
              onChange={(e) => setRetriesDraft(e.target.value)}
            />
            <span className="sp-res-hint">Total attempts per hop = 1 + r ({1 + retries} attempts).</span>
          </div>

          <div className="sp-res-control">
            <div className="sp-res-label-row">
              <label htmlFor={`${baseId}-err`} className="sp-res-label">
                Downstream error rate (%)
              </label>
              <input
                id={`${baseId}-err-num`}
                type="text"
                inputMode="numeric"
                aria-label="Downstream error rate percentage"
                className="sp-res-num-input"
                value={errorRateDraft}
                onChange={(e) => setErrorRateDraft(e.target.value)}
                onBlur={() => setErrorRateDraft(String(errorRatePct))}
              />
            </div>
            <input
              id={`${baseId}-err`}
              type="range"
              min={0}
              max={100}
              step={5}
              className="sp-res-range"
              value={errorRatePct}
              onChange={(e) => setErrorRateDraft(e.target.value)}
            />
            <span className="sp-res-hint">Probability each attempt fails and triggers a retry.</span>
          </div>

          <div className="sp-res-control">
            <label className="sp-res-toggle">
              <input
                type="checkbox"
                checked={budgetEnabled}
                onChange={(e) => setBudgetEnabled(e.target.checked)}
              />
              <span>Enforce 10% retry budget cap per hop</span>
            </label>
            <span className="sp-res-hint">
              Google SRE formula: retries / (requests + retries) &lt; 0.10 caps each hop at 1 / 0.90 ≈ 1.11× incoming traffic.
            </span>
          </div>
        </div>

        <div className="sp-res-inline-controls">
          <fieldset className="sp-res-fieldset">
            <legend className="sp-res-legend">Backoff jitter mode</legend>
            {(['none', 'equal', 'full'] as JitterMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className="sp-res-seg-btn"
                aria-pressed={jitterMode === mode}
                onClick={() => setJitterMode(mode)}
              >
                {mode === 'none' ? 'None' : mode === 'equal' ? 'Equal' : 'Full'}
              </button>
            ))}
          </fieldset>
          <span className="sp-res-hint">
            Peak arrival concentration (100 contending clients):{' '}
            <strong>{retryMath.wave.peakSlot} clients/slot</strong>
          </span>
        </div>

        <p role="status" className="sp-res-status">
          Worst-case {fmtMultiplier(retryMath.activeWorst)} · Checkout peak {fmtNum(retryMath.checkoutWorstPerMin)}/min · Catalog peak {fmtNum(retryMath.catalogWorstPerMin)}/min · Jitter peak {retryMath.wave.peakSlot} clients/slot.
        </p>

        <div className="sp-res-metrics">
          <div
            className="sp-res-metric"
            data-sp-tone={retryMath.activeWorst > 8 ? 'failed' : retryMath.activeWorst > 2 ? 'degraded' : 'healthy'}
          >
            <span className="sp-res-metric-label">Worst-case multiplier</span>
            <span className="sp-res-metric-val" data-sp-metric="worst-case-amp">
              {fmtMultiplier(retryMath.activeWorst)}
            </span>
            <span className="sp-res-metric-note">
              {budgetEnabled
                ? `Budgeted (1.11^${hops}) vs ${fmtMultiplier(retryMath.worstUncapped)} uncapped`
                : `(1 + ${retries})^${hops} across ${hops} hop${hops === 1 ? '' : 's'}`}
            </span>
          </div>

          <div
            className="sp-res-metric"
            data-sp-tone={retryMath.expectedTotalActive > 3 ? 'failed' : retryMath.expectedTotalActive > 1.5 ? 'degraded' : 'healthy'}
          >
            <span className="sp-res-metric-label">Expected @ {errorRatePct}% error</span>
            <span className="sp-res-metric-val" data-sp-metric="expected-amp">
              {fmtMultiplier(retryMath.expectedTotalActive)}
            </span>
            <span className="sp-res-metric-note">
              {fmtMultiplier(retryMath.expectedPerHopActive)} per hop (uncapped total: {fmtMultiplier(retryMath.expectedTotalUncapped)})
            </span>
          </div>

          <div className="sp-res-metric">
            <span className="sp-res-metric-label">Checkout peak (1,000/min)</span>
            <span className="sp-res-metric-val" data-sp-metric="checkout-worst-load">
              {fmtNum(retryMath.checkoutWorstPerMin)} / min
            </span>
            <span className="sp-res-metric-note">
              Expected at {errorRatePct}% error: {fmtNum(retryMath.checkoutExpectedPerMin)} / min
            </span>
          </div>

          <div className="sp-res-metric">
            <span className="sp-res-metric-label">Catalog peak (100,000/min)</span>
            <span className="sp-res-metric-val" data-sp-metric="catalog-worst-load">
              {fmtNum(retryMath.catalogWorstPerMin)} / min
            </span>
            <span className="sp-res-metric-note">
              Expected at {errorRatePct}% error: {fmtNum(retryMath.catalogExpectedPerMin)} / min
            </span>
          </div>
        </div>

        <div className="sp-res-box">
          <p className="sp-res-box-title">
            Retry arrival distribution across 10 delay slots (100 clients, bars scaled to peak slot: {retryMath.wave.peakSlot})
          </p>
          <div className="sp-res-wave" role="img" aria-label={retryMath.wave.label}>
            {retryMath.wave.buckets.map((count, idx) => {
              const heightPct = retryMath.wave.peakSlot > 0 ? Math.max(4, Math.round((count / retryMath.wave.peakSlot) * 100)) : 4;
              const isSpike = count >= 35;
              return (
                <div key={idx} className="sp-res-bar-col">
                  <span className="sp-res-bar-val">{count}</span>
                  <div
                    className="sp-res-bar"
                    data-sp-spike={isSpike ? 'true' : 'false'}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <p className="sp-res-footnote">{retryMath.wave.label}</p>
        </div>

        <div className="sp-res-table-wrap" role="region" tabIndex={0} aria-label="Per-hop retry amplification breakdown">
          <table className="sp-res-table">
            <thead>
              <tr>
                <th scope="col">Hop</th>
                <th scope="col">Uncapped worst-case</th>
                <th scope="col">Active worst-case</th>
                <th scope="col">Expected @ {errorRatePct}% error</th>
                <th scope="col">Northloom checkout worst-case</th>
              </tr>
            </thead>
            <tbody>
              {retryMath.hopRows.map((row) => (
                <tr key={row.hopNum}>
                  <td>Hop {row.hopNum}</td>
                  <td className="sp-mono">{fmtMultiplier(row.cumWorstUncapped)}</td>
                  <td className="sp-mono">{fmtMultiplier(row.cumWorstActive)}</td>
                  <td className="sp-mono">{fmtMultiplier(row.cumExpectedActive)}</td>
                  <td className="sp-mono">{fmtNum(row.checkoutWorst)} / min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="sp-res-footnote">
          Northloom baselines: 1,000 checkouts/min peak and 100,000 page views/min peak (<code>ASSUMPTION:</code> design frame). Worst-case assumes every attempt fails until retries exhaust; expected assumes independent failures per attempt.
        </p>
      </div>

      {/* ---------- TAB 2: CIRCUIT BREAKER STATE MACHINE ---------- */}
      <div
        id={breakerPanelId}
        role="tabpanel"
        aria-labelledby={breakerTabId}
        hidden={activeTab !== 'circuit-breaker'}
        className="sp-res-panel"
      >
        <div className="sp-res-state-banner" data-sp-state={cbState}>
          <div>
            <span className="sp-res-metric-label">Current breaker state</span>
            <span className="sp-res-badge" data-sp-metric="cb-state">
              {cbState}
            </span>
          </div>
          <div className="sp-res-hint">
            {cbState === 'CLOSED' &&
              `Window ${closedWindow.length}/${windowSize} (min ${minCalls} to evaluate) · Fail ${closedFailureRate}% (trip ≥ ${failureThresholdPct}%) · Slow ${closedSlowRate}% (trip ≥ ${slowRateThresholdPct}%)`}
            {cbState === 'OPEN' &&
              `Fast-failing calls locally. Cooldown remaining: ${remainingCooldownSec}s of ${cooldownSec}s.`}
            {cbState === 'HALF_OPEN' &&
              `Probing recovery: ${halfOpenWindow.length}/${halfOpenProbes} probes completed (errors ${halfErrors}, slow ${halfSlow}).`}
          </div>
        </div>

        <p role="status" className="sp-res-status">
          State: {cbState}. {eventLog[0]?.message ?? ''}
        </p>

        <div className="sp-res-grid">
          <fieldset className="sp-res-control sp-res-control-fs">
            <legend className="sp-res-legend-block">Window &amp; minimum calls</legend>
            <div className="sp-res-pair-grid">
              <label className="sp-res-pair-item" htmlFor={`${baseId}-cb-win`}>
                <span className="sp-res-pair-label">Sliding window</span>
                <input
                  id={`${baseId}-cb-win`}
                  type="text"
                  inputMode="numeric"
                  className="sp-res-num-input"
                  value={windowSizeDraft}
                  onChange={(e) => setWindowSizeDraft(e.target.value)}
                  onBlur={() => setWindowSizeDraft(String(windowSize))}
                />
              </label>
              <label className="sp-res-pair-item" htmlFor={`${baseId}-cb-min`}>
                <span className="sp-res-pair-label">Min calls</span>
                <input
                  id={`${baseId}-cb-min`}
                  type="text"
                  inputMode="numeric"
                  className="sp-res-num-input"
                  value={minCallsDraft}
                  onChange={(e) => setMinCallsDraft(e.target.value)}
                  onBlur={() => setMinCallsDraft(String(minCalls))}
                />
              </label>
            </div>
            <span className="sp-res-hint">
              Count-based window (Resilience4j library defaults are 100 / 100; reduced here for rapid stepping).
            </span>
          </fieldset>

          <fieldset className="sp-res-control sp-res-control-fs">
            <legend className="sp-res-legend-block">Trip thresholds (%)</legend>
            <div className="sp-res-pair-grid">
              <label className="sp-res-pair-item" htmlFor={`${baseId}-cb-fail`}>
                <span className="sp-res-pair-label">Failure %</span>
                <input
                  id={`${baseId}-cb-fail`}
                  type="text"
                  inputMode="numeric"
                  className="sp-res-num-input"
                  value={failureThresholdDraft}
                  onChange={(e) => setFailureThresholdDraft(e.target.value)}
                  onBlur={() => setFailureThresholdDraft(String(failureThresholdPct))}
                />
              </label>
              <label className="sp-res-pair-item" htmlFor={`${baseId}-cb-slow`}>
                <span className="sp-res-pair-label">Slow-call %</span>
                <input
                  id={`${baseId}-cb-slow`}
                  type="text"
                  inputMode="numeric"
                  className="sp-res-num-input"
                  value={slowRateThresholdDraft}
                  onChange={(e) => setSlowRateThresholdDraft(e.target.value)}
                  onBlur={() => setSlowRateThresholdDraft(String(slowRateThresholdPct))}
                />
              </label>
            </div>
            <span className="sp-res-hint">
              Slow call threshold: ≥ {SLOW_CALL_THRESHOLD_MS.toLocaleString('en-US')} ms (simulated slow call = 2,500 ms).
            </span>
          </fieldset>

          <div className="sp-res-control">
            <div className="sp-res-label-row">
              <label htmlFor={`${baseId}-cb-cool`} className="sp-res-label">
                Open cooldown (s)
              </label>
              <input
                id={`${baseId}-cb-cool`}
                type="text"
                inputMode="numeric"
                className="sp-res-num-input"
                value={cooldownSecDraft}
                onChange={(e) => setCooldownSecDraft(e.target.value)}
                onBlur={() => setCooldownSecDraft(String(cooldownSec))}
              />
            </div>
            <span className="sp-res-hint">Duration in OPEN before admitting half-open probes.</span>
          </div>

          <div className="sp-res-control">
            <div className="sp-res-label-row">
              <label htmlFor={`${baseId}-cb-probes`} className="sp-res-label">
                Half-open probes
              </label>
              <input
                id={`${baseId}-cb-probes`}
                type="text"
                inputMode="numeric"
                className="sp-res-num-input"
                value={halfOpenProbesDraft}
                onChange={(e) => setHalfOpenProbesDraft(e.target.value)}
                onBlur={() => setHalfOpenProbesDraft(String(halfOpenProbes))}
              />
            </div>
            <span className="sp-res-hint">Permitted test calls before re-evaluating (Resilience4j default: 10).</span>
          </div>
        </div>

        <div className="sp-res-actions" role="group" aria-label="Circuit breaker injection controls">
          <button type="button" className="sp-res-btn" onClick={() => injectCall('success')}>
            Send Success (45 ms)
          </button>
          <button type="button" className="sp-res-btn" onClick={() => injectCall('error')}>
            Send Error (503)
          </button>
          <button type="button" className="sp-res-btn" onClick={() => injectCall('slow')}>
            Send Slow Call (2,500 ms)
          </button>
          <button
            type="button"
            className="sp-res-btn sp-res-btn-primary"
            onClick={advanceCooldown}
            disabled={cbState !== 'OPEN'}
          >
            Advance Cooldown (+{cooldownSec}s)
          </button>
          <button type="button" className="sp-res-btn" onClick={resetBreaker}>
            Reset
          </button>
        </div>

        <div className="sp-res-metrics">
          <div className="sp-res-metric">
            <span className="sp-res-metric-label">Total calls</span>
            <span className="sp-res-metric-val" data-sp-metric="cb-total">
              {totalCalls}
            </span>
            <span className="sp-res-metric-note">Injected since reset</span>
          </div>
          <div className="sp-res-metric" data-sp-tone={fastFailCount > 0 ? 'failed' : undefined}>
            <span className="sp-res-metric-label">Fast-failed (OPEN)</span>
            <span className="sp-res-metric-val" data-sp-metric="cb-fast-fail">
              {fastFailCount}
            </span>
            <span className="sp-res-metric-note">Blocked before downstream</span>
          </div>
          <div className="sp-res-metric">
            <span className="sp-res-metric-label">Window failure rate</span>
            <span className="sp-res-metric-val" data-sp-metric="cb-fail-rate">
              {cbState === 'HALF_OPEN'
                ? `${halfOpenWindow.length > 0 ? Math.round((halfErrors / halfOpenWindow.length) * 100) : 0}%`
                : `${closedFailureRate}%`}
            </span>
            <span className="sp-res-metric-note">Trip threshold: ≥ {failureThresholdPct}%</span>
          </div>
          <div className="sp-res-metric">
            <span className="sp-res-metric-label">Window slow-call rate</span>
            <span className="sp-res-metric-val" data-sp-metric="cb-slow-rate">
              {cbState === 'HALF_OPEN'
                ? `${halfOpenWindow.length > 0 ? Math.round((halfSlow / halfOpenWindow.length) * 100) : 0}%`
                : `${closedSlowRate}%`}
            </span>
            <span className="sp-res-metric-note">Trip threshold: ≥ {slowRateThresholdPct}%</span>
          </div>
        </div>

        <div className="sp-res-box">
          <p className="sp-res-box-title">
            {cbState === 'HALF_OPEN'
              ? `Half-open probe window (${halfOpenWindow.length}/${halfOpenProbes})`
              : `Closed sliding window (${closedWindow.length}/${windowSize})`}
          </p>
          <div className="sp-res-pills">
            {(cbState === 'HALF_OPEN' ? halfOpenWindow : closedWindow).length === 0 ? (
              <span className="sp-res-hint">No outcomes recorded in the active window yet.</span>
            ) : (
              (cbState === 'HALF_OPEN' ? halfOpenWindow : closedWindow).map((item) => (
                <span key={item.id} className="sp-res-pill" data-sp-kind={item.kind}>
                  #{item.id} {item.kind === 'success' ? 'OK' : item.kind === 'error' ? '503' : 'SLOW'}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="sp-res-box">
          <p className="sp-res-box-title">Transition &amp; event log</p>
          <ul className="sp-res-log">
            {eventLog.map((entry) => (
              <li key={entry.id} data-sp-tone={entry.tone}>
                {entry.message}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
