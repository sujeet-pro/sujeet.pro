import { useId, useMemo, useRef, useState } from 'react';

type NodeId = 'A' | 'B' | 'C';
type VectorClock = [number, number, number];

interface TraceEventSpec {
  id: string;
  node: NodeId;
  kind: 'local' | 'send' | 'receive';
  realTimeMs: number;
  label: string;
  detail: string;
  msgId?: string;
  fromEventId?: string;
}

interface ComputedEvent extends TraceEventSpec {
  index: number;
  physicalMs: number;
  lamport: number;
  vector: VectorClock;
}

interface CausalEdge {
  from: ComputedEvent;
  to: ComputedEvent;
  msgId: string;
  invertedByPhysical: boolean;
}

type VectorRelation = 'before' | 'after' | 'concurrent' | 'equal';

const NODE_INDEX: Record<NodeId, 0 | 1 | 2> = { A: 0, B: 1, C: 2 };
const NODE_LIST: NodeId[] = ['A', 'B', 'C'];
const OFFSET_A_MS = 0;
const OFFSET_C_MS = 80;

const TRACE_SPECS: TraceEventSpec[] = [
  {
    id: 'a1',
    node: 'A',
    kind: 'local',
    realTimeMs: 100,
    label: 'Accept checkout (ord_401)',
    detail: 'Node A writes initial order record at true time 100 ms.',
  },
  {
    id: 'a2',
    node: 'A',
    kind: 'send',
    realTimeMs: 140,
    msgId: 'm1',
    label: 'Send reserve_sku (m1 → B)',
    detail: 'Node A dispatches inventory reservation m1 carrying its logical and vector timestamps.',
  },
  {
    id: 'b1',
    node: 'B',
    kind: 'receive',
    realTimeMs: 180,
    msgId: 'm1',
    fromEventId: 'a2',
    label: 'Receive m1; reserve SKU',
    detail: 'Node B consumes m1 (40 ms network delay). Causally after a2 (a2 → b1).',
  },
  {
    id: 'c1',
    node: 'C',
    kind: 'local',
    realTimeMs: 195,
    label: 'Compute shipping quote',
    detail: 'Independent local step on Node C; no message received yet (concurrent with a1–b2).',
  },
  {
    id: 'b2',
    node: 'B',
    kind: 'send',
    realTimeMs: 230,
    msgId: 'm2',
    label: 'Send reserved_ok (m2 → C)',
    detail: 'Node B confirms SKU reservation and notifies fulfillment Node C.',
  },
  {
    id: 'a3',
    node: 'A',
    kind: 'local',
    realTimeMs: 260,
    label: 'Update order metadata (concurrent)',
    detail: 'Node A writes metadata with no communication from B or C (a3 ‖ b1, a3 ‖ b2, a3 ‖ c2).',
  },
  {
    id: 'c2',
    node: 'C',
    kind: 'receive',
    realTimeMs: 275,
    msgId: 'm2',
    fromEventId: 'b2',
    label: 'Receive m2; schedule dispatch',
    detail: 'Node C consumes m2 (45 ms network delay). Causally after b2 (b2 → c2) and transitively a1 → c2.',
  },
  {
    id: 'b3',
    node: 'B',
    kind: 'local',
    realTimeMs: 310,
    label: 'Mark inventory committed',
    detail: 'Local follow-up on Node B after sending m2; no message exchanged with C after m2 (b3 ‖ c2).',
  },
];

const SKEW_PRESETS = [
  { label: '-250 ms', value: -250 },
  { label: '-150 ms', value: -150 },
  { label: '0 ms', value: 0 },
  { label: '+200 ms', value: 200 },
  { label: '+450 ms', value: 450 },
];

function formatVec(v: VectorClock): string {
  return `[${v[0]}, ${v[1]}, ${v[2]}]`;
}

function compareVectors(a: VectorClock, b: VectorClock): VectorRelation {
  let aLeqB = true;
  let bLeqA = true;
  let equal = true;
  for (let i = 0; i < 3; i += 1) {
    if (a[i]! < b[i]!) {
      bLeqA = false;
      equal = false;
    } else if (a[i]! > b[i]!) {
      aLeqB = false;
      equal = false;
    }
  }
  if (equal) return 'equal';
  if (aLeqB) return 'before';
  if (bLeqA) return 'after';
  return 'concurrent';
}

