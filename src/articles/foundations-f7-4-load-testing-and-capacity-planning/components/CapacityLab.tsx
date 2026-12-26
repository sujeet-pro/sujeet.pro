import { useMemo, useState } from 'react';

type WorkloadModel = 'open' | 'closed';

interface LabInputs {
  avgPageViewsPerMin: number;
  peakMultiplier: number;
  requestsPerPageView: number;
  cacheHitPct: number;
  serviceTimeMs: number;
  targetUtilPct: number;
  model: WorkloadModel;
}

const DEFAULTS: LabInputs = {
  avgPageViewsPerMin: 20_000,
  peakMultiplier: 5,
  requestsPerPageView: 6,
  cacheHitPct: 80,
  serviceTimeMs: 50,
  targetUtilPct: 70,
  model: 'open',
};

const clamp = (value: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;

const ceilSafe = (value: number) => Math.ceil(value - 1e-9);

const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');

const fmtDec = (n: number, digits = 1) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const CURVE_POINTS = Array.from({ length: 19 }, (_, idx) => {
  const rho = (idx + 1) * 0.05; // 0.05 .. 0.95
  return { rho, factor: 1 / (1 - rho) };
});

type NumericKey =
  | 'avgPageViewsPerMin'
  | 'peakMultiplier'
  | 'requestsPerPageView'
  | 'serviceTimeMs';

type DraftInputs = Record<NumericKey, string>;

const makeDrafts = (values: LabInputs): DraftInputs => ({
  avgPageViewsPerMin: String(values.avgPageViewsPerMin),
  peakMultiplier: String(values.peakMultiplier),
  requestsPerPageView: String(values.requestsPerPageView),
  serviceTimeMs: String(values.serviceTimeMs),
});

export default function CapacityLab() {
  const [inputs, setInputs] = useState<LabInputs>(DEFAULTS);
  const [drafts, setDrafts] = useState<DraftInputs>(() => makeDrafts(DEFAULTS));

  const updateDraftNumber = (key: NumericKey, raw: string, min: number, max: number) => {
    setDrafts((prev) => ({ ...prev, [key]: raw }));
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) return;
    setInputs((prev) => ({ ...prev, [key]: parsed }));
  };

  const commitDraftNumber = (key: NumericKey, min: number, max: number) => {
    const raw = drafts[key].trim();
    const parsed = Number(raw);
    if (raw === '' || !Number.isFinite(parsed)) {
      setDrafts((prev) => ({ ...prev, [key]: String(inputs[key]) }));
      return;
    }
    const clamped = clamp(parsed, min, max);
    setInputs((prev) => ({ ...prev, [key]: clamped }));
    setDrafts((prev) => ({ ...prev, [key]: String(clamped) }));
  };

  const updateRangeNumber = (key: 'cacheHitPct' | 'targetUtilPct', raw: string, min: number, max: number) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    setInputs((prev) => ({ ...prev, [key]: clamp(parsed, min, max) }));
  };

  const resetDefaults = () => {
    setInputs(DEFAULTS);
    setDrafts(makeDrafts(DEFAULTS));
  };

  const results = useMemo(() => {
    const {
      avgPageViewsPerMin,
      peakMultiplier,
      requestsPerPageView,
      cacheHitPct,
      serviceTimeMs,
      targetUtilPct,
    } = inputs;

    const missFraction = (100 - cacheHitPct) / 100;
    const avgPvPerSec = avgPageViewsPerMin / 60;
    const peakPvPerMin = avgPageViewsPerMin * peakMultiplier;
    const peakPvPerSec = peakPvPerMin / 60;

    const avgEdgeReqPerMin = avgPageViewsPerMin * requestsPerPageView;
    const avgEdgeReqPerSec = avgEdgeReqPerMin / 60;
    const peakEdgeReqPerMin = peakPvPerMin * requestsPerPageView;
    const peakEdgeReqPerSec = peakEdgeReqPerMin / 60;

    const avgOriginReqPerMin = avgEdgeReqPerMin * missFraction;
    const avgOriginReqPerSec = avgOriginReqPerMin / 60;
    const peakOriginReqPerMin = peakEdgeReqPerMin * missFraction;
    const peakOriginReqPerSec = peakOriginReqPerMin / 60;

    const serviceTimeSec = serviceTimeMs / 1000;
    const rho = targetUtilPct / 100;

    // Little's Law: L = λ × W (evaluated at base service time S)
    const minInServiceSlots = peakOriginReqPerSec * serviceTimeSec;
    const requiredSlots = Math.max(1, ceilSafe(minInServiceSlots / rho));
    const headroomSlots = Math.max(0, requiredSlots - ceilSafe(minInServiceSlots));

    // Illustrative M/M/1 single-server factors (NOT a production multi-server latency prediction)
    const mm1ResponseFactor = 1 / (1 - rho);
    const mm1WaitFactor = rho / (1 - rho);
    const mm1WaitMs = serviceTimeMs * mm1WaitFactor;
    const mm1ResponseMs = serviceTimeMs * mm1ResponseFactor;
    const mm1InFlight = peakOriginReqPerSec * (mm1ResponseMs / 1000);

    // 10× latency spike comparison (open vs closed / coordinated omission)
    const spikeServiceMs = serviceTimeMs * 10;
    const spikeServiceSec = spikeServiceMs / 1000;
    const openSpikeVus = Math.max(1, ceilSafe(peakOriginReqPerSec * spikeServiceSec));
    const recommendedPreAllocatedVus = Math.max(1, ceilSafe(minInServiceSlots * 1.5));
    const recommendedMaxVus = Math.max(recommendedPreAllocatedVus, ceilSafe(openSpikeVus * 1.2));

    // Closed loop bounded at `requiredSlots` virtual users with 0 think time
    const closedNormalRps = requiredSlots / serviceTimeSec;
    const closedSpikeRps = requiredSlots / spikeServiceSec;
    const closedSpikeRpm = closedSpikeRps * 60;
    const droppedRatioPct =
      peakOriginReqPerSec > 0
        ? Math.max(0, ((peakOriginReqPerSec - closedSpikeRps) / peakOriginReqPerSec) * 100)
        : 0;

    return {
      missFraction,
      avgPvPerSec,
      peakPvPerMin,
      peakPvPerSec,
      avgEdgeReqPerMin,
      avgEdgeReqPerSec,
      peakEdgeReqPerMin,
      peakEdgeReqPerSec,
      avgOriginReqPerMin,
      avgOriginReqPerSec,
      peakOriginReqPerMin,
      peakOriginReqPerSec,
      serviceTimeSec,
      rho,
      minInServiceSlots,
      requiredSlots,
      headroomSlots,
      mm1ResponseFactor,
      mm1WaitFactor,
      mm1WaitMs,
      mm1ResponseMs,
      mm1InFlight,
      spikeServiceMs,
      openSpikeVus,
      recommendedPreAllocatedVus,
      recommendedMaxVus,
      closedNormalRps,
      closedSpikeRps,
      closedSpikeRpm,
      droppedRatioPct,
    };
  }, [inputs]);

  // SVG chart coordinates (fixed viewBox → zero CLS)
  const svgW = 520;
  const svgH = 190;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const maxFactor = 20; // 1/(1-0.95) = 20

  const toX = (rho: number) => padL + (rho / 1) * plotW;
  const toY = (factor: number) => padT + plotH - (Math.min(factor, maxFactor) / maxFactor) * plotH;

  const pathD = CURVE_POINTS.map(
    (pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.rho).toFixed(1)} ${toY(pt.factor).toFixed(1)}`,
  ).join(' ');

  const currentX = toX(results.rho);
  const currentY = toY(results.mm1ResponseFactor);

  return (
    <section
      className="sp-capacity-lab"
      data-sp-capacity-lab
      aria-labelledby="sp-capacity-lab-title"
    >
      <style>{`
        .sp-capacity-lab {
          margin: 1.8rem 0;
          padding: 20px;
          border: 1px solid var(--sp-border-strong);
          border-radius: var(--sp-radius-lg);
          background: var(--sp-surface);
          box-shadow: var(--sp-shadow-sm);
        }
        .sp-cap-head {
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          justify-content: space-between;
          gap: 10px 16px;
          margin-bottom: 10px;
        }
        .sp-cap-head h3 {
          margin: 0;
          font-size: 1.15rem;
          letter-spacing: -0.01em;
        }
        .sp-cap-reset {
          padding: 5px 12px;
          border-radius: var(--sp-radius-sm);
          border: 1px solid var(--sp-border-strong);
          background: var(--sp-surface-subtle);
          color: var(--sp-ink);
          font-size: 0.8rem;
          font-weight: 600;
        }
        .sp-cap-reset:hover {
          border-color: var(--sp-accent);
        }
        .sp-cap-lead {
          margin: 0 0 16px;
          font-size: 0.92rem;
          color: var(--sp-ink-secondary);
          max-width: var(--sp-measure);
        }
        .sp-cap-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          margin-bottom: 14px;
        }
        @media (max-width: 820px) {
          .sp-cap-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 520px) {
          .sp-cap-grid { grid-template-columns: minmax(0, 1fr); }
          .sp-capacity-lab { padding: 14px; }
        }
        .sp-cap-field {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 10px 12px;
          border: 1px solid var(--sp-border);
          border-radius: var(--sp-radius-sm);
          background: var(--sp-surface-subtle);
        }
        .sp-cap-field label {
          font-size: 0.78rem;
          font-weight: 600;
          color: var(--sp-ink-secondary);
        }
        .sp-cap-field input[type="number"] {
          width: 100%;
          padding: 6px 8px;
          border: 1px solid var(--sp-border-strong);
          border-radius: 5px;
          background: var(--sp-surface);
          color: var(--sp-ink);
          font-family: var(--sp-font-mono);
          font-size: 0.92rem;
        }
        .sp-cap-field input[type="range"] {
          width: 100%;
          accent-color: var(--sp-accent);
          margin: 4px 0 0;
        }
        .sp-cap-hint {
          font-size: 0.72rem;
          color: var(--sp-ink-muted);
          font-family: var(--sp-font-mono);
        }
        .sp-cap-toggle {
          margin: 0 0 16px;
          padding: 12px;
          border: 1px solid var(--sp-border);
          border-radius: var(--sp-radius-sm);
          background: var(--sp-surface-subtle);
        }
        .sp-cap-toggle legend {
          padding: 0 6px;
          font-size: 0.78rem;
          font-weight: 700;
          font-family: var(--sp-font-mono);
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--sp-ink-muted);
        }
        .sp-cap-radios {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 640px) {
          .sp-cap-radios { grid-template-columns: minmax(0, 1fr); }
        }
        .sp-cap-radio {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          padding: 9px 11px;
          border: 1px solid var(--sp-border);
          border-radius: 6px;
          background: var(--sp-surface);
          cursor: pointer;
          font-size: 0.85rem;
        }
        .sp-cap-radio[data-sp-active="true"] {
          border-color: var(--sp-accent);
          background: var(--sp-accent-soft);
        }
        .sp-cap-radio input {
          margin-top: 3px;
          accent-color: var(--sp-accent);
        }
        .sp-cap-radio-sub {
          display: block;
          font-size: 0.76rem;
          color: var(--sp-ink-secondary);
          margin-top: 2px;
        }
        .sp-cap-summary {
          margin: 0 0 14px;
          padding: 10px 14px;
          border-left: 3px solid var(--sp-accent);
          border-radius: 6px;
          background: var(--sp-accent-soft);
          font-size: 0.88rem;
          color: var(--sp-ink);
        }
        .sp-cap-cards {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
          margin-bottom: 16px;
        }
        @media (max-width: 900px) {
          .sp-cap-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 480px) {
          .sp-cap-cards { grid-template-columns: minmax(0, 1fr); }
        }
        .sp-cap-stat {
          padding: 10px 12px;
          border: 1px solid var(--sp-border);
          border-radius: var(--sp-radius-sm);
          background: var(--sp-surface-subtle);
        }
        .sp-cap-stat-label {
          font-family: var(--sp-font-mono);
          font-size: 0.68rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--sp-ink-muted);
        }
        .sp-cap-stat-value {
          margin-top: 4px;
          font-family: var(--sp-font-mono);
          font-size: 1.15rem;
          font-weight: 700;
          color: var(--sp-ink);
        }
        .sp-cap-stat-sub {
          margin-top: 2px;
          font-size: 0.74rem;
          color: var(--sp-ink-secondary);
        }
        .sp-cap-badge {
          display: inline-block;
          margin-left: 6px;
          padding: 1px 6px;
          border-radius: 999px;
          border: 1px solid var(--sp-status-degraded);
          background: var(--sp-status-degraded-soft);
          color: var(--sp-ink);
          font-family: var(--sp-font-mono);
          font-size: 0.65rem;
          font-weight: 600;
          vertical-align: middle;
        }
        .sp-cap-model-box {
          margin: 14px 0;
          padding: 12px 14px;
          border-radius: var(--sp-radius-sm);
          border: 1px solid var(--sp-border);
          background: var(--sp-surface-subtle);
          font-size: 0.86rem;
        }
        .sp-cap-model-box[data-sp-model="closed"] {
          border-left: 3px solid var(--sp-status-degraded);
          background: var(--sp-status-degraded-soft);
        }
        .sp-cap-model-box[data-sp-model="open"] {
          border-left: 3px solid var(--sp-status-healthy);
          background: var(--sp-status-healthy-soft);
        }
        .sp-cap-chart-wrap {
          margin: 14px 0;
          padding: 12px;
          border: 1px solid var(--sp-border);
          border-radius: var(--sp-radius-sm);
          background: var(--sp-bg);
          overflow-x: auto;
        }
        .sp-cap-chart-cap {
          margin: 0 0 8px;
          font-size: 0.78rem;
          color: var(--sp-ink-secondary);
        }
        .sp-cap-table-wrap {
          overflow-x: auto;
        }
        .sp-cap-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.84rem;
          margin: 8px 0 12px;
        }
        .sp-cap-table caption {
          text-align: left;
          font-size: 0.76rem;
          color: var(--sp-ink-muted);
          padding-bottom: 6px;
        }
        .sp-cap-table th, .sp-cap-table td {
          padding: 7px 10px;
          border-top: 1px solid var(--sp-border);
          text-align: left;
          vertical-align: top;
        }
        .sp-cap-table thead th {
          background: var(--sp-surface-subtle);
          font-size: 0.74rem;
          color: var(--sp-ink-secondary);
        }
        .sp-cap-num {
          font-family: var(--sp-font-mono);
          white-space: nowrap;
        }
        .sp-cap-foot {
          margin: 8px 0 0;
          font-size: 0.76rem;
          color: var(--sp-ink-muted);
        }
      `}</style>

      <div className="sp-cap-head">
        <h3 id="sp-capacity-lab-title">Capacity and workload model calculator</h3>
        <button
          type="button"
          className="sp-cap-reset"
          onClick={resetDefaults}
          data-sp-capacity-reset
        >
          Reset defaults
        </button>
      </div>

      <p className="sp-cap-lead">
        Defaults match the Northloom design frame (20K avg page views/min, 5× peak ASSUMPTION). Adjust any input to
        recompute origin rates, Little’s Law concurrency, utilization headroom, illustrative M/M/1 queueing factors, and
        open-vs-closed behavior during a 10× latency spike.
      </p>

      <div className="sp-cap-grid">
        <div className="sp-cap-field">
          <label htmlFor="sp-cap-pv">Avg page views / min</label>
          <input
            id="sp-cap-pv"
            type="number"
            min={100}
            max={500000}
            step={100}
            value={drafts.avgPageViewsPerMin}
            onChange={(e) => updateDraftNumber('avgPageViewsPerMin', e.currentTarget.value, 100, 500000)}
            onBlur={() => commitDraftNumber('avgPageViewsPerMin', 100, 500000)}
          />
          <span className="sp-cap-hint">{fmtDec(results.avgPvPerSec, 1)} pv/s avg</span>
        </div>

        <div className="sp-cap-field">
          <label htmlFor="sp-cap-peak">Peak multiplier (×)</label>
          <input
            id="sp-cap-peak"
            type="number"
            min={1}
            max={20}
            step={0.5}
            value={drafts.peakMultiplier}
            onChange={(e) => updateDraftNumber('peakMultiplier', e.currentTarget.value, 1, 20)}
            onBlur={() => commitDraftNumber('peakMultiplier', 1, 20)}
          />
          <span className="sp-cap-hint">{fmtInt(results.peakPvPerMin)} pv/min peak</span>
        </div>

        <div className="sp-cap-field">
          <label htmlFor="sp-cap-req-pv">Dynamic requests / page view</label>
          <input
            id="sp-cap-req-pv"
            type="number"
            min={1}
            max={50}
            step={1}
            value={drafts.requestsPerPageView}
            onChange={(e) => updateDraftNumber('requestsPerPageView', e.currentTarget.value, 1, 50)}
            onBlur={() => commitDraftNumber('requestsPerPageView', 1, 50)}
          />
          <span className="sp-cap-hint">{fmtInt(results.peakEdgeReqPerMin)} edge req/min peak</span>
        </div>

        <div className="sp-cap-field">
          <label htmlFor="sp-cap-cache">Shared-cache hit ratio (%)</label>
          <input
            id="sp-cap-cache"
            type="range"
            min={0}
            max={99}
            step={1}
            value={inputs.cacheHitPct}
            aria-valuetext={`${inputs.cacheHitPct}% cache hit, ${100 - inputs.cacheHitPct}% miss to origin`}
            onChange={(e) => updateRangeNumber('cacheHitPct', e.currentTarget.value, 0, 99)}
          />
          <span className="sp-cap-hint">
            {inputs.cacheHitPct}% hit · {100 - inputs.cacheHitPct}% miss to origin
          </span>
        </div>

        <div className="sp-cap-field">
          <label htmlFor="sp-cap-svc">Mean origin service time S (ms)</label>
          <input
            id="sp-cap-svc"
            type="number"
            min={1}
            max={2000}
            step={1}
            value={drafts.serviceTimeMs}
            onChange={(e) => updateDraftNumber('serviceTimeMs', e.currentTarget.value, 1, 2000)}
            onBlur={() => commitDraftNumber('serviceTimeMs', 1, 2000)}
          />
          <span className="sp-cap-hint">{(results.serviceTimeSec).toFixed(3)} s per origin request</span>
        </div>

        <div className="sp-cap-field">
          <label htmlFor="sp-cap-util">Target max utilization ρ (%)</label>
          <input
            id="sp-cap-util"
            type="range"
            min={10}
            max={95}
            step={5}
            value={inputs.targetUtilPct}
            aria-valuetext={`${inputs.targetUtilPct}% utilization (rho ${results.rho.toFixed(2)}), illustrative M/M/1 factor ${fmtDec(results.mm1ResponseFactor, 2)}x`}
            onChange={(e) => updateRangeNumber('targetUtilPct', e.currentTarget.value, 10, 95)}
          />
          <span className="sp-cap-hint">
            {inputs.targetUtilPct}% (ρ = {results.rho.toFixed(2)}) · M/M/1 factor {fmtDec(results.mm1ResponseFactor, 2)}×
          </span>
        </div>
      </div>

      <fieldset className="sp-cap-toggle">
        <legend>Workload generator model</legend>
        <div className="sp-cap-radios">
          <label className="sp-cap-radio" data-sp-active={inputs.model === 'open'}>
            <input
              type="radio"
              name="sp-cap-model"
              value="open"
              checked={inputs.model === 'open'}
              onChange={() => setInputs((prev) => ({ ...prev, model: 'open' }))}
            />
            <span>
              <strong>Open (arrival-rate)</strong>
              <span className="sp-cap-radio-sub">
                k6 <code>constant-arrival-rate</code> / <code>ramping-arrival-rate</code> — rate stays fixed when latency rises.
              </span>
            </span>
          </label>
          <label className="sp-cap-radio" data-sp-active={inputs.model === 'closed'}>
            <input
              type="radio"
              name="sp-cap-model"
              value="closed"
              checked={inputs.model === 'closed'}
              onChange={() => setInputs((prev) => ({ ...prev, model: 'closed' }))}
            />
            <span>
              <strong>Closed (VU-based)</strong>
              <span className="sp-cap-radio-sub">
                k6 <code>constant-vus</code> / <code>ramping-vus</code> — fixed VUs wait for responses before sending again.
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      <p className="sp-cap-summary" role="status" aria-live="polite" data-sp-capacity-summary>
        Peak origin load: <strong>{fmtInt(results.peakOriginReqPerMin)} req/min</strong> ({fmtDec(results.peakOriginReqPerSec, 1)} req/s) ·
        Little’s Law (at {inputs.serviceTimeMs} ms): <strong>{fmtDec(results.minInServiceSlots, 1)}</strong> slots ·
        With {inputs.targetUtilPct}% target utilization: <strong>{fmtInt(results.requiredSlots)}</strong> slots/workers ·
        Active model: <strong>{inputs.model === 'open' ? 'Open (arrival-rate)' : 'Closed (VU-based)'}</strong>.
      </p>

      <div className="sp-cap-cards">
        <div className="sp-cap-stat" data-sp-cap-stat="origin-rate">
          <div className="sp-cap-stat-label">Peak origin rate</div>
          <div className="sp-cap-stat-value">{fmtInt(results.peakOriginReqPerMin)} / min</div>
          <div className="sp-cap-stat-sub">÷ 60 = {fmtDec(results.peakOriginReqPerSec, 1)} req/s</div>
        </div>

        <div className="sp-cap-stat" data-sp-cap-stat="littles-law">
          <div className="sp-cap-stat-label">Little’s Law (L = λS)</div>
          <div className="sp-cap-stat-value">{fmtDec(results.minInServiceSlots, 1)} slots</div>
          <div className="sp-cap-stat-sub">Minimum in-service at {inputs.serviceTimeMs} ms</div>
        </div>

        <div className="sp-cap-stat" data-sp-cap-stat="required-slots">
          <div className="sp-cap-stat-label">Sized workers (headroom)</div>
          <div className="sp-cap-stat-value">{fmtInt(results.requiredSlots)} slots</div>
          <div className="sp-cap-stat-sub">+{fmtInt(results.headroomSlots)} headroom slots at ρ = {results.rho.toFixed(2)}</div>
        </div>

        <div className="sp-cap-stat" data-sp-cap-stat="mm1-factor">
          <div className="sp-cap-stat-label">
            M/M/1 factor
            <span className="sp-cap-badge">Illustrative</span>
          </div>
          <div className="sp-cap-stat-value">{fmtDec(results.mm1ResponseFactor, 2)}×</div>
          <div className="sp-cap-stat-sub">
            1/(1−ρ) · wait {fmtDec(results.mm1WaitMs, 1)} ms · total {fmtDec(results.mm1ResponseMs, 1)} ms
          </div>
        </div>
      </div>

      <div
        className="sp-cap-model-box"
        data-sp-model={inputs.model}
        data-sp-capacity-model-note
        aria-live="polite"
      >
        {inputs.model === 'open' ? (
          <>
            <strong>Open model during a 10× latency spike ({inputs.serviceTimeMs} ms → {results.spikeServiceMs} ms):</strong>{' '}
            Arrival rate stays pinned at <strong>{fmtInt(results.peakOriginReqPerMin)} req/min</strong> (
            {fmtDec(results.peakOriginReqPerSec, 1)} req/s). Concurrency expands 10× to{' '}
            <strong>L = {fmtInt(results.openSpikeVus)}</strong> in-flight VUs. Size k6 with{' '}
            <code>preAllocatedVUs: {fmtInt(results.recommendedPreAllocatedVus)}</code> (1.5× base) and{' '}
            <code>maxVUs: {fmtInt(results.recommendedMaxVus)}</code> (1.2× spike), and add threshold{' '}
            <code>dropped_iterations: [&apos;count==0&apos;]</code> so generator exhaustion fails the run instead of
            exiting <code>0</code>.
          </>
        ) : results.droppedRatioPct === 0 ? (
          <>
            <strong>Closed model during a 10× latency spike ({inputs.serviceTimeMs} ms → {results.spikeServiceMs} ms):</strong>{' '}
            At ρ = {results.rho.toFixed(2)}, a fixed pool of <strong>{fmtInt(results.requiredSlots)} VUs</strong> (no
            think time) holds enough headroom to sustain up to <strong>{fmtInt(results.closedSpikeRpm)} req/min</strong> (
            {fmtDec(results.closedSpikeRps, 1)} req/s) without dropping target peak demand (
            <strong>{fmtInt(results.peakOriginReqPerMin)} req/min; 0.0% omitted</strong>). Even so, a closed pool stops
            scaling if latency climbs past 10× or demand rises—use an open-model executor or HdrHistogram expected-interval
            correction whenever arrivals are independent of responses.
          </>
        ) : (
          <>
            <strong>Closed model during a 10× latency spike ({inputs.serviceTimeMs} ms → {results.spikeServiceMs} ms) — Coordinated Omission:</strong>{' '}
            A fixed pool of <strong>{fmtInt(results.requiredSlots)} VUs</strong> (no think time) waits for each response
            before issuing the next. Offered rate collapses from{' '}
            <strong>{fmtInt(results.peakOriginReqPerMin)} req/min</strong> down to{' '}
            <strong>{fmtInt(results.closedSpikeRpm)} req/min</strong> ({fmtDec(results.closedSpikeRps, 1)} req/s) —{' '}
            <strong>{fmtDec(results.droppedRatioPct, 1)}%</strong> of target peak demand is never sent during the stall.
            Those missing requests are the exact samples that would have queued longest; p95/p99 will look falsely
            healthy unless you switch to an open-model executor or correct with HdrHistogram expected intervals.
          </>
        )}
      </div>

      <div className="sp-cap-chart-wrap">
        <p className="sp-cap-chart-cap">
          <strong>Illustrative single-server M/M/1 curve:</strong> response-time multiplier <code>1 / (1 − ρ)</code> vs
          utilization <code>ρ</code> (capped at 20× at ρ = 0.95). Real production systems are multi-server, bursty, and
          heavy-tailed—use this to see the knee shape, not to predict production p99.
        </p>
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          width="100%"
          height="auto"
          role="img"
          aria-label={`Illustrative M/M/1 response factor curve showing 1/(1-rho) equals ${fmtDec(results.mm1ResponseFactor, 2)}x at ${inputs.targetUtilPct}% utilization.`}
          style={{ display: 'block', maxWidth: 560 }}
        >
          {/* Knee zone highlight 70%..95% */}
          <rect
            x={toX(0.7)}
            y={padT}
            width={toX(0.95) - toX(0.7)}
            height={plotH}
            fill="var(--sp-status-degraded-soft)"
          />
          {/* Grid lines */}
          {[1, 5, 10, 15, 20].map((v) => (
            <g key={v}>
              <line
                x1={padL}
                y1={toY(v)}
                x2={svgW - padR}
                y2={toY(v)}
                stroke="var(--sp-border)"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={toY(v) + 4}
                textAnchor="end"
                fontSize="10"
                fill="var(--sp-ink-muted)"
                fontFamily="var(--sp-font-mono)"
              >
                {v}×
              </text>
            </g>
          ))}
          {[0, 0.25, 0.5, 0.7, 0.9, 1].map((r) => (
            <g key={r}>
              <line
                x1={toX(r)}
                y1={padT + plotH}
                x2={toX(r)}
                y2={padT + plotH + 4}
                stroke="var(--sp-border-strong)"
                strokeWidth="1"
              />
              <text
                x={toX(r)}
                y={padT + plotH + 18}
                textAnchor="middle"
                fontSize="10"
                fill="var(--sp-ink-muted)"
                fontFamily="var(--sp-font-mono)"
              >
                {Math.round(r * 100)}%
              </text>
            </g>
          ))}
          <text
            x={padL + plotW / 2}
            y={svgH - 4}
            textAnchor="middle"
            fontSize="10"
            fill="var(--sp-ink-secondary)"
          >
            Utilization ρ (%) — shaded band: 70%–95% knee zone
          </text>
          <path d={pathD} fill="none" stroke="var(--sp-accent)" strokeWidth="2.5" />
          <line
            x1={currentX}
            y1={padT}
            x2={currentX}
            y2={padT + plotH}
            stroke="var(--sp-status-failed)"
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
          <circle cx={currentX} cy={currentY} r="5" fill="var(--sp-accent)" stroke="var(--sp-surface)" strokeWidth="2" />
          <text
            x={currentX > svgW - 120 ? currentX - 8 : currentX + 8}
            y={Math.max(padT + 12, currentY - 8)}
            textAnchor={currentX > svgW - 120 ? 'end' : 'start'}
            fontSize="11"
            fontWeight="700"
            fill="var(--sp-ink)"
            fontFamily="var(--sp-font-mono)"
          >
            ρ={inputs.targetUtilPct}% → {fmtDec(results.mm1ResponseFactor, 2)}×
          </text>
        </svg>
      </div>

      <div className="sp-cap-table-wrap">
        <table className="sp-cap-table" data-sp-capacity-math>
          <caption>Step-by-step arithmetic (rates kept per minute, ÷ 60 shown for latency formulas)</caption>
          <thead>
            <tr>
              <th scope="col">Quantity</th>
              <th scope="col">Formula / substitution</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Avg / Peak page views</th>
              <td>
                <code>
                  {fmtInt(inputs.avgPageViewsPerMin)} × {inputs.peakMultiplier}
                </code>
              </td>
              <td className="sp-cap-num">
                {fmtInt(inputs.avgPageViewsPerMin)} / {fmtInt(results.peakPvPerMin)} pv/min
              </td>
            </tr>
            <tr>
              <th scope="row">Avg edge dynamic requests</th>
              <td>
                <code>
                  {fmtInt(inputs.avgPageViewsPerMin)} × {inputs.requestsPerPageView}
                </code>{' '}
                (÷ 60 for RPS)
              </td>
              <td className="sp-cap-num">
                {fmtInt(results.avgEdgeReqPerMin)} req/min ({fmtDec(results.avgEdgeReqPerSec, 1)} req/s)
              </td>
            </tr>
            <tr>
              <th scope="row">Peak edge dynamic requests</th>
              <td>
                <code>
                  {fmtInt(results.peakPvPerMin)} × {inputs.requestsPerPageView}
                </code>{' '}
                (÷ 60 for RPS)
              </td>
              <td className="sp-cap-num">
                {fmtInt(results.peakEdgeReqPerMin)} req/min ({fmtDec(results.peakEdgeReqPerSec, 1)} req/s)
              </td>
            </tr>
            <tr>
              <th scope="row">Avg origin requests (post-cache)</th>
              <td>
                <code>
                  {fmtInt(results.avgEdgeReqPerMin)} × (1 − {inputs.cacheHitPct / 100})
                </code>{' '}
                (÷ 60)
              </td>
              <td className="sp-cap-num">
                {fmtInt(results.avgOriginReqPerMin)} req/min ({fmtDec(results.avgOriginReqPerSec, 1)} req/s)
              </td>
            </tr>
            <tr>
              <th scope="row">Peak origin requests (λ)</th>
              <td>
                <code>
                  {fmtInt(results.peakEdgeReqPerMin)} × (1 − {inputs.cacheHitPct / 100})
                </code>{' '}
                (÷ 60)
              </td>
              <td className="sp-cap-num">
                {fmtInt(results.peakOriginReqPerMin)} req/min ({fmtDec(results.peakOriginReqPerSec, 1)} req/s)
              </td>
            </tr>
            <tr>
              <th scope="row">Little’s Law concurrency (base S)</th>
              <td>
                <code>
                  λ × W = {fmtDec(results.peakOriginReqPerSec, 1)} × ({inputs.serviceTimeMs} ÷ 1000)
                </code>
              </td>
              <td className="sp-cap-num">{fmtDec(results.minInServiceSlots, 1)} slots</td>
            </tr>
            <tr>
              <th scope="row">Required slots / workers</th>
              <td>
                <code>
                  ceil({fmtDec(results.minInServiceSlots, 1)} ÷ {results.rho.toFixed(2)})
                </code>
              </td>
              <td className="sp-cap-num">{fmtInt(results.requiredSlots)} slots</td>
            </tr>
            <tr>
              <th scope="row">
                M/M/1 queueing wait / total <span className="sp-cap-badge">Illustrative</span>
              </th>
              <td>
                <code>
                  ρ/(1−ρ) = {fmtDec(results.mm1WaitFactor, 2)}× · 1/(1−ρ) = {fmtDec(results.mm1ResponseFactor, 2)}×
                </code>
              </td>
              <td className="sp-cap-num">
                Wq = {fmtDec(results.mm1WaitMs, 1)} ms · R = {fmtDec(results.mm1ResponseMs, 1)} ms
              </td>
            </tr>
            <tr>
              <th scope="row">
                Little’s Law at illustrative M/M/1 R <span className="sp-cap-badge">Illustrative</span>
              </th>
              <td>
                <code>
                  {fmtDec(results.peakOriginReqPerSec, 1)} × ({inputs.serviceTimeMs} ÷ {(1 - results.rho).toFixed(2)} ÷ 1,000)
                </code>
              </td>
              <td className="sp-cap-num">{fmtDec(results.mm1InFlight, 1)} in-flight</td>
            </tr>
            <tr>
              <th scope="row">
                {inputs.model === 'open' ? 'Open: VUs at 10× latency spike' : 'Closed: collapsed rate at 10× spike'}
              </th>
              <td>
                {inputs.model === 'open' ? (
                  <code>
                    ceil({fmtDec(results.peakOriginReqPerSec, 1)} × ({results.spikeServiceMs} ÷ 1000))
                  </code>
                ) : (
                  <code>
                    {fmtInt(results.requiredSlots)} ÷ ({results.spikeServiceMs} ÷ 1000)
                  </code>
                )}
              </td>
              <td className="sp-cap-num">
                {inputs.model === 'open'
                  ? `${fmtInt(results.openSpikeVus)} VUs (maxVUs ≥ ${fmtInt(results.recommendedMaxVus)})`
                  : `${fmtInt(results.closedSpikeRpm)} req/min (${fmtDec(results.closedSpikeRps, 1)} req/s)`}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="sp-cap-foot">
        Runs 100% locally in your browser with deterministic arithmetic; no network calls or vendor pricing assumed.
        M/M/1 assumes a single server, Poisson arrivals (Cₐ = 1), and exponential service times (Cₛ = 1). Real workloads
        are multi-server, bursty, and heavy-tailed—validate with an open-model load test before committing hardware.
      </p>
    </section>
  );
}
