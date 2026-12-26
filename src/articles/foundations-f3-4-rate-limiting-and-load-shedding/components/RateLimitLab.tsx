import { useId, useMemo, useRef, useState } from 'react';

type PatternId = 'steady' | 'boundary-spike' | 'sustained-flood' | 'bursty-checkout';
type AlgoId = 'token-bucket' | 'fixed-window' | 'sliding-window' | 'leaky-bucket';

interface AlgoSummary {
  id: AlgoId;
  label: string;
  shortLabel: string;
  modelNote: string;
  allowed: number;
  rejected: number;
  queuedEnd: number;
  perTickIn: number[];
  perTickOut: number[];
  perTickRejected: number[];
  maxWindowOut: number;
  boundaryRatio: number;
  peakTickOut: number;
}

interface PatternSpec {
  id: PatternId;
  label: string;
  shortLabel: string;
  description: string;
  build: (limit: number, windowTicks: number) => number[];
}

const TOTAL_WINDOWS = 2;
const DEFAULT_WINDOW_TICKS = 12; // 24 ticks total: W1 = [0..11], W2 = [12..23]
const LIMIT_MIN = 4;
const LIMIT_MAX = 60;
const BURST_MIN = 2;
const BURST_MAX = 60;
const WINDOW_SEC_MIN = 10;
const WINDOW_SEC_MAX = 120;