function computeTrace(skewBMs: number): ComputedEvent[] {
  const lamportState: Record<NodeId, number> = { A: 0, B: 0, C: 0 };
  const vectorState: Record<NodeId, VectorClock> = {
    A: [0, 0, 0],
    B: [0, 0, 0],
    C: [0, 0, 0],
  };
  const byId = new Map<string, ComputedEvent>();
  const offsetMap: Record<NodeId, number> = {
    A: OFFSET_A_MS,
    B: skewBMs,
    C: OFFSET_C_MS,
  };

  return TRACE_SPECS.map((spec, index) => {
    const idx = NODE_INDEX[spec.node];
    let lamport = lamportState[spec.node] + 1;
    const nextVec: VectorClock = [...vectorState[spec.node]] as VectorClock;

    if (spec.kind === 'receive' && spec.fromEventId) {
      const sender = byId.get(spec.fromEventId);
      if (sender) {
        lamport = Math.max(lamportState[spec.node], sender.lamport) + 1;
        for (let i = 0; i < 3; i += 1) {
          nextVec[i] = Math.max(nextVec[i]!, sender.vector[i]!);
        }
      }
    }

    nextVec[idx] = nextVec[idx]! + 1;
    lamportState[spec.node] = lamport;
    vectorState[spec.node] = nextVec;

    const computed: ComputedEvent = {
      ...spec,
      index,
      physicalMs: spec.realTimeMs + offsetMap[spec.node],
      lamport,
      vector: nextVec,
    };
    byId.set(spec.id, computed);
    return computed;
  });
}

function formatMs(ms: number): string {
  return `${ms >= 0 ? '' : '−'}${Math.abs(ms)} ms`;
}

function formatOffset(ms: number): string {
  if (ms === 0) return '0 ms';
  return `${ms > 0 ? '+' : '−'}${Math.abs(ms)} ms`;
}

