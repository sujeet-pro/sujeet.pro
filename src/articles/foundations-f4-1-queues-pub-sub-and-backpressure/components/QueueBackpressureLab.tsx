import { useId, useMemo, useRef, useState } from 'react';

type StrategyId = 'unbounded' | 'bounded' | 'autoscale';

interface LabInputs {
  producerRate: number;
  consumerRatePerWorker: number;
  workers: number;
  queueCapacity: number;
  visibilityTimeoutSec: number;
  strategy: StrategyId;
  poisonPill: boolean;
}

type NumericKey =
  | 'producerRate'
  | 'consumerRatePerWorker'
  | 'workers'
  | 'queueCapacity'
  | 'visibilityTimeoutSec';

type DraftInputs = Record<NumericKey, string>;

interface StepSnapshot {
  minute: number;
  activeWorkers: number;
  scaled: boolean;
  arrivalDemand: number;
  capacity: number;
  depthEnd: number;
  dropped: number;
  dlqAdded: number;
  ageSec: number | null;
}

const DEFAULTS: LabInputs = {
  producerRate: 1200,
  consumerRatePerWorker: 20,
  workers: 50,
  queueCapacity: 1000,
  visibilityTimeoutSec: 30,
  strategy: 'bounded',
  poisonPill: false,
};

const POISON_FRACTION = 0.1;
const MAX_RECEIVE_COUNT = 3;
const TIMELINE_STEPS = 10;
const AUTOSCALE_THRESHOLD_RATIO = 0.5;
const AUTOSCALE_MULTIPLIER = 2;

const LIMITS: Record<NumericKey, { min: number; max: number; step: number; label: string; unit: string }> = {
  producerRate: {
    min: 0,
    max: 100_000,
    step: 50,
    label: 'Producer rate',
    unit: 'msg/min',
  },
  consumerRatePerWorker: {
    min: 1,
    max: 5_000,
    step: 1,
    label: 'Throughput / worker',
    unit: 'msg/min',
  },
  workers: {
    min: 1,
    max: 500,
    step: 1,
    label: 'Worker count',
    unit: 'workers',
  },
  queueCapacity: {
    min: 100,
    max: 100_000,
    step: 100,
    label: 'Queue capacity cap',
    unit: 'msgs',
  },
  visibilityTimeoutSec: {
    min: 1,
    max: 600,
    step: 1,
    label: 'Visibility timeout',
    unit: 's',
  },
};

const STRATEGIES: { id: StrategyId; label: string; short: string }[] = [
  {
    id: 'unbounded',
    label: 'Unbounded buffer',
    short: 'Never drops messages; backlog grows until broker or worker memory exhausts.',
  },
  {
    id: 'bounded',
    label: 'Bounded + drop/shed',
    short: 'Caps queue depth at capacity; sheds excess load explicitly when full.',
  },
  {
    id: 'autoscale',
    label: 'Autoscale trigger',
    short: 'Doubles workers one minute after depth hits 50% of capacity; sheds only if still full.',
  },
];