const LAB_CSS = `
.sp-rl-lab {
  margin: 1.8rem 0;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
  overflow: hidden;
}
.sp-rl-head {
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
}
.sp-rl-kicker {
  margin: 0 0 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--sp-accent);
}
.sp-rl-title {
  margin: 0 0 6px;
  font-size: 1.18rem;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--sp-ink);
}
.sp-rl-sub {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--sp-ink-secondary);
  max-width: var(--sp-measure);
}
.sp-rl-body {
  padding: 18px 20px 20px;
}
.sp-rl-pattern-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}
.sp-rl-pattern-btn {
  padding: 7px 12px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink-secondary);
  font-size: 0.85rem;
  font-weight: 600;
}
.sp-rl-pattern-btn:hover {
  color: var(--sp-ink);
  background: var(--sp-surface-subtle);
}
.sp-rl-pattern-btn[aria-pressed="true"] {
  background: var(--sp-accent-soft);
  border-color: var(--sp-accent);
  color: var(--sp-ink);
}
.sp-rl-pattern-note {
  margin: 0 0 16px;
  padding: 10px 12px;
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-border);
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--sp-ink-secondary);
}
.sp-rl-controls {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
@media (max-width: 780px) {
  .sp-rl-controls {
    grid-template-columns: minmax(0, 1fr);
  }
}
.sp-rl-control {
  padding: 12px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-rl-control-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.sp-rl-label {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--sp-ink);
}
.sp-rl-num-input {
  width: 68px;
  padding: 4px 8px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-family: var(--sp-font-mono);
  font-size: 0.84rem;
  text-align: right;
}
.sp-rl-range {
  width: 100%;
  accent-color: var(--sp-accent);
  cursor: pointer;
}
.sp-rl-control-hint {
  margin: 6px 0 0;
  font-size: 0.78rem;
  line-height: 1.35;
  color: var(--sp-ink-secondary);
}
.sp-rl-derived-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 16px;
  padding: 10px 14px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.8rem;
  color: var(--sp-ink-secondary);
}
.sp-rl-derived-bar strong {
  color: var(--sp-ink);
}
.sp-rl-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}
@media (max-width: 720px) {
  .sp-rl-cards {
    grid-template-columns: minmax(0, 1fr);
  }
}
.sp-rl-card {
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
  padding: 14px;
  display: grid;
  gap: 10px;
}
.sp-rl-card[data-sp-exploit="true"] {
  border-color: var(--sp-diff-rm-ink);
}
.sp-rl-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.sp-rl-card-title {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 700;
  color: var(--sp-ink);
}
.sp-rl-card-note {
  margin: 2px 0 0;
  font-size: 0.78rem;
  color: var(--sp-ink-secondary);
}
.sp-rl-badge {
  flex-shrink: 0;
  padding: 3px 8px;
  border-radius: 999px;
  font-family: var(--sp-font-mono);
  font-size: 0.74rem;
  font-weight: 700;
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface-subtle);
  color: var(--sp-ink);
  white-space: nowrap;
}
.sp-rl-badge-ok {
  color: var(--sp-diff-add-ink);
  border-color: var(--sp-diff-add-ink);
  background: var(--sp-status-healthy-soft);
}
.sp-rl-badge-warn {
  color: var(--sp-ink);
  border-color: var(--sp-status-degraded);
  background: var(--sp-status-degraded-soft);
}
.sp-rl-badge-bad {
  color: var(--sp-diff-rm-ink);
  border-color: var(--sp-diff-rm-ink);
  background: var(--sp-status-failed-soft);
}
.sp-rl-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.sp-rl-metric {
  padding: 8px 10px;
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface-subtle);
  border: 1px solid var(--sp-border);
}
.sp-rl-metric-k {
  display: block;
  font-family: var(--sp-font-mono);
  font-size: 0.69rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sp-ink-secondary);
}
.sp-rl-metric-v {
  display: block;
  margin-top: 2px;
  font-family: var(--sp-font-mono);
  font-size: 0.94rem;
  font-weight: 700;
  color: var(--sp-ink);
}
.sp-rl-metric-v.is-add {
  color: var(--sp-diff-add-ink);
}
.sp-rl-metric-v.is-rm {
  color: var(--sp-diff-rm-ink);
}
.sp-rl-svg-wrap {
  width: 100%;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-bg);
  padding: 8px;
}
.sp-rl-svg {
  display: block;
  width: 100%;
  height: auto;
}
.sp-rl-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin: 0 0 14px;
  font-size: 0.8rem;
  color: var(--sp-ink-secondary);
}
.sp-rl-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.sp-rl-swatch {
  width: 11px;
  height: 11px;
  border-radius: 2px;
  display: inline-block;
}
.sp-rl-swatch-ok { background: var(--sp-diff-add-ink); }
.sp-rl-swatch-rm { background: var(--sp-diff-rm-ink); }
.sp-rl-swatch-in { background: var(--sp-border-strong); }
.sp-rl-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
}
.sp-rl-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
  margin: 0;
  display: table;
}
.sp-rl-table th,
.sp-rl-table td {
  padding: 6px 9px;
  border-top: 1px solid var(--sp-border);
  text-align: right;
  white-space: nowrap;
}
.sp-rl-table thead th {
  border-top: 0;
  background: var(--sp-surface-subtle);
  color: var(--sp-ink-secondary);
  font-weight: 600;
}
.sp-rl-table th:first-child,
.sp-rl-table td:first-child {
  text-align: left;
}
.sp-rl-table tr.is-boundary td {
  border-top: 2px dashed var(--sp-accent);
}
.sp-rl-table-caption {
  caption-side: top;
  text-align: left;
  padding: 8px 10px;
  font-family: var(--sp-font-sans);
  font-size: 0.8rem;
  color: var(--sp-ink-secondary);
  background: var(--sp-surface-subtle);
  border-bottom: 1px solid var(--sp-border);
}
.sp-rl-footer {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  font-size: 0.82rem;
  color: var(--sp-ink-secondary);
}
.sp-rl-reset-btn {
  padding: 5px 11px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-size: 0.8rem;
  font-weight: 600;
}
.sp-rl-reset-btn:hover {
  background: var(--sp-surface-subtle);
}
`;