const LAB_CSS = `
.sp-clock-lab {
  margin: 1.8rem 0;
  padding: 20px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
}
.sp-clock-head {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--sp-border);
}
.sp-clock-kicker {
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sp-accent);
  margin: 0 0 4px;
}
.sp-clock-title {
  margin: 0 0 4px;
  font-size: 1.25rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}
.sp-clock-sub {
  margin: 0;
  font-size: 0.88rem;
  color: var(--sp-ink-secondary);
  max-width: 68ch;
}
.sp-clock-controls {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 14px;
  margin-top: 16px;
}
@media (max-width: 820px) {
  .sp-clock-controls { grid-template-columns: minmax(0, 1fr); }
}
.sp-clock-panel {
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  padding: 12px 14px;
  min-width: 0;
}
.sp-clock-label-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}
.sp-clock-label {
  font-family: var(--sp-font-mono);
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-clock-skew-val {
  font-family: var(--sp-font-mono);
  font-size: 0.96rem;
  font-weight: 700;
  color: var(--sp-accent);
}
.sp-clock-slider {
  width: 100%;
  accent-color: var(--sp-accent);
  cursor: pointer;
}
.sp-clock-scale {
  display: flex;
  justify-content: space-between;
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  color: var(--sp-ink-secondary);
  margin-top: 2px;
}
.sp-clock-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.sp-clock-preset {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink-secondary);
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 600;
}
.sp-clock-preset[aria-pressed="true"] {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
  color: var(--sp-ink);
}
.sp-clock-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.sp-clock-btn {
  padding: 6px 12px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-size: 0.82rem;
  font-weight: 600;
}
.sp-clock-btn:hover:not(:disabled) {
  border-color: var(--sp-accent);
}
.sp-clock-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.sp-clock-btn-primary {
  background: var(--sp-accent);
  border-color: var(--sp-accent);
  color: var(--sp-bg);
}
.sp-clock-btn-primary:hover:not(:disabled) {
  background: var(--sp-accent-hover);
  border-color: var(--sp-accent-hover);
}
.sp-clock-progress {
  margin-top: 8px;
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
  color: var(--sp-ink-secondary);
}
.sp-clock-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}
@media (max-width: 780px) {
  .sp-clock-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 440px) {
  .sp-clock-metrics { grid-template-columns: minmax(0, 1fr); }
}
.sp-clock-metric {
  padding: 11px 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-clock-metric-label {
  font-family: var(--sp-font-mono);
  font-size: 0.69rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-clock-metric-value {
  margin-top: 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.98rem;
  font-weight: 700;
  color: var(--sp-ink);
  overflow-wrap: anywhere;
}
.sp-clock-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-family: var(--sp-font-mono);
  font-size: 0.75rem;
  font-weight: 700;
  border: 1px solid transparent;
}
.sp-clock-badge[data-sp-tone="healthy"] {
  background: var(--sp-status-healthy-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-healthy);
}
.sp-clock-badge[data-sp-tone="failed"] {
  background: var(--sp-status-failed-soft);
  color: var(--sp-diff-rm-ink);
  border-color: var(--sp-status-failed);
}
.sp-clock-badge[data-sp-tone="degraded"] {
  background: var(--sp-status-degraded-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-degraded);
}
.sp-clock-badge[data-sp-tone="fallback"] {
  background: var(--sp-status-fallback-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-fallback);
}
.sp-clock-diagram-wrap {
  margin-top: 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-bg);
  overflow-x: auto;
  padding: 10px 12px;
}
.sp-clock-diagram-wrap svg {
  display: block;
  width: 100%;
  min-width: 580px;
  height: auto;
}
.sp-clock-table-wrap {
  margin-top: 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
  overflow-x: auto;
}
.sp-clock-lab .sp-clock-table {
  width: 100%;
  min-width: 680px;
  border-collapse: collapse;
  font-size: 0.82rem;
  line-height: 1.45;
  margin: 0;
  display: table;
}
.sp-clock-lab .sp-clock-table th,
.sp-clock-lab .sp-clock-table td {
  padding: 8px 10px;
  border-top: 1px solid var(--sp-border);
  text-align: left;
  vertical-align: top;
}
.sp-clock-lab .sp-clock-table thead th {
  border-top: none;
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sp-ink-secondary);
}
.sp-clock-row[data-sp-active="true"] {
  background: var(--sp-accent-soft);
}
.sp-clock-row[data-sp-inverted="true"] {
  background: var(--sp-status-failed-soft);
}
.sp-clock-row[data-sp-inverted="true"] .sp-clock-row-btn {
  color: var(--sp-diff-rm-ink);
}
.sp-clock-row[data-sp-visible="false"] {
  opacity: 0.45;
}
.sp-clock-row-btn {
  border: none;
  background: transparent;
  padding: 0;
  font-family: var(--sp-font-mono);
  font-weight: 700;
  font-size: 0.82rem;
  color: var(--sp-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.sp-clock-mono {
  font-family: var(--sp-font-mono);
  font-size: 0.79rem;
  white-space: nowrap;
}
.sp-clock-analysis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
}
@media (max-width: 780px) {
  .sp-clock-analysis { grid-template-columns: minmax(0, 1fr); }
}
.sp-clock-card {
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  padding: 12px 14px;
  font-size: 0.83rem;
  line-height: 1.5;
}
.sp-clock-card h4 {
  margin: 0 0 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-clock-card ul {
  margin: 0;
  padding-left: 1.15em;
  display: grid;
  gap: 4px;
}
.sp-clock-card-highlight {
  border-color: var(--sp-status-failed);
  background: var(--sp-status-failed-soft);
}
.sp-clock-card-concurrent {
  border-color: var(--sp-status-fallback);
  background: var(--sp-status-fallback-soft);
}
.sp-clock-order-strip {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.sp-clock-assumptions {
  margin: 12px 0 0;
  font-size: 0.76rem;
  color: var(--sp-ink-muted);
  line-height: 1.5;
}
`;