const clamp = (value: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;

const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');

const fmtDec = (n: number, digits = 1) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const fmtDurationSec = (sec: number | null) => {
  if (sec === null || !Number.isFinite(sec)) return 'Stalled';
  if (sec < 120) return `${fmtDec(sec, 1)} s`;
  return `${fmtDec(sec / 60, 1)} min`;
};

const makeDrafts = (values: LabInputs): DraftInputs => ({
  producerRate: String(values.producerRate),
  consumerRatePerWorker: String(values.consumerRatePerWorker),
  workers: String(values.workers),
  queueCapacity: String(values.queueCapacity),
  visibilityTimeoutSec: String(values.visibilityTimeoutSec),
});

interface SimulationResult {
  effectiveDemandPerMin: number;
  baseCapacityPerMin: number;
  scaledCapacityPerMin: number;
  netRatePerMin: number;
  scaledNetRatePerMin: number;
  processingTimeSec: number;
  dupRisk: 'low' | 'moderate' | 'high';
  dupRiskLabel: string;
  dupRiskDetail: string;
  timeToFullOrDrainLabel: string;
  timeToFullOrDrainDetail: string;
  oldestAgeFinalSec: number | null;
  peakDepth: number;
  peakAgeSec: number | null;
  totalDropped: number;
  totalDlq: number;
  scaledAtMinute: number | null;
  barMax: number;
  steps: StepSnapshot[];
}

function simulate(inputs: LabInputs): SimulationResult {
  const {
    producerRate,
    consumerRatePerWorker,
    workers,
    queueCapacity,
    visibilityTimeoutSec,
    strategy,
    poisonPill,
  } = inputs;

  // Poison pills (10% of arrivals) consume MAX_RECEIVE_COUNT attempts before routing to the DLQ.
  const demandMultiplier = poisonPill ? 1 + POISON_FRACTION * (MAX_RECEIVE_COUNT - 1) : 1;
  const effectiveDemandPerMin = Math.round(producerRate * demandMultiplier);
  const dlqPerMin = poisonPill ? Math.round(producerRate * POISON_FRACTION) : 0;

  const baseCapacityPerMin = workers * consumerRatePerWorker;
  const scaledWorkers = workers * AUTOSCALE_MULTIPLIER;
  const scaledCapacityPerMin = scaledWorkers * consumerRatePerWorker;

  const netRatePerMin = effectiveDemandPerMin - baseCapacityPerMin;
  const scaledNetRatePerMin = effectiveDemandPerMin - scaledCapacityPerMin;

  const processingTimeSec = 60 / consumerRatePerWorker;
  let dupRisk: 'low' | 'moderate' | 'high' = 'low';
  let dupRiskLabel = 'Low';
  let dupRiskDetail = `${fmtDec(processingTimeSec, 1)} s avg processing < ${visibilityTimeoutSec} s timeout.`;
  if (processingTimeSec > visibilityTimeoutSec) {
    dupRisk = 'high';
    dupRiskLabel = 'High';
    dupRiskDetail = `${fmtDec(processingTimeSec, 1)} s avg processing > ${visibilityTimeoutSec} s timeout (redelivery storm).`;
  } else if (processingTimeSec >= visibilityTimeoutSec * 0.8) {
    dupRisk = 'moderate';
    dupRiskLabel = 'Moderate';
    dupRiskDetail = `${fmtDec(processingTimeSec, 1)} s avg processing leaves <20% margin before ${visibilityTimeoutSec} s timeout.`;
  }

  let depth = 0;
  let scaledActive = false;
  let scaledAtMinute: number | null = null;
  let totalDropped = 0;
  let totalDlq = 0;
  let peakDepth = 0;
  let peakAgeSec: number | null = 0;
  const steps: StepSnapshot[] = [];

  for (let minute = 1; minute <= TIMELINE_STEPS; minute++) {
    const activeWorkers = scaledActive ? scaledWorkers : workers;
    const capacity = activeWorkers * consumerRatePerWorker;
    let nextDepth = depth + effectiveDemandPerMin - capacity;
    let dropped = 0;

    if (nextDepth < 0) nextDepth = 0;
    if (strategy !== 'unbounded' && nextDepth > queueCapacity) {
      dropped = nextDepth - queueCapacity;
      nextDepth = queueCapacity;
    }

    const ageSec = capacity > 0 ? (nextDepth / capacity) * 60 : null;
    totalDropped += dropped;
    totalDlq += dlqPerMin;
    if (nextDepth > peakDepth) peakDepth = nextDepth;
    if (ageSec !== null && (peakAgeSec === null || ageSec > peakAgeSec)) {
      peakAgeSec = ageSec;
    }

    steps.push({
      minute,
      activeWorkers,
      scaled: scaledActive,
      arrivalDemand: effectiveDemandPerMin,
      capacity,
      depthEnd: nextDepth,
      dropped,
      dlqAdded: dlqPerMin,
      ageSec,
    });

    depth = nextDepth;

    if (
      strategy === 'autoscale' &&
      !scaledActive &&
      depth >= queueCapacity * AUTOSCALE_THRESHOLD_RATIO
    ) {
      scaledActive = true;
      scaledAtMinute = minute;
    }
  }

  const lastStep = steps[steps.length - 1]!;
  const oldestAgeFinalSec = lastStep.ageSec;

  let timeToFullOrDrainLabel: string;
  let timeToFullOrDrainDetail: string;

  if (netRatePerMin > 0) {
    const ttfMin = queueCapacity / netRatePerMin;
    if (strategy === 'autoscale' && scaledAtMinute !== null && scaledNetRatePerMin < 0) {
      const scaledDrainMin = queueCapacity / Math.abs(scaledNetRatePerMin);
      timeToFullOrDrainLabel = `Peak ${fmtInt(peakDepth)}`;
      timeToFullOrDrainDetail = `Autoscaled at min ${scaledAtMinute}; full cap would drain in ${fmtDec(scaledDrainMin, 1)} min.`;
    } else if (strategy === 'unbounded') {
      timeToFullOrDrainLabel = `${fmtDec(ttfMin, 1)} min to cap`;
      timeToFullOrDrainDetail = `Passes ${fmtInt(queueCapacity)} msgs at min ${fmtDec(ttfMin, 1)}, then keeps growing (OOM risk).`;
    } else {
      timeToFullOrDrainLabel = `${fmtDec(ttfMin, 1)} min to full`;
      timeToFullOrDrainDetail = `Fills ${fmtInt(queueCapacity)}-msg cap in ${fmtDec(ttfMin, 1)} min, then sheds ${fmtInt(Math.max(0, (scaledAtMinute !== null ? scaledNetRatePerMin : netRatePerMin)))}/min.`;
    }
  } else if (netRatePerMin < 0) {
    const drainCapMin = queueCapacity / Math.abs(netRatePerMin);
    timeToFullOrDrainLabel = 'Draining / steady';
    timeToFullOrDrainDetail = `Headroom ${fmtInt(Math.abs(netRatePerMin))}/min; a full ${fmtInt(queueCapacity)}-msg queue drains in ${fmtDec(drainCapMin, 1)} min.`;
  } else {
    timeToFullOrDrainLabel = 'Balanced';
    timeToFullOrDrainDetail = 'Effective demand equals worker capacity; any traffic spike builds persistent lag.';
  }

  const barMax = Math.max(queueCapacity, peakDepth, 1);

  return {
    effectiveDemandPerMin,
    baseCapacityPerMin,
    scaledCapacityPerMin,
    netRatePerMin,
    scaledNetRatePerMin,
    processingTimeSec,
    dupRisk,
    dupRiskLabel,
    dupRiskDetail,
    timeToFullOrDrainLabel,
    timeToFullOrDrainDetail,
    oldestAgeFinalSec,
    peakDepth,
    peakAgeSec,
    totalDropped,
    totalDlq,
    scaledAtMinute,
    barMax,
    steps,
  };
}

const LAB_CSS = `
.sp-q-lab {
  margin: 1.8rem 0;
  padding: 20px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
}
.sp-q-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--sp-border);
}
.sp-q-kicker {
  margin: 0 0 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sp-accent);
}
.sp-q-title {
  margin: 0 0 4px;
  font-size: 1.25rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}
.sp-q-sub {
  margin: 0;
  font-size: 0.88rem;
  color: var(--sp-ink-secondary);
  max-width: 68ch;
}
.sp-q-reset {
  padding: 6px 12px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface-subtle);
  color: var(--sp-ink);
  font-size: 0.82rem;
  font-weight: 600;
}
.sp-q-reset:hover { border-color: var(--sp-accent); }
.sp-q-inputs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
}
@media (max-width: 960px) {
  .sp-q-inputs { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 620px) {
  .sp-q-inputs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 420px) {
  .sp-q-inputs { grid-template-columns: minmax(0, 1fr); }
}
.sp-q-field {
  display: grid;
  gap: 5px;
  padding: 10px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-q-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--sp-ink);
}
.sp-q-input-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sp-q-input {
  width: 100%;
  min-width: 0;
  padding: 6px 8px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-family: var(--sp-font-mono);
  font-size: 0.88rem;
}
.sp-q-unit {
  flex-shrink: 0;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  color: var(--sp-ink-secondary);
}
.sp-q-controls-row {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: 14px;
  margin-top: 14px;
}
@media (max-width: 820px) {
  .sp-q-controls-row { grid-template-columns: minmax(0, 1fr); }
}
.sp-q-fieldset {
  margin: 0;
  padding: 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-q-legend {
  padding: 0 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-q-strategy-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 6px;
}
@media (max-width: 680px) {
  .sp-q-strategy-grid { grid-template-columns: minmax(0, 1fr); }
}
.sp-q-opt {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface);
  cursor: pointer;
  font-size: 0.82rem;
  line-height: 1.38;
}
.sp-q-opt[data-sp-selected="true"] {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
}
.sp-q-opt input {
  margin-top: 3px;
  accent-color: var(--sp-accent);
  flex-shrink: 0;
}
.sp-q-opt-title {
  display: block;
  font-weight: 600;
  color: var(--sp-ink);
}
.sp-q-opt-desc {
  display: block;
  margin-top: 2px;
  font-size: 0.75rem;
  color: var(--sp-ink-secondary);
}
.sp-q-toggle-wrap {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-q-toggle {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
  font-size: 0.84rem;
  line-height: 1.4;
}
.sp-q-toggle input {
  width: 18px;
  height: 18px;
  margin-top: 2px;
  accent-color: var(--sp-accent);
  flex-shrink: 0;
}
.sp-q-status-line {
  margin: 12px 0 0;
  padding: 8px 12px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
  color: var(--sp-ink-secondary);
}
.sp-q-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}
@media (max-width: 820px) {
  .sp-q-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 440px) {
  .sp-q-metrics { grid-template-columns: minmax(0, 1fr); }
}
.sp-q-metric {
  padding: 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-q-metric-label {
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-q-metric-value {
  margin-top: 5px;
  font-family: var(--sp-font-mono);
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--sp-ink);
  overflow-wrap: anywhere;
}
.sp-q-metric-note {
  margin-top: 4px;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--sp-ink-secondary);
}
.sp-q-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
  font-weight: 700;
  border: 1px solid transparent;
}
.sp-q-badge[data-sp-tone="healthy"] {
  background: var(--sp-status-healthy-soft);
  color: var(--sp-diff-add-ink);
  border-color: var(--sp-status-healthy);
}
.sp-q-badge[data-sp-tone="degraded"] {
  background: var(--sp-status-degraded-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-degraded);
}
.sp-q-badge[data-sp-tone="failed"] {
  background: var(--sp-status-failed-soft);
  color: var(--sp-diff-rm-ink);
  border-color: var(--sp-status-failed);
}
.sp-q-chart-panel {
  margin-top: 16px;
  padding: 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
}
.sp-q-chart-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 12px;
}
.sp-q-chart-title {
  margin: 0;
  font-family: var(--sp-font-mono);
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-q-legend-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 0.75rem;
  color: var(--sp-ink-secondary);
}
.sp-q-swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  margin-right: 5px;
  vertical-align: -1px;
}
.sp-q-bars-wrap {
  position: relative;
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 8px;
  align-items: end;
  height: 190px;
  padding: 18px 4px 0;
  border-bottom: 1px solid var(--sp-border-strong);
}
@media (max-width: 560px) {
  .sp-q-bars-wrap { gap: 4px; height: 160px; }
}
.sp-q-cap-line {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 1.5px dashed var(--sp-status-degraded);
  pointer-events: none;
}
.sp-q-cap-tag {
  position: absolute;
  right: 4px;
  top: -17px;
  font-family: var(--sp-font-mono);
  font-size: 0.68rem;
  font-weight: 600;
  color: var(--sp-ink-secondary);
  background: var(--sp-surface);
  padding: 0 4px;
}
.sp-q-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  height: 100%;
  min-width: 0;
}
.sp-q-bar-val {
  font-family: var(--sp-font-mono);
  font-size: 0.68rem;
  color: var(--sp-ink-secondary);
  margin-bottom: 3px;
  white-space: nowrap;
}
.sp-q-bar-stack {
  width: 100%;
  max-width: 44px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  border-radius: 4px 4px 0 0;
  overflow: hidden;
  min-height: 2px;
}
.sp-q-bar-depth {
  width: 100%;
  background: var(--sp-accent);
  transition: height 140ms ease;
}
.sp-q-bar-depth[data-sp-over="true"] {
  background: var(--sp-status-failed);
}
.sp-q-bar-depth[data-sp-scaled="true"] {
  background: var(--sp-status-healthy);
}
.sp-q-bar-dropped {
  width: 100%;
  background: var(--sp-status-degraded);
}
.sp-q-xaxis {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 8px;
  margin-top: 6px;
  text-align: center;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  color: var(--sp-ink-secondary);
}
.sp-q-tablewrap {
  margin-top: 14px;
  overflow-x: auto;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
}
.sp-q-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--sp-font-mono);
  font-size: 0.76rem;
  margin: 0;
  display: table;
}
.sp-q-table th, .sp-q-table td {
  padding: 6px 10px;
  border-top: 1px solid var(--sp-border);
  text-align: right;
  white-space: nowrap;
}
.sp-q-table th:first-child, .sp-q-table td:first-child { text-align: left; }
.sp-q-table thead th {
  border-top: none;
  background: var(--sp-surface-subtle);
  color: var(--sp-ink-secondary);
  font-weight: 700;
}
.sp-q-caption {
  margin: 12px 0 0;
  font-size: 0.76rem;
  line-height: 1.5;
  color: var(--sp-ink-secondary);
}
`;

export default function QueueBackpressureLab() {
  const headingId = useId();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);
  const [inputs, setInputs] = useState<LabInputs>(DEFAULTS);
  const [drafts, setDrafts] = useState<DraftInputs>(() => makeDrafts(DEFAULTS));

  const sim = useMemo(() => simulate(inputs), [inputs]);

  const updateDraft = (key: NumericKey, raw: string) => {
    setDrafts((prev) => ({ ...prev, [key]: raw }));
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    const { min, max } = LIMITS[key];
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) return;
    setInputs((prev) => ({ ...prev, [key]: parsed }));
  };

  const commitDraft = (key: NumericKey) => {
    const raw = drafts[key].trim();
    const { min, max } = LIMITS[key];
    const parsed = Number(raw);
    if (raw === '' || !Number.isFinite(parsed)) {
      setDrafts((prev) => ({ ...prev, [key]: String(inputs[key]) }));
      return;
    }
    const clamped = clamp(parsed, min, max);
    setInputs((prev) => ({ ...prev, [key]: clamped }));
    setDrafts((prev) => ({ ...prev, [key]: String(clamped) }));
  };

  const resetDefaults = () => {
    setInputs(DEFAULTS);
    setDrafts(makeDrafts(DEFAULTS));
    firstInputRef.current?.focus();
  };

  const capLineBottomPct = clamp((inputs.queueCapacity / sim.barMax) * 100, 4, 100);
  const netTone: 'healthy' | 'degraded' | 'failed' =
    sim.netRatePerMin < 0 ? 'healthy' : sim.netRatePerMin === 0 ? 'degraded' : 'failed';
  const dupTone: 'healthy' | 'degraded' | 'failed' =
    sim.dupRisk === 'low' ? 'healthy' : sim.dupRisk === 'moderate' ? 'degraded' : 'failed';

  const conciseStatus = `Strategy ${inputs.strategy}; net ${sim.netRatePerMin >= 0 ? '+' : ''}${fmtInt(sim.netRatePerMin)}/min; min 10 depth ${fmtInt(sim.steps[9]!.depthEnd)}; dropped ${fmtInt(sim.totalDropped)}; DLQ ${fmtInt(sim.totalDlq)}; duplicate risk ${sim.dupRiskLabel}.`;

  return (
    <section
      className="sp-q-lab"
      data-sp-queue-lab
      data-sp-strategy={inputs.strategy}
      data-sp-poison={inputs.poisonPill ? 'true' : 'false'}
      data-sp-dup-risk={sim.dupRisk}
      data-sp-net-rate={String(sim.netRatePerMin)}
      aria-labelledby={headingId}
    >
      <style>{LAB_CSS}</style>

      <div className="sp-q-head">
        <div>
          <p className="sp-q-kicker">Interactive lab</p>
          <h3 id={headingId} className="sp-q-title">
            Queue Depth, Age &amp; Backpressure Simulator
          </h3>
          <p className="sp-q-sub">
            Adjust arrival rate, worker capacity, queue cap, and visibility timeout to inspect backlog growth, oldest-message age, dropped load, DLQ buildup, and duplicate-delivery risk across a 10-minute window.
          </p>
        </div>
        <button type="button" className="sp-q-reset" onClick={resetDefaults}>
          Reset defaults
        </button>
      </div>

      <div className="sp-q-inputs">
        {(Object.keys(LIMITS) as NumericKey[]).map((key, idx) => {
          const meta = LIMITS[key];
          const inputId = `${headingId}-${key}`;
          return (
            <div key={key} className="sp-q-field">
              <label htmlFor={inputId} className="sp-q-label">
                {meta.label}
              </label>
              <div className="sp-q-input-row">
                <input
                  ref={idx === 0 ? firstInputRef : undefined}
                  id={inputId}
                  data-sp-input={key}
                  type="number"
                  inputMode="numeric"
                  className="sp-q-input"
                  min={meta.min}
                  max={meta.max}
                  step={meta.step}
                  value={drafts[key]}
                  onChange={(e) => updateDraft(key, e.target.value)}
                  onBlur={() => commitDraft(key)}
                />
                <span className="sp-q-unit">{meta.unit}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="sp-q-controls-row">
        <fieldset className="sp-q-fieldset">
          <legend className="sp-q-legend">Backpressure strategy</legend>
          <div className="sp-q-strategy-grid">
            {STRATEGIES.map((opt) => (
              <label
                key={opt.id}
                className="sp-q-opt"
                data-sp-selected={inputs.strategy === opt.id ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name={`${headingId}-strategy`}
                  value={opt.id}
                  checked={inputs.strategy === opt.id}
                  onChange={() => setInputs((prev) => ({ ...prev, strategy: opt.id }))}
                />
                <span>
                  <span className="sp-q-opt-title">{opt.label}</span>
                  <span className="sp-q-opt-desc">{opt.short}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="sp-q-toggle-wrap">
          <label className="sp-q-toggle">
            <input
              type="checkbox"
              data-sp-toggle="poison-pill"
              checked={inputs.poisonPill}
              onChange={(e) => setInputs((prev) => ({ ...prev, poisonPill: e.target.checked }))}
            />
            <span>
              <span className="sp-q-opt-title">Inject poison pills (10%)</span>
              <span className="sp-q-opt-desc">
                Malformed payloads consume {MAX_RECEIVE_COUNT} attempts (+20% retry work) before moving to the DLQ.
              </span>
            </span>
          </label>
        </div>
      </div>

      <p
        ref={statusRef}
        className="sp-q-status-line"
        data-sp-status-line
        role="status"
        aria-live="polite"
      >
        {conciseStatus}
      </p>

      <div className="sp-q-metrics">
        <div className="sp-q-metric" data-sp-metric="net-rate">
          <div className="sp-q-metric-label">Net accumulation</div>
          <div className="sp-q-metric-value">
            <span className="sp-q-badge" data-sp-tone={netTone}>
              {sim.netRatePerMin > 0 ? `+${fmtInt(sim.netRatePerMin)}` : fmtInt(sim.netRatePerMin)} / min
            </span>
          </div>
          <div className="sp-q-metric-note">
            Demand {fmtInt(sim.effectiveDemandPerMin)}/min vs {fmtInt(sim.baseCapacityPerMin)}/min base capacity.
          </div>
        </div>

        <div className="sp-q-metric" data-sp-metric="time-to-full">
          <div className="sp-q-metric-label">Time to full / drain</div>
          <div className="sp-q-metric-value">{sim.timeToFullOrDrainLabel}</div>
          <div className="sp-q-metric-note">{sim.timeToFullOrDrainDetail}</div>
        </div>

        <div className="sp-q-metric" data-sp-metric="oldest-age">
          <div className="sp-q-metric-label">Oldest-message age</div>
          <div className="sp-q-metric-value">{fmtDurationSec(sim.oldestAgeFinalSec)}</div>
          <div className="sp-q-metric-note">
            At min 10 (peak {fmtDurationSec(sim.peakAgeSec)}). Shed: {fmtInt(sim.totalDropped)} · DLQ: {fmtInt(sim.totalDlq)}.
          </div>
        </div>

        <div className="sp-q-metric" data-sp-metric="dup-risk">
          <div className="sp-q-metric-label">Duplicate risk</div>
          <div className="sp-q-metric-value">
            <span className="sp-q-badge" data-sp-tone={dupTone}>
              {sim.dupRiskLabel}
            </span>
          </div>
          <div className="sp-q-metric-note">{sim.dupRiskDetail}</div>
        </div>
      </div>

      <div className="sp-q-chart-panel">
        <div className="sp-q-chart-head">
          <h4 className="sp-q-chart-title">10-minute queue depth timeline</h4>
          <div className="sp-q-legend-inline">
            <span>
              <span className="sp-q-swatch" style={{ background: 'var(--sp-accent)' }} />
              Depth (within cap)
            </span>
            <span>
              <span className="sp-q-swatch" style={{ background: 'var(--sp-status-failed)' }} />
              Over cap (OOM risk)
            </span>
            <span>
              <span className="sp-q-swatch" style={{ background: 'var(--sp-status-healthy)' }} />
              Autoscaled workers active
            </span>
            <span>
              <span className="sp-q-swatch" style={{ background: 'var(--sp-status-degraded)' }} />
              Dropped / shed
            </span>
          </div>
        </div>

        <div className="sp-q-bars-wrap" role="img" aria-label={`10-step bar chart of queue depth; peak ${fmtInt(sim.peakDepth)} messages, total dropped ${fmtInt(sim.totalDropped)}, DLQ ${fmtInt(sim.totalDlq)}`}>
          <div className="sp-q-cap-line" style={{ bottom: `${capLineBottomPct}%` }}>
            <span className="sp-q-cap-tag">cap {fmtInt(inputs.queueCapacity)}</span>
          </div>
          {sim.steps.map((step) => {
            const depthPct = clamp((step.depthEnd / sim.barMax) * 100, 0, 100);
            const dropDisplay = step.dropped > 0 ? clamp((step.dropped / sim.barMax) * 100, 4, 24) : 0;
            const overCap = inputs.strategy === 'unbounded' && step.depthEnd > inputs.queueCapacity;
            return (
              <div key={step.minute} className="sp-q-col" data-sp-step={String(step.minute)}>
                <span className="sp-q-bar-val">{fmtInt(step.depthEnd)}</span>
                <div className="sp-q-bar-stack" style={{ height: `${Math.max(depthPct, step.depthEnd > 0 ? 3 : 0)}%` }}>
                  {dropDisplay > 0 && (
                    <div
                      className="sp-q-bar-dropped"
                      style={{ height: `${Math.min(dropDisplay, 40)}%` }}
                      title={`Dropped at min ${step.minute}: ${fmtInt(step.dropped)}`}
                    />
                  )}
                  <div
                    className="sp-q-bar-depth"
                    data-sp-over={overCap ? 'true' : 'false'}
                    data-sp-scaled={step.scaled ? 'true' : 'false'}
                    style={{ height: '100%' }}
                    title={`Min ${step.minute}: depth ${fmtInt(step.depthEnd)}, age ${fmtDurationSec(step.ageSec)}, dropped ${fmtInt(step.dropped)}, DLQ +${fmtInt(step.dlqAdded)}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="sp-q-xaxis" aria-hidden="true">
          {sim.steps.map((step) => (
            <span key={step.minute}>
              {step.minute}m{step.scaled ? '*' : ''}
            </span>
          ))}
        </div>

        <div
          className="sp-q-tablewrap"
          role="region"
          aria-label="10-minute queue simulation timeline table"
          tabIndex={0}
        >
          <table className="sp-q-table">
            <thead>
              <tr>
                <th>Min</th>
                <th>Workers</th>
                <th>Demand/m</th>
                <th>Cap/m</th>
                <th>Depth</th>
                <th>Age</th>
                <th>Dropped</th>
                <th>DLQ +</th>
              </tr>
            </thead>
            <tbody>
              {sim.steps.map((step) => (
                <tr key={step.minute}>
                  <td>{step.minute}m{step.scaled ? ' (scaled)' : ''}</td>
                  <td>{fmtInt(step.activeWorkers)}</td>
                  <td>{fmtInt(step.arrivalDemand)}</td>
                  <td>{fmtInt(step.capacity)}</td>
                  <td>{fmtInt(step.depthEnd)}</td>
                  <td>{fmtDurationSec(step.ageSec)}</td>
                  <td>{fmtInt(step.dropped)}</td>
                  <td>{fmtInt(step.dlqAdded)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="sp-q-caption">
        <strong>ASSUMPTION:</strong> Deterministic, offline fluid-queue model starting from depth 0. Oldest-message age uses Little&apos;s Law (<code>depth / active capacity</code>). Poison-pill mode assumes 10% malformed arrivals consuming {MAX_RECEIVE_COUNT} attempts each before moving to a DLQ. Autoscale doubles worker count on the minute after depth reaches 50% of queue capacity (*). No live network calls are made.
      </p>
    </section>
  );
}