function clampInt(raw: number, min: number, max: number): number {
  if (!Number.isFinite(raw)) return min;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

function distributeTotal(total: number, slots: number): number[] {
  const base = Math.floor(total / slots);
  const rem = total - base * slots;
  return Array.from({ length: slots }, (_, i) => base + (i < rem ? 1 : 0));
}

const PATTERNS: PatternSpec[] = [
  {
    id: 'boundary-spike',
    label: 'Boundary Spike 2×',
    shortLabel: 'Boundary 2×',
    description:
      'Sends 100% of the window quota across the final 2 ticks of Window 1, then another 100% across the first 2 ticks of Window 2. Isolates the classic fixed-window 2× boundary exploit.',
    build: (limit, w) => {
      const arr = new Array(TOTAL_WINDOWS * w).fill(0);
      const firstHalf = Math.floor(limit / 2);
      const secondHalf = limit - firstHalf;
      arr[w - 2] = firstHalf;
      arr[w - 1] = secondHalf;
      arr[w] = firstHalf;
      arr[w + 1] = secondHalf;
      return arr;
    },
  },
  {
    id: 'steady',
    label: 'Steady',
    shortLabel: 'Steady',
    description:
      'Spreads 1× window quota evenly across every tick of both windows. All four algorithms admit nearly identical traffic under smooth load.',
    build: (limit, w) => {
      const oneWin = distributeTotal(limit, w);
      return [...oneWin, ...oneWin];
    },
  },
  {
    id: 'sustained-flood',
    label: 'Sustained Flood',
    shortLabel: 'Flood 2×',
    description:
      'Pushes 2× the nominal window quota continuously across both windows to expose sustained rejection rates and queue saturation.',
    build: (limit, w) => {
      const oneWin = distributeTotal(limit * 2, w);
      return [...oneWin, ...oneWin];
    },
  },
  {
    id: 'bursty-checkout',
    label: 'Bursty Checkout',
    shortLabel: 'Bursty',
    description:
      'Models flash-sale checkout waves: quiet stretches interrupted by sharp spikes (0.6×, 0.5×, 0.7×, 0.4× of window limit) near and inside each window.',
    build: (limit, w) => {
      const arr = new Array(TOTAL_WINDOWS * w).fill(0);
      arr[1] = Math.max(1, Math.round(limit * 0.6));
      arr[5] = Math.max(1, Math.round(limit * 0.4));
      arr[w - 1] = Math.max(1, Math.round(limit * 0.5));
      arr[w] = Math.max(1, Math.round(limit * 0.7));
      arr[w + 4] = Math.max(1, Math.round(limit * 0.5));
      arr[w + 8] = Math.max(1, Math.round(limit * 0.4));
      return arr;
    },
  },
];

function maxContiguousSum(values: number[], span: number): number {
  let maxSum = 0;
  let running = 0;
  for (let i = 0; i < values.length; i++) {
    running += values[i];
    if (i >= span) running -= values[i - span];
    if (running > maxSum) maxSum = running;
  }
  return maxSum;
}

function simulateTokenBucket(incoming: number[], limit: number, burst: number, w: number): AlgoSummary {
  const refillPerTick = limit / w;
  let tokens = burst;
  const out: number[] = [];
  const rej: number[] = [];
  let totalOut = 0;
  let totalRej = 0;

  for (let t = 0; t < incoming.length; t++) {
    if (t > 0) {
      tokens = Math.min(burst, tokens + refillPerTick);
    }
    const req = incoming[t];
    const allow = Math.min(req, Math.floor(tokens + 1e-9));
    const drop = req - allow;
    tokens = Math.max(0, tokens - allow);
    out.push(allow);
    rej.push(drop);
    totalOut += allow;
    totalRej += drop;
  }

  const maxWindowOut = maxContiguousSum(out, w);
  return {
    id: 'token-bucket',
    label: 'Token Bucket',
    shortLabel: 'Token',
    modelNote: `Burst=${burst}, refill=${refillPerTick.toFixed(2)}/tick, lazy refill, starts full`,
    allowed: totalOut,
    rejected: totalRej,
    queuedEnd: 0,
    perTickIn: incoming,
    perTickOut: out,
    perTickRejected: rej,
    maxWindowOut,
    boundaryRatio: maxWindowOut / limit,
    peakTickOut: Math.max(...out),
  };
}

function simulateFixedWindow(incoming: number[], limit: number, w: number): AlgoSummary {
  let currentWindow = -1;
  let count = 0;
  const out: number[] = [];
  const rej: number[] = [];
  let totalOut = 0;
  let totalRej = 0;

  for (let t = 0; t < incoming.length; t++) {
    const win = Math.floor(t / w);
    if (win !== currentWindow) {
      currentWindow = win;
      count = 0;
    }
    const req = incoming[t];
    const allow = Math.min(req, Math.max(0, limit - count));
    const drop = req - allow;
    count += allow;
    out.push(allow);
    rej.push(drop);
    totalOut += allow;
    totalRej += drop;
  }

  const maxWindowOut = maxContiguousSum(out, w);
  return {
    id: 'fixed-window',
    label: 'Fixed Window Counter',
    shortLabel: 'Fixed',
    modelNote: `Hard reset every ${w} ticks; single counter per window`,
    allowed: totalOut,
    rejected: totalRej,
    queuedEnd: 0,
    perTickIn: incoming,
    perTickOut: out,
    perTickRejected: rej,
    maxWindowOut,
    boundaryRatio: maxWindowOut / limit,
    peakTickOut: Math.max(...out),
  };
}

function simulateSlidingWindowCounter(incoming: number[], limit: number, w: number): AlgoSummary {
  let currentWindow = -1;
  let prevCount = 0;
  let currCount = 0;
  const out: number[] = [];
  const rej: number[] = [];
  let totalOut = 0;
  let totalRej = 0;

  for (let t = 0; t < incoming.length; t++) {
    const win = Math.floor(t / w);
    if (win !== currentWindow) {
      prevCount = win === currentWindow + 1 ? currCount : 0;
      currCount = 0;
      currentWindow = win;
    }
    const elapsed = t % w;
    const prevWeight = (w - elapsed) / w;
    const req = incoming[t];
    let allow = 0;
    let drop = 0;
    for (let r = 0; r < req; r++) {
      const estimate = prevCount * prevWeight + currCount;
      if (estimate + 1e-9 < limit) {
        currCount += 1;
        allow += 1;
      } else {
        drop += 1;
      }
    }
    out.push(allow);
    rej.push(drop);
    totalOut += allow;
    totalRej += drop;
  }

  const maxWindowOut = maxContiguousSum(out, w);
  return {
    id: 'sliding-window',
    label: 'Sliding Window Counter',
    shortLabel: 'Sliding',
    modelNote: 'Weighted previous window + current window, O(1) memory',
    allowed: totalOut,
    rejected: totalRej,
    queuedEnd: 0,
    perTickIn: incoming,
    perTickOut: out,
    perTickRejected: rej,
    maxWindowOut,
    boundaryRatio: maxWindowOut / limit,
    peakTickOut: Math.max(...out),
  };
}

function simulateLeakyBucket(incoming: number[], limit: number, burst: number, w: number): AlgoSummary {
  // Queue-based leaky bucket (traffic shaper): admits into bounded FIFO queue of capacity `burst`
  // and drains at a smooth constant `drainRate = limit / w` requests per tick.
  const drainRate = limit / w;
  let queue = 0;
  let drainCredit = 0;
  const out: number[] = [];
  const rej: number[] = [];
  let totalOut = 0;
  let totalRej = 0;

  for (let t = 0; t < incoming.length; t++) {
    const req = incoming[t];
    const space = Math.max(0, burst - queue);
    const admitted = Math.min(req, space);
    const drop = req - admitted;
    queue += admitted;

    drainCredit += drainRate;
    const drainWhole = Math.floor(drainCredit + 1e-9);
    const served = Math.min(queue, drainWhole);
    queue -= served;
    drainCredit = Math.max(0, drainCredit - drainWhole);

    out.push(served);
    rej.push(drop);
    totalOut += served;
    totalRej += drop;
  }

  const maxWindowOut = maxContiguousSum(out, w);
  return {
    id: 'leaky-bucket',
    label: 'Leaky Bucket (Queue)',
    shortLabel: 'Leaky',
    modelNote: `Queue=${burst}, drain=${drainRate.toFixed(2)}/tick; outputs paced smoothly`,
    allowed: totalOut,
    rejected: totalRej,
    queuedEnd: queue,
    perTickIn: incoming,
    perTickOut: out,
    perTickRejected: rej,
    maxWindowOut,
    boundaryRatio: maxWindowOut / limit,
    peakTickOut: Math.max(...out),
  };
}

function badgeTone(ratio: number): 'ok' | 'warn' | 'bad' {
  if (ratio > 1.5) return 'bad';
  if (ratio > 1.15) return 'warn';
  return 'ok';
}

export default function RateLimitLab() {
  const uid = useId();
  const limitInputRef = useRef<HTMLInputElement>(null);
  const burstInputRef = useRef<HTMLInputElement>(null);
  const windowSecInputRef = useRef<HTMLInputElement>(null);

  const [patternId, setPatternId] = useState<PatternId>('boundary-spike');
  const [limit, setLimit] = useState<number>(12);
  const [burst, setBurst] = useState<number>(12);
  const [windowSec, setWindowSec] = useState<number>(60);

  const [limitDraft, setLimitDraft] = useState<string>('12');
  const [burstDraft, setBurstDraft] = useState<string>('12');
  const [windowSecDraft, setWindowSecDraft] = useState<string>('60');

  const w = DEFAULT_WINDOW_TICKS;
  const activePattern = PATTERNS.find((p) => p.id === patternId) ?? PATTERNS[0];

  const { incoming, totalIn, results } = useMemo(() => {
    const arr = activePattern.build(limit, w);
    const total = arr.reduce((acc, n) => acc + n, 0);
    const sims: AlgoSummary[] = [
      simulateTokenBucket(arr, limit, burst, w),
      simulateFixedWindow(arr, limit, w),
      simulateSlidingWindowCounter(arr, limit, w),
      simulateLeakyBucket(arr, limit, burst, w),
    ];
    return { incoming: arr, totalIn: total, results: sims };
  }, [activePattern, limit, burst, w]);

  const fixedRatio = results.find((r) => r.id === 'fixed-window')?.boundaryRatio ?? 1;
  const perMinuteEquiv = Math.round(limit * (60 / windowSec));
  const perTickSec = (windowSec / w).toFixed(1);
  const maxTickVal = Math.max(
    1,
    ...incoming,
    ...results.flatMap((r) => r.perTickOut.map((o, i) => o + r.perTickRejected[i])),
  );

  function applyLimit(next: number) {
    const clamped = clampInt(next, LIMIT_MIN, LIMIT_MAX);
    setLimit(clamped);
    setLimitDraft(String(clamped));
  }

  function applyBurst(next: number) {
    const clamped = clampInt(next, BURST_MIN, BURST_MAX);
    setBurst(clamped);
    setBurstDraft(String(clamped));
  }

  function applyWindowSec(next: number) {
    const clamped = clampInt(next, WINDOW_SEC_MIN, WINDOW_SEC_MAX);
    setWindowSec(clamped);
    setWindowSecDraft(String(clamped));
  }

  function handleReset() {
    setPatternId('boundary-spike');
    applyLimit(12);
    applyBurst(12);
    applyWindowSec(60);
  }

  function onPatternKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const idx = PATTERNS.findIndex((p) => p.id === patternId);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setPatternId(PATTERNS[(idx + 1) % PATTERNS.length].id);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setPatternId(PATTERNS[(idx - 1 + PATTERNS.length) % PATTERNS.length].id);
    }
  }

  const limitId = `${uid}-limit`;
  const burstId = `${uid}-burst`;
  const windowId = `${uid}-window`;
  const tableTitleId = `${uid}-table-title`;

  return (
    <section
      className="sp-rl-lab"
      data-sp-ratelimit-lab=""
      data-sp-pattern={patternId}
      data-sp-limit={String(limit)}
      data-sp-burst={String(burst)}
      data-sp-window-sec={String(windowSec)}
      aria-label="Algorithm Burst Simulator"
    >
      <style>{LAB_CSS}</style>

      <header className="sp-rl-head">
        <p className="sp-rl-kicker">Interactive simulator · Offline</p>
        <h3 className="sp-rl-title">Algorithm Burst Simulator</h3>
        <p className="sp-rl-sub">
          Compare Token Bucket, Fixed Window Counter, Sliding Window Counter, and queue-based Leaky Bucket
          across two consecutive windows ({TOTAL_WINDOWS * w} ticks, {perTickSec} s/tick). Boundary-burst ratio
          equals the maximum requests emitted in any contiguous {w}-tick window divided by the configured limit.
        </p>
      </header>

      <div className="sp-rl-body">
        <div
          className="sp-rl-pattern-row"
          role="group"
          aria-label="Traffic pattern"
          onKeyDown={onPatternKeyDown}
        >
          {PATTERNS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="sp-rl-pattern-btn"
              aria-pressed={p.id === patternId}
              data-sp-pattern-btn={p.id}
              onClick={() => setPatternId(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <p className="sp-rl-pattern-note">{activePattern.description}</p>

        <div className="sp-rl-controls">
          <div className="sp-rl-control">
            <div className="sp-rl-control-head">
              <label className="sp-rl-label" htmlFor={limitId}>
                Window limit
              </label>
              <input
                ref={limitInputRef}
                id={limitId}
                type="text"
                inputMode="numeric"
                className="sp-rl-num-input"
                aria-label="Window limit numeric value"
                value={limitDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setLimitDraft(val);
                  const parsed = Number(val);
                  if (val.trim() !== '' && Number.isFinite(parsed) && parsed >= LIMIT_MIN && parsed <= LIMIT_MAX) {
                    setLimit(Math.round(parsed));
                  }
                }}
                onBlur={() => applyLimit(Number(limitDraft))}
              />
            </div>
            <input
              type="range"
              className="sp-rl-range"
              min={LIMIT_MIN}
              max={LIMIT_MAX}
              step={2}
              value={limit}
              aria-label="Window limit slider"
              onChange={(e) => applyLimit(Number(e.target.value))}
            />
            <p className="sp-rl-control-hint">
              {limit} req / {windowSec} s (≈ <strong>{perMinuteEquiv}/min</strong>)
            </p>
          </div>

          <div className="sp-rl-control">
            <div className="sp-rl-control-head">
              <label className="sp-rl-label" htmlFor={burstId}>
                Burst / queue capacity
              </label>
              <input
                ref={burstInputRef}
                id={burstId}
                type="text"
                inputMode="numeric"
                className="sp-rl-num-input"
                aria-label="Burst capacity numeric value"
                value={burstDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setBurstDraft(val);
                  const parsed = Number(val);
                  if (val.trim() !== '' && Number.isFinite(parsed) && parsed >= BURST_MIN && parsed <= BURST_MAX) {
                    setBurst(Math.round(parsed));
                  }
                }}
                onBlur={() => applyBurst(Number(burstDraft))}
              />
            </div>
            <input
              type="range"
              className="sp-rl-range"
              min={BURST_MIN}
              max={BURST_MAX}
              step={1}
              value={burst}
              aria-label="Burst capacity slider"
              onChange={(e) => applyBurst(Number(e.target.value))}
            />
            <p className="sp-rl-control-hint">
              Token bucket max tokens; Leaky bucket FIFO queue cap
            </p>
          </div>

          <div className="sp-rl-control">
            <div className="sp-rl-control-head">
              <label className="sp-rl-label" htmlFor={windowId}>
                Window size (seconds)
              </label>
              <input
                ref={windowSecInputRef}
                id={windowId}
                type="text"
                inputMode="numeric"
                className="sp-rl-num-input"
                aria-label="Window size seconds numeric value"
                value={windowSecDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setWindowSecDraft(val);
                  const parsed = Number(val);
                  if (
                    val.trim() !== '' &&
                    Number.isFinite(parsed) &&
                    parsed >= WINDOW_SEC_MIN &&
                    parsed <= WINDOW_SEC_MAX
                  ) {
                    setWindowSec(Math.round(parsed));
                  }
                }}
                onBlur={() => applyWindowSec(Number(windowSecDraft))}
              />
            </div>
            <input
              type="range"
              className="sp-rl-range"
              min={WINDOW_SEC_MIN}
              max={WINDOW_SEC_MAX}
              step={10}
              value={windowSec}
              aria-label="Window size slider"
              onChange={(e) => applyWindowSec(Number(e.target.value))}
            />
            <p className="sp-rl-control-hint">
              Each tick represents {perTickSec} s ({w} ticks per window)
            </p>
          </div>
        </div>

        <div className="sp-rl-derived-bar">
          <span>
            Total incoming: <strong data-sp-metric="total-incoming">{totalIn}</strong> requests across{' '}
            <strong>{windowSec * 2} s</strong>
          </span>
          <span>
            Northloom scale analog: 1,000/min checkout quota →{' '}
            <strong>{Math.round(1000 * fixedRatio).toLocaleString()} / min</strong> peak boundary surge on Fixed Window
          </span>
        </div>

        <div className="sp-rl-legend" aria-hidden="true">
          <span className="sp-rl-legend-item">
            <span className="sp-rl-swatch sp-rl-swatch-ok" /> Allowed / emitted downstream
          </span>
          <span className="sp-rl-legend-item">
            <span className="sp-rl-swatch sp-rl-swatch-rm" /> Rejected (429 / dropped)
          </span>
          <span className="sp-rl-legend-item">
            <span className="sp-rl-swatch sp-rl-swatch-in" /> Incoming wave (outline)
          </span>
        </div>

        <div className="sp-rl-cards">
          {results.map((algo) => {
            const tone = badgeTone(algo.boundaryRatio);
            const isExploit = algo.id === 'fixed-window' && algo.boundaryRatio > 1.5;
            const svgW = 360;
            const svgH = 92;
            const padL = 8;
            const padR = 8;
            const padT = 10;
            const padB = 18;
            const plotW = svgW - padL - padR;
            const plotH = svgH - padT - padB;
            const barSlot = plotW / incoming.length;
            const barW = Math.max(4, barSlot - 3);
            const boundaryX = padL + w * barSlot;

            return (
              <article
                key={algo.id}
                className="sp-rl-card"
                data-sp-algo={algo.id}
                data-sp-exploit={isExploit ? 'true' : 'false'}
              >
                <div className="sp-rl-card-head">
                  <div>
                    <h4 className="sp-rl-card-title">{algo.label}</h4>
                    <p className="sp-rl-card-note">{algo.modelNote}</p>
                  </div>
                  <span
                    className={`sp-rl-badge ${
                      tone === 'bad'
                        ? 'sp-rl-badge-bad'
                        : tone === 'warn'
                          ? 'sp-rl-badge-warn'
                          : 'sp-rl-badge-ok'
                    }`}
                    data-sp-metric={`boundary-ratio-${algo.id}`}
                    title="Max requests emitted in any single window-length span divided by limit"
                  >
                    {algo.boundaryRatio.toFixed(2)}×
                  </span>
                </div>

                <div className="sp-rl-metrics">
                  <div className="sp-rl-metric">
                    <span className="sp-rl-metric-k">
                      {algo.id === 'leaky-bucket' ? 'Emitted' : 'Allowed'}
                    </span>
                    <span
                      className="sp-rl-metric-v is-add"
                      data-sp-metric={`allowed-${algo.id}`}
                    >
                      {algo.allowed}
                    </span>
                  </div>
                  <div className="sp-rl-metric">
                    <span className="sp-rl-metric-k">Rejected</span>
                    <span
                      className="sp-rl-metric-v is-rm"
                      data-sp-metric={`rejected-${algo.id}`}
                    >
                      {algo.rejected}
                    </span>
                  </div>
                  <div className="sp-rl-metric">
                    <span className="sp-rl-metric-k">
                      {algo.id === 'leaky-bucket' && algo.queuedEnd > 0 ? 'Queued end' : 'Max / win'}
                    </span>
                    <span
                      className="sp-rl-metric-v"
                      data-sp-metric={`max-win-${algo.id}`}
                    >
                      {algo.id === 'leaky-bucket' && algo.queuedEnd > 0
                        ? `${algo.maxWindowOut} (${algo.queuedEnd} q)`
                        : algo.maxWindowOut}
                    </span>
                  </div>
                </div>

                <div className="sp-rl-svg-wrap">
                  <svg
                    className="sp-rl-svg"
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    role="img"
                    aria-label={`${algo.label}: ${algo.allowed} allowed, ${algo.rejected} rejected, max ${algo.maxWindowOut} in any window (${algo.boundaryRatio.toFixed(2)}× limit)`}
                  >
                    <line
                      x1={padL}
                      y1={padT + plotH}
                      x2={svgW - padR}
                      y2={padT + plotH}
                      stroke="var(--sp-border-strong)"
                      strokeWidth="1"
                    />
                    <line
                      x1={boundaryX}
                      y1={padT - 2}
                      x2={boundaryX}
                      y2={padT + plotH + 2}
                      stroke="var(--sp-accent)"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={boundaryX}
                      y={svgH - 4}
                      textAnchor="middle"
                      fill="var(--sp-ink-secondary)"
                      fontSize="9"
                      fontFamily="var(--sp-font-mono)"
                    >
                      W1 | W2
                    </text>

                    {incoming.map((req, i) => {
                      const outVal = algo.perTickOut[i];
                      const rejVal = algo.perTickRejected[i];
                      const x = padL + i * barSlot + (barSlot - barW) / 2;
                      const outH = (outVal / maxTickVal) * plotH;
                      const rejH = (rejVal / maxTickVal) * plotH;
                      const inH = (req / maxTickVal) * plotH;
                      return (
                        <g key={i}>
                          {req > 0 && (
                            <rect
                              x={x}
                              y={padT + plotH - inH}
                              width={barW}
                              height={inH}
                              fill="none"
                              stroke="var(--sp-border-strong)"
                              strokeWidth="0.75"
                              rx="1"
                            />
                          )}
                          {outVal > 0 && (
                            <rect
                              x={x}
                              y={padT + plotH - outH}
                              width={barW}
                              height={outH}
                              fill="var(--sp-diff-add-ink)"
                              rx="1"
                            />
                          )}
                          {rejVal > 0 && (
                            <rect
                              x={x}
                              y={padT + plotH - outH - rejH}
                              width={barW}
                              height={rejH}
                              fill="var(--sp-diff-rm-ink)"
                              rx="1"
                            />
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </article>
            );
          })}
        </div>

        <div
          className="sp-rl-table-wrap"
          tabIndex={0}
          role="region"
          aria-labelledby={tableTitleId}
        >
          <table className="sp-rl-table">
            <caption id={tableTitleId} className="sp-rl-table-caption">
              Per-tick simulation trace (allowed / rejected; Leaky Bucket shows emitted / dropped while
              buffering up to {burst} requests in FIFO order). Scroll horizontally on narrow screens.
            </caption>
            <thead>
              <tr>
                <th scope="col">Tick (Win)</th>
                <th scope="col">In</th>
                <th scope="col">Token</th>
                <th scope="col">Fixed</th>
                <th scope="col">Sliding</th>
                <th scope="col">Leaky (out/drop)</th>
              </tr>
            </thead>
            <tbody>
              {incoming.map((req, i) => {
                const winNum = Math.floor(i / w) + 1;
                const isBoundary = i === w;
                const tRes = results[0];
                const fRes = results[1];
                const sRes = results[2];
                const lRes = results[3];
                return (
                  <tr key={i} className={isBoundary ? 'is-boundary' : undefined}>
                    <td>
                      t{i} (W{winNum})
                    </td>
                    <td>{req}</td>
                    <td>
                      {tRes.perTickOut[i]} / {tRes.perTickRejected[i]}
                    </td>
                    <td>
                      {fRes.perTickOut[i]} / {fRes.perTickRejected[i]}
                    </td>
                    <td>
                      {sRes.perTickOut[i]} / {sRes.perTickRejected[i]}
                    </td>
                    <td>
                      {lRes.perTickOut[i]} / {lRes.perTickRejected[i]}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="sp-rl-footer">
          <p style={{ margin: 0 }} aria-live="polite">
            {activePattern.shortLabel} · limit {limit}, burst {burst}, window {windowSec} s ·
            Fixed Window boundary ratio {fixedRatio.toFixed(2)}×.
          </p>
          <button type="button" className="sp-rl-reset-btn" onClick={handleReset}>
            Reset defaults
          </button>
        </div>
      </div>
    </section>
  );
}