export default function ClockLab() {
  const headingId = useId();
  const sliderId = useId();
  const tableRegionRef = useRef<HTMLDivElement | null>(null);
  const [skewB, setSkewB] = useState<number>(-150);
  const [stepIndex, setStepIndex] = useState<number>(TRACE_SPECS.length - 1);

  const events = useMemo(() => computeTrace(skewB), [skewB]);
  const safeIndex = Math.min(Math.max(stepIndex, 0), events.length - 1);
  const activeEvent = events[safeIndex]!;
  const visibleEvents = useMemo(() => events.slice(0, safeIndex + 1), [events, safeIndex]);

  const eventById = useMemo(() => {
    const map = new Map<string, ComputedEvent>();
    for (const ev of events) map.set(ev.id, ev);
    return map;
  }, [events]);

  const causalEdges = useMemo<CausalEdge[]>(() => {
    const edges: CausalEdge[] = [];
    for (const ev of events) {
      if (ev.fromEventId) {
        const from = eventById.get(ev.fromEventId);
        if (from) {
          edges.push({
            from,
            to: ev,
            msgId: ev.msgId ?? '',
            invertedByPhysical: ev.physicalMs < from.physicalMs,
          });
        }
      }
    }
    return edges;
  }, [events, eventById]);

  const physicalOrder = useMemo(
    () => [...visibleEvents].sort((x, y) => x.physicalMs - y.physicalMs || x.id.localeCompare(y.id)),
    [visibleEvents],
  );

  const lamportOrder = useMemo(
    () => [...visibleEvents].sort((x, y) => x.lamport - y.lamport || x.node.localeCompare(y.node)),
    [visibleEvents],
  );

  const causalInversionsAllPairs = useMemo(() => {
    const pairs: { before: ComputedEvent; after: ComputedEvent }[] = [];
    for (let i = 0; i < visibleEvents.length; i += 1) {
      for (let j = i + 1; j < visibleEvents.length; j += 1) {
        const first = visibleEvents[i]!;
        const second = visibleEvents[j]!;
        if (compareVectors(first.vector, second.vector) === 'before' && second.physicalMs < first.physicalMs) {
          pairs.push({ before: first, after: second });
        }
      }
    }
    return pairs;
  }, [visibleEvents]);

  const invertedEventIds = useMemo(() => {
    const set = new Set<string>();
    for (const { before, after } of causalInversionsAllPairs) {
      set.add(before.id);
      set.add(after.id);
    }
    return set;
  }, [causalInversionsAllPairs]);

  const concurrentPairs = useMemo(() => {
    const pairs: { x: ComputedEvent; y: ComputedEvent; lamportNote: string }[] = [];
    for (let i = 0; i < visibleEvents.length; i += 1) {
      for (let j = i + 1; j < visibleEvents.length; j += 1) {
        const x = visibleEvents[i]!;
        const y = visibleEvents[j]!;
        if (compareVectors(x.vector, y.vector) === 'concurrent') {
          const [first, second] = x.node < y.node ? [x.node, y.node] : [y.node, x.node];
          const lamportNote =
            x.lamport === y.lamport
              ? `L=${x.lamport} tie (tiebreak picks ${first} < ${second})`
              : x.lamport < y.lamport
                ? `L(${x.id})=${x.lamport} < L(${y.id})=${y.lamport} (looks ordered!)`
                : `L(${y.id})=${y.lamport} < L(${x.id})=${x.lamport} (looks ordered!)`;
          pairs.push({ x, y, lamportNote });
        }
      }
    }
    return pairs;
  }, [visibleEvents]);

  const hasInversion = causalInversionsAllPairs.length > 0;

  function focusEvent(idx: number) {
    setStepIndex(idx);
    if (tableRegionRef.current && tableRegionRef.current.scrollLeft < 0) {
      tableRegionRef.current.scrollLeft = 0;
    }
  }

  // Diagram geometry (fixed viewBox for zero CLS)
  const svgWidth = 720;
  const svgHeight = 200;
  const laneY: Record<NodeId, number> = { A: 48, B: 108, C: 168 };
  const xForTime = (t: number) => 112 + ((t - 80) / 250) * 570;

  return (
    <section
      className="sp-clock-lab"
      data-sp-clock-lab
      data-sp-skew-b={skewB}
      data-sp-step={safeIndex + 1}
      data-sp-inversions={causalInversionsAllPairs.length}
      data-sp-concurrent-pairs={concurrentPairs.length}
      aria-labelledby={headingId}
    >
      <style>{LAB_CSS}</style>

      <div className="sp-clock-head">
        <p className="sp-clock-kicker">Interactive lab</p>
        <h3 id={headingId} className="sp-clock-title">
          Lamport vs Vector vs Physical Clock Simulator
        </h3>
        <p className="sp-clock-sub">
          Adjust Node B&rsquo;s wall-clock skew relative to Node A and step through the 3-node trace. Watch physical timestamps invert causal message order under last-write-wins while vector clocks isolate concurrent events that Lamport counters flatten.
        </p>
      </div>

      <div className="sp-clock-controls">
        <div className="sp-clock-panel">
          <div className="sp-clock-label-row">
            <label htmlFor={sliderId} className="sp-clock-label">
              Node B wall-clock skew
            </label>
            <span className="sp-clock-skew-val" data-sp-skew-display>
              {formatOffset(skewB)}
            </span>
          </div>
          <input
            id={sliderId}
            type="range"
            className="sp-clock-slider"
            min={-500}
            max={500}
            step={10}
            value={skewB}
            onChange={(ev) => setSkewB(Number(ev.currentTarget.value))}
            aria-label="Node B clock skew in milliseconds"
            aria-valuetext={`${formatOffset(skewB)} relative to Node A`}
          />
          <div className="sp-clock-scale" aria-hidden="true">
            <span>−500 ms (slow)</span>
            <span>0 ms</span>
            <span>+500 ms (fast)</span>
          </div>
          <div className="sp-clock-presets" role="group" aria-label="Quick Node B skew presets">
            {SKEW_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className="sp-clock-preset"
                aria-pressed={skewB === preset.value}
                onClick={() => setSkewB(preset.value)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="sp-clock-panel">
          <div className="sp-clock-label-row">
            <span className="sp-clock-label">Trace playback</span>
            <span className="sp-clock-label" style={{ color: 'var(--sp-ink-secondary)' }}>
              A: 0 ms · C: +80 ms
            </span>
          </div>
          <div className="sp-clock-btn-row" role="group" aria-label="Trace step controls">
            <button
              type="button"
              className="sp-clock-btn"
              onClick={() => focusEvent(Math.max(0, safeIndex - 1))}
              disabled={safeIndex === 0}
            >
              Previous step
            </button>
            <button
              type="button"
              className="sp-clock-btn sp-clock-btn-primary"
              onClick={() => focusEvent(Math.min(events.length - 1, safeIndex + 1))}
              disabled={safeIndex === events.length - 1}
            >
              Next step
            </button>
            <button
              type="button"
              className="sp-clock-btn"
              onClick={() => focusEvent(events.length - 1)}
              disabled={safeIndex === events.length - 1}
            >
              Run all
            </button>
            <button
              type="button"
              className="sp-clock-btn"
              onClick={() => {
                setSkewB(-150);
                setStepIndex(0);
              }}
            >
              Reset
            </button>
          </div>
          <p className="sp-clock-progress" data-sp-step-status role="status">
            Step {safeIndex + 1} of {events.length}: <strong>{activeEvent.id}</strong> ({activeEvent.label})
          </p>
        </div>
      </div>

      <div className="sp-clock-metrics">
        <div className="sp-clock-metric" data-sp-metric="physical-verdict">
          <div className="sp-clock-metric-label">Physical LWW status</div>
          <div className="sp-clock-metric-value">
            <span
              className="sp-clock-badge"
              data-sp-tone={hasInversion ? 'failed' : 'healthy'}
            >
              {hasInversion ? 'Causal inversion' : 'Order intact'}
            </span>
          </div>
        </div>
        <div className="sp-clock-metric" data-sp-metric="inversions">
          <div className="sp-clock-metric-label">Inverted causal pairs</div>
          <div className="sp-clock-metric-value">{causalInversionsAllPairs.length}</div>
        </div>
        <div className="sp-clock-metric" data-sp-metric="concurrent">
          <div className="sp-clock-metric-label">Concurrent pairs (‖)</div>
          <div className="sp-clock-metric-value">{concurrentPairs.length}</div>
        </div>
        <div className="sp-clock-metric" data-sp-metric="active-clocks">
          <div className="sp-clock-metric-label">Active event ({activeEvent.id})</div>
          <div className="sp-clock-metric-value">
            L={activeEvent.lamport} · {formatVec(activeEvent.vector)}
          </div>
        </div>
      </div>

      <div
        className="sp-clock-diagram-wrap"
        role="region"
        tabIndex={0}
        aria-label="Three-node space-time diagram showing causal messages"
      >
        <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} role="img" aria-label="Space-time diagram for Nodes A, B, and C">
          <defs>
            <marker id={`${headingId}-arrow-ok`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--sp-accent)" />
            </marker>
            <marker id={`${headingId}-arrow-bad`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--sp-status-failed)" />
            </marker>
          </defs>

          {NODE_LIST.map((node) => (
            <g key={node}>
              <text
                x="14"
                y={laneY[node] + 4}
                fill="var(--sp-ink)"
                fontSize="12"
                fontWeight="700"
                fontFamily="var(--sp-font-mono)"
              >
                Node {node}
              </text>
              <text
                x="14"
                y={laneY[node] + 18}
                fill="var(--sp-ink-muted)"
                fontSize="10"
                fontFamily="var(--sp-font-mono)"
              >
                {node === 'A' ? '0 ms' : node === 'B' ? formatOffset(skewB) : '+80 ms'}
              </text>
              <line
                x1="96"
                y1={laneY[node]}
                x2={svgWidth - 20}
                y2={laneY[node]}
                stroke="var(--sp-border-strong)"
                strokeWidth="2"
              />
            </g>
          ))}

          {causalEdges.map((edge) => {
            const visible = edge.to.index <= safeIndex;
            const x1 = xForTime(edge.from.realTimeMs);
            const y1 = laneY[edge.from.node];
            const x2 = xForTime(edge.to.realTimeMs);
            const y2 = laneY[edge.to.node];
            const midX = (x1 + x2) / 2;
            const midY = (y1 + y2) / 2;
            const bad = visible && edge.invertedByPhysical;
            return (
              <g key={edge.msgId} opacity={visible ? 1 : 0.25}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={bad ? 'var(--sp-status-failed)' : 'var(--sp-accent)'}
                  strokeWidth={bad ? '2.6' : '2'}
                  strokeDasharray={bad ? '5 3' : undefined}
                  markerEnd={`url(#${headingId}-arrow-${bad ? 'bad' : 'ok'})`}
                />
                <text
                  x={midX + 6}
                  y={midY - 6}
                  fill={bad ? 'var(--sp-diff-rm-ink)' : 'var(--sp-ink-secondary)'}
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--sp-font-mono)"
                >
                  {edge.msgId}{bad ? ' (backwards!)' : ''}
                </text>
              </g>
            );
          })}

          {events.map((ev) => {
            const visible = ev.index <= safeIndex;
            const isActive = ev.index === safeIndex;
            const isBad = visible && invertedEventIds.has(ev.id);
            const cx = xForTime(ev.realTimeMs);
            const cy = laneY[ev.node];
            return (
              <g
                key={ev.id}
                role="button"
                tabIndex={0}
                aria-label={`Event ${ev.id} on Node ${ev.node}: ${ev.label}`}
                opacity={visible ? 1 : 0.28}
                style={{ cursor: 'pointer' }}
                onClick={() => focusEvent(ev.index)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    focusEvent(ev.index);
                  }
                }}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isActive ? 9 : 7}
                  fill={isBad ? 'var(--sp-status-failed)' : isActive ? 'var(--sp-accent)' : 'var(--sp-surface)'}
                  stroke={isBad ? 'var(--sp-diff-rm-ink)' : 'var(--sp-accent)'}
                  strokeWidth={isActive ? '2.5' : '2'}
                />
                <text
                  x={cx}
                  y={cy - 14}
                  textAnchor="middle"
                  fill="var(--sp-ink)"
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="var(--sp-font-mono)"
                >
                  {ev.id} ({ev.physicalMs})
                </text>
                <text
                  x={cx}
                  y={cy + 22}
                  textAnchor="middle"
                  fill="var(--sp-ink-muted)"
                  fontSize="9.5"
                  fontFamily="var(--sp-font-mono)"
                >
                  L={ev.lamport}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div
        ref={tableRegionRef}
        className="sp-clock-table-wrap"
        role="region"
        tabIndex={0}
        aria-label="Event trace comparing true time, physical timestamp, Lamport clock, and vector clock"
      >
        <table className="sp-clock-table">
          <thead>
            <tr>
              <th scope="col">Event</th>
              <th scope="col">Node</th>
              <th scope="col">True time</th>
              <th scope="col">Physical ts</th>
              <th scope="col">Lamport (L)</th>
              <th scope="col">Vector [A, B, C]</th>
              <th scope="col">Event detail</th>
            </tr>
          </thead>
          <tbody>
            {events.map((ev) => {
              const visible = ev.index <= safeIndex;
              const active = ev.index === safeIndex;
              const inverted = visible && invertedEventIds.has(ev.id);
              return (
                <tr
                  key={ev.id}
                  className="sp-clock-row"
                  data-sp-event={ev.id}
                  data-sp-visible={visible ? 'true' : 'false'}
                  data-sp-active={active ? 'true' : 'false'}
                  data-sp-inverted={inverted ? 'true' : 'false'}
                >
                  <td>
                    <button
                      type="button"
                      className="sp-clock-row-btn"
                      onClick={() => focusEvent(ev.index)}
                      aria-current={active ? 'step' : undefined}
                    >
                      {ev.id}
                    </button>
                  </td>
                  <td className="sp-clock-mono">{ev.node}</td>
                  <td className="sp-clock-mono">{formatMs(ev.realTimeMs)}</td>
                  <td className="sp-clock-mono" data-sp-cell={`physical-${ev.id}`}>
                    <strong>{formatMs(ev.physicalMs)}</strong>
                    {inverted ? ' ⚠' : ''}
                  </td>
                  <td className="sp-clock-mono" data-sp-cell={`lamport-${ev.id}`}>
                    {ev.lamport}
                  </td>
                  <td className="sp-clock-mono" data-sp-cell={`vector-${ev.id}`}>
                    {formatVec(ev.vector)}
                  </td>
                  <td>
                    <strong>{ev.label}</strong>
                    <br />
                    <span style={{ color: 'var(--sp-ink-secondary)', fontSize: '0.78rem' }}>
                      {ev.detail}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="sp-clock-order-strip">
        <div>
          <strong>Physical LWW sort order:</strong>{' '}
          <span data-sp-physical-order>
            {physicalOrder.map((e) => `${e.id}(${e.physicalMs})`).join(' → ')}
          </span>
        </div>
        <div>
          <strong>Lamport (L, node) total order:</strong>{' '}
          <span data-sp-lamport-order>
            {lamportOrder.map((e) => `${e.id}(${e.lamport},${e.node})`).join(' → ')}
          </span>
        </div>
      </div>

      <div className="sp-clock-analysis">
        <div className={`sp-clock-card${hasInversion ? ' sp-clock-card-highlight' : ''}`} data-sp-inversions-panel>
          <h4>Physical-clock LWW inversions (X → Y, yet Phys(Y) &lt; Phys(X))</h4>
          {hasInversion ? (
            <ul>
              {causalInversionsAllPairs.map(({ before, after }) => (
                <li key={`${before.id}-${after.id}`}>
                  <strong>
                    {before.id} → {after.id}
                  </strong>
                  : physical clock stamps <code>{after.id}</code> at{' '}
                  <strong>{formatMs(after.physicalMs)}</strong> &lt; <code>{before.id}</code> at{' '}
                  <strong>{formatMs(before.physicalMs)}</strong>. LWW discards the causally-later event.
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ margin: 0 }}>
              No causal pair is inverted at Node B skew {formatOffset(skewB)}. Try dragging the slider past{' '}
              <strong>−40 ms</strong> (breaks <code>a2 → b1</code>) or past <strong>+125 ms</strong> (breaks{' '}
              <code>b2 → c2</code>).
            </p>
          )}
        </div>

        <div className={`sp-clock-card${concurrentPairs.length > 0 ? ' sp-clock-card-concurrent' : ''}`} data-sp-concurrent-panel>
          <h4>Concurrent events detected by Vector clocks (missed by Lamport)</h4>
          {concurrentPairs.length > 0 ? (
            <ul>
              {concurrentPairs.map(({ x, y, lamportNote }) => (
                <li key={`${x.id}-${y.id}`}>
                  <strong>
                    {x.id} ‖ {y.id}
                  </strong>
                  : <code>{formatVec(x.vector)}</code> vs <code>{formatVec(y.vector)}</code> — Lamport:{' '}
                  {lamportNote}.
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ margin: 0 }}>
              Step forward past <code>c1</code> or <code>a3</code> to expose concurrent events where vector slots diverge in both directions.
            </p>
          )}
        </div>
      </div>

      <p className="sp-clock-assumptions">
        <strong>ASSUMPTION:</strong> Deterministic, offline 3-node trace illustrating one order-reservation workflow (Node A fixed at 0 ms, Node C fixed at +80 ms, Node B adjustable from −500 ms to +500 ms; network hop delays of 40 ms and 45 ms). True time is shown only as an omniscient reference unavailable to any node in production.
      </p>
    </section>
  );
}
