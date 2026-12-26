import { type CSSProperties, type KeyboardEvent, useId, useMemo, useRef, useState } from 'react';

type MetricKey = 'LCP' | 'INP' | 'CLS';
type Rating = 'good' | 'needs-improvement' | 'poor';
type DriverKey =
  | 'lowEndCpu'
  | 'cachedEdge'
  | 'thirdParty'
  | 'bfcacheRatio'
  | 'clientNav';

interface MetricSpec {
  key: MetricKey;
  label: string;
  unit: string;
  step: number;
  min: number;
  max: number;
  goodMax: number;
  poorAbove: number;
  defaultLab: number;
  defaultField: number;
  thresholdNote: string;
  fieldCaveat: string;
}

const METRICS: Record<MetricKey, MetricSpec> = {
  LCP: {
    key: 'LCP',
    label: 'LCP',
    unit: 'ms',
    step: 50,
    min: 0,
    max: 8000,
    goodMax: 2500,
    poorAbove: 4000,
    defaultLab: 2100,
    defaultField: 3400,
    thresholdNote: 'Good ≤ 2,500 ms · Needs improvement > 2,500 to ≤ 4,000 ms · Poor > 4,000 ms',
    fieldCaveat: 'Field captures real cache state, CDN geography, personalization, and first-interaction cutoff.',
  },
  INP: {
    key: 'INP',
    label: 'INP',
    unit: 'ms',
    step: 10,
    min: 0,
    max: 1200,
    goodMax: 200,
    poorAbove: 500,
    defaultLab: 120,
    defaultField: 360,
    thresholdNote: 'Good ≤ 200 ms · Needs improvement > 200 to ≤ 500 ms · Poor > 500 ms',
    fieldCaveat: 'Cold Lighthouse navigation runs do not click or type; use Timespan/user-flow labs or RUM for INP.',
  },
  CLS: {
    key: 'CLS',
    label: 'CLS',
    unit: '',
    step: 0.01,
    min: 0,
    max: 1,
    goodMax: 0.1,
    poorAbove: 0.25,
    defaultLab: 0.04,
    defaultField: 0.19,
    thresholdNote: 'Good ≤ 0.10 · Needs improvement > 0.10 to ≤ 0.25 · Poor > 0.25',
    fieldCaveat: 'Session windows (1 s gap, 5 s max) capture below-the-fold shifts that un-scrolled lab loads miss.',
  },
};

const METRIC_ORDER: readonly MetricKey[] = ['LCP', 'INP', 'CLS'];

interface DriverMeta {
  key: DriverKey;
  label: string;
  shortHint: string;
  effects: Record<
    MetricKey,
    {
      direction: 'field-worse' | 'field-better' | 'mixed';
      why: string;
      checks: readonly string[];
    }
  >;
}

const DRIVERS: readonly DriverMeta[] = [
  {
    key: 'lowEndCpu',
    label: 'Low-end mobile CPU',
    shortHint: 'Devices slower than Lighthouse 4x simulated slowdown',
    effects: {
      LCP: {
        direction: 'field-worse',
        why: 'Lower single-core throughput stretches hydration, script parsing, and element render delay beyond desktop 4x throttling.',
        checks: [
          'Slice RUM LCP by deviceMemory or hardwareConcurrency and inspect elementRenderDelay.',
          'Defer non-critical JS hydration until after the LCP element paints.',
        ],
      },
      INP: {
        direction: 'field-worse',
        why: 'Event handlers and framework reconciliations run slower on mid/low-tier Android cores, inflating input and processing durations.',
        checks: [
          'Join onINP() with longAnimationFrameEntries and group slowest scripts by device class.',
          'Break up long main-thread tasks with scheduler.yield() or smaller work slices.',
        ],
      },
      CLS: {
        direction: 'field-worse',
        why: 'Slower layout and web-font resolution widen the gap between initial paint and final box sizing, turning brief flashes into measured shifts.',
        checks: [
          'Check loadState in CLS attribution to distinguish late-font vs post-hydration shifts.',
          'Use CSS size-adjust / ascent-override fallbacks and explicit image width/height.',
        ],
      },
    },
  },
  {
    key: 'cachedEdge',
    label: 'Cached vs cold edge',
    shortHint: 'Returning visitors and warm CDN PoPs vs cold lab runs',
    effects: {
      LCP: {
        direction: 'field-better',
        why: 'Lighthouse clears cache on every run; returning field users hit warm browser/CDN caches for HTML, CSS, and hero media, lowering TTFB and resourceLoadDuration.',
        checks: [
          'Segment RUM LCP by navigationType and transferSize === 0 (or cache status header via Server-Timing).',
          'Audit cold-edge p75 separately so warm repeat traffic does not mask slow first visits.',
        ],
      },
      INP: {
        direction: 'mixed',
        why: 'Warm caches deliver JS sooner, which can shift hydration contention earlier relative to first user taps rather than eliminating CPU cost.',
        checks: [
          'Compare inputDelay by cold vs warm cache segment using Server-Timing or Resource Timing.',
          'Check whether cached scripts trigger immediate main-thread bursts before user intent.',
        ],
      },
      CLS: {
        direction: 'field-better',
        why: 'Cached fonts and stylesheets arrive near-simultaneously with HTML, reducing font-swap and late-CSS layout shifts that appear on cold lab loads.',
        checks: [
          'Compare cold-visit CLS against returning-visit CLS before assuming font shifts are fixed.',
          'Preload critical fonts and keep immutable Cache-Control headers on hashed font assets.',
        ],
      },
    },
  },
  {
    key: 'thirdParty',
    label: 'Third-party scripts',
    shortHint: 'Tag managers, analytics, consent banners, ad SDKs',
    effects: {
      LCP: {
        direction: 'mixed',
        why: 'Blocked scripts (ad blockers/privacy tools) make field look faster than lab; unblocked consent banners and tag managers can replace the LCP element or delay fetches.',
        checks: [
          'Verify whether attribution.target points to a consent banner or injected hero widget.',
          'Check resourceLoadDelay on poor-LCP cohorts for script-inserted hero assets.',
        ],
      },
      INP: {
        direction: 'field-worse',
        why: 'Live third-party tags execute listeners during clicks and keystrokes that lab scripts rarely trigger; cross-origin entries appear opaque without CORS/TAO.',
        checks: [
          'Add crossOrigin="anonymous" where supported and verify Timing-Allow-Origin headers.',
          'Segment unknown-origin LoAF scripts separately and test click handlers with tags throttled.',
        ],
      },
      CLS: {
        direction: 'field-worse',
        why: 'Dynamic ad slots, promo bars, and consent banners inject above-the-fold DOM after paint, creating shifts outside the 500 ms hadRecentInput window.',
        checks: [
          'Inspect largestShiftTarget in CLS attribution for banners, iframes, or ad containers.',
          'Reserve explicit min-height or aspect-ratio slots before third-party scripts resolve.',
        ],
      },
    },
  },
  {
    key: 'bfcacheRatio',
    label: 'bfcache ratio',
    shortHint: 'Instant Back/Forward cache restores in field traffic',
    effects: {
      LCP: {
        direction: 'field-better',
        why: 'Pages restored from bfcache paint almost immediately, pulling overall p75 LCP downward while cold navigations stay slow (skewing origin health).',
        checks: [
          'Segment RUM metrics by navigationType (navigate vs back-forward-cache).',
          'Audit unload/beforeunload listeners and Cache-Control: no-store headers that silently break bfcache.',
        ],
      },
      INP: {
        direction: 'mixed',
        why: 'Each bfcache restore starts a fresh INP measurement window; pageshow listeners or re-authentication checks can fire right as the user taps.',
        checks: [
          'Use web-vitals v6+ (includes bfcache support for small INP interactions) and report by navigationType.',
          'Profile pageshow(persisted=true) handlers for synchronous state refreshes or layout thrashing.',
        ],
      },
      CLS: {
        direction: 'field-better',
        why: 'Restores preserve already-laid-out DOM and reset CLS tracking per restore, lowering aggregate p75 unless pageshow injects stale banners.',
        checks: [
          'Upgrade to web-vitals >= v6.2.0 to avoid spurious CLS 0 reports after bfcache restores.',
          'Split CLS dashboards into initial loads vs bfcache restores to catch hidden regressions.',
        ],
      },
    },
  },
  {
    key: 'clientNav',
    label: 'Client-side navigation',
    shortHint: 'SPA route transitions / soft navigations',
    effects: {
      LCP: {
        direction: 'mixed',
        why: 'Standard CWV only scores hard navigations, so slow soft-nav routes stay invisible while splash screens dominate LCP. Chrome 151+ adds soft-nav support.',
        checks: [
          'Run standard hard-nav CWV alongside reportSoftNavs: true (Chromium 151+) in separate buckets.',
          'Never silently replace hard-nav pipelines with soft-nav data while CrUX soft-nav metrics remain experimental.',
        ],
      },
      INP: {
        direction: 'field-worse',
        why: 'SPA route clicks run router fetches, DOM teardown, and full subtree renders inside one interaction lifecycle, driving presentationDelay spikes.',
        checks: [
          'Inspect interactionTarget and totalStyleAndLayoutDuration on route-transition clicks.',
          'Yield or paint a pending transition state before heavy client-side route rendering.',
        ],
      },
      CLS: {
        direction: 'field-worse',
        why: 'In hard-nav-only pipelines, shifts during every subsequent soft route change get charged to the landing URL, masking which view actually broke.',
        checks: [
          'Attach the active route path at the moment of largestShiftTime in custom RUM payloads.',
          'Check async route skeletons against rendered content heights to eliminate shift bursts.',
        ],
      },
    },
  },
];

function getRating(metric: MetricKey, value: number): Rating {
  const spec = METRICS[metric];
  if (value <= spec.goodMax) return 'good';
  if (value <= spec.poorAbove) return 'needs-improvement';
  return 'poor';
}

function formatMetricValue(metric: MetricKey, value: number): string {
  if (metric === 'CLS') return value.toFixed(2);
  return `${Math.round(value).toLocaleString('en-US')} ms`;
}

function ratingLabel(rating: Rating): string {
  if (rating === 'good') return 'Good';
  if (rating === 'needs-improvement') return 'Needs Improvement';
  return 'Poor';
}

function ratingStyle(rating: Rating): CSSProperties {
  if (rating === 'good') {
    return {
      color: 'var(--sp-diff-add-ink)',
      background: 'color-mix(in srgb, var(--sp-status-healthy) 10%, var(--sp-surface))',
      borderColor: 'color-mix(in srgb, var(--sp-diff-add-ink) 45%, transparent)',
    };
  }
  if (rating === 'needs-improvement') {
    return {
      color: 'var(--sp-ink)',
      background: 'color-mix(in srgb, var(--sp-status-degraded) 14%, var(--sp-surface))',
      borderColor: 'color-mix(in srgb, var(--sp-status-degraded) 55%, transparent)',
    };
  }
  return {
    color: 'var(--sp-diff-rm-ink)',
    background: 'color-mix(in srgb, var(--sp-status-failed) 13%, var(--sp-surface))',
    borderColor: 'color-mix(in srgb, var(--sp-diff-rm-ink) 45%, transparent)',
  };
}

const labBoxStyle: CSSProperties = {
  margin: '1.5rem 0',
  padding: '18px 20px',
  border: '1px solid var(--sp-border-strong)',
  borderRadius: 'var(--sp-radius-lg)',
  background: 'var(--sp-surface)',
  boxShadow: 'var(--sp-shadow-sm)',
};

const tablistStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
  margin: '12px 0 16px',
  padding: 4,
  borderRadius: 'var(--sp-radius-md)',
  border: '1px solid var(--sp-border)',
  background: 'var(--sp-surface-subtle)',
};

const grid2Style: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: 12,
  marginBottom: 14,
};

const panelStyle: CSSProperties = {
  border: '1px solid var(--sp-border)',
  borderRadius: 'var(--sp-radius-md)',
  padding: '12px 14px',
  background: 'var(--sp-surface-subtle)',
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: '0.78rem',
  fontWeight: 600,
  color: 'var(--sp-ink-secondary)',
  marginBottom: 6,
};

const inputStyle: CSSProperties = {
  width: '100%',
  padding: '6px 10px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border-strong)',
  background: 'var(--sp-surface)',
  color: 'var(--sp-ink)',
  fontFamily: 'var(--sp-font-mono)',
  fontSize: '0.88rem',
};

const badgeStyle: CSSProperties = {
  display: 'inline-block',
  padding: '2px 9px',
  borderRadius: 999,
  border: '1px solid var(--sp-border)',
  fontFamily: 'var(--sp-font-mono)',
  fontSize: '0.72rem',
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

const pillBtnStyle: CSSProperties = {
  padding: '5px 10px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border-strong)',
  background: 'var(--sp-surface)',
  color: 'var(--sp-ink)',
  fontSize: '0.78rem',
  fontWeight: 600,
};

export default function CwvLab() {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [metric, setMetric] = useState<MetricKey>('LCP');
  const [scores, setScores] = useState<Record<MetricKey, { lab: number; field: number }>>({
    LCP: { lab: METRICS.LCP.defaultLab, field: METRICS.LCP.defaultField },
    INP: { lab: METRICS.INP.defaultLab, field: METRICS.INP.defaultField },
    CLS: { lab: METRICS.CLS.defaultLab, field: METRICS.CLS.defaultField },
  });
  const [scoreDrafts, setScoreDrafts] = useState<Record<MetricKey, { lab: string; field: string }>>({
    LCP: { lab: String(METRICS.LCP.defaultLab), field: String(METRICS.LCP.defaultField) },
    INP: { lab: String(METRICS.INP.defaultLab), field: String(METRICS.INP.defaultField) },
    CLS: { lab: String(METRICS.CLS.defaultLab), field: String(METRICS.CLS.defaultField) },
  });
  const [drivers, setDrivers] = useState<Record<DriverKey, boolean>>({
    lowEndCpu: true,
    cachedEdge: false,
    thirdParty: true,
    bfcacheRatio: false,
    clientNav: false,
  });

  // Sample-size & beacon-rate calculator (rates per minute)
  const [pvPerMin, setPvPerMin] = useState<number>(20000);
  const [pvDraft, setPvDraft] = useState<string>('20000');
  const [samplePct, setSamplePct] = useState<number>(10);
  const [sampleDraft, setSampleDraft] = useState<string>('10');
  const [payloadBytes, setPayloadBytes] = useState<number>(2000);
  const [routeSharePct, setRouteSharePct] = useState<number>(100);
  const [routeDraft, setRouteDraft] = useState<string>('100');
  const [marginPp, setMarginPp] = useState<number>(2);

  const spec = METRICS[metric];
  const labVal = scores[metric].lab;
  const fieldVal = scores[metric].field;
  const labDraft = scoreDrafts[metric].lab;
  const fieldDraft = scoreDrafts[metric].field;
  const labRating = getRating(metric, labVal);
  const fieldRating = getRating(metric, fieldVal);
  const delta = fieldVal - labVal;
  const absDelta = Math.abs(delta);
  const pctGap = labVal > 0 ? Math.round((delta / labVal) * 100) : null;

  const activeDrivers = useMemo(
    () => DRIVERS.filter((d) => drivers[d.key]),
    [drivers],
  );

  const gapDirection = useMemo(() => {
    const tolerance = metric === 'CLS' ? 0.02 : metric === 'INP' ? 25 : 150;
    if (absDelta <= tolerance) return 'aligned';
    return delta > 0 ? 'field-worse' : 'field-better';
  }, [metric, delta, absDelta]);

  const checklist = useMemo(() => {
    const items: string[] = [];
    if (metric === 'LCP') {
      if (gapDirection === 'field-worse') {
        items.push('Compare field LCP subparts (timeToFirstByte, resourceLoadDelay, resourceLoadDuration, elementRenderDelay) against the lab trace.');
        items.push('Verify attribution.target matches the lab hero element — personalization or banners often swap it in production.');
      } else if (gapDirection === 'field-better') {
        items.push('Confirm whether warm caches or bfcache restores are masking slow cold-visit p75 LCP.');
      }
      if (fieldRating !== 'good') {
        items.push('Inspect resourceLoadDelay first: poor-LCP origins spend ~1,290 ms waiting to start the fetch (median, CrUX).');
      }
    } else if (metric === 'INP') {
      items.push('Treat cold Lighthouse navigation scores as incomplete for INP — collect RUM attribution with onINP() (default durationThreshold: 40 ms).');
      if (gapDirection === 'field-worse' || fieldRating !== 'good') {
        items.push('Split INP into inputDelay, processingDuration, and presentationDelay to pick the right fix before touching code.');
      }
    } else {
      items.push('Compare CLS loadState and largestShiftTarget between lab load and scrolled field sessions.');
      items.push('Verify analytics sums metric.delta rather than metric.value to prevent double-counted shifts.');
    }

    for (const driver of activeDrivers) {
      for (const check of driver.effects[metric].checks) {
        if (!items.includes(check)) items.push(check);
      }
    }
    if (items.length === 0) {
      items.push('Keep monitoring 28-day CrUX p75 alongside RUM attribution split by device class and route template.');
    }
    return items.slice(0, 7);
  }, [metric, gapDirection, fieldRating, activeDrivers]);

  const beaconMath = useMemo(() => {
    const safePv = Math.max(1, Number.isFinite(pvPerMin) ? pvPerMin : 1);
    const safeSample = Math.min(100, Math.max(0.1, Number.isFinite(samplePct) ? samplePct : 1));
    const safeBytes = Math.max(100, Number.isFinite(payloadBytes) ? payloadBytes : 600);
    const safeRoute = Math.min(100, Math.max(0.01, Number.isFinite(routeSharePct) ? routeSharePct : 100));
    const safeMargin = Math.min(10, Math.max(0.5, Number.isFinite(marginPp) ? marginPp : 2));

    const sampledPvPerMin = safePv * (safeSample / 100);
    const bytesPerMin = sampledPvPerMin * safeBytes;
    const mbPerMinDecimal = bytesPerMin / 1_000_000;
    const mibPerMin = bytesPerMin / (1024 * 1024);
    const monthlyGbDecimal = (bytesPerMin * 43_200) / 1_000_000_000;

    // 95% CI binomial sample size around p = 0.75 (CWV p75 pass-rate boundary)
    const e = safeMargin / 100;
    const requiredSamples = Math.ceil((1.96 * 1.96 * 0.75 * 0.25) / (e * e));
    const routeSampledPvPerMin = sampledPvPerMin * (safeRoute / 100);
    const minutesToTarget = routeSampledPvPerMin > 0 ? requiredSamples / routeSampledPvPerMin : Infinity;

    return {
      sampledPvPerMin,
      mbPerMinDecimal,
      mibPerMin,
      monthlyGbDecimal,
      requiredSamples,
      routeSampledPvPerMin,
      minutesToTarget,
    };
  }, [pvPerMin, samplePct, payloadBytes, routeSharePct, marginPp]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') nextIdx = (currentIdx + 1) % METRIC_ORDER.length;
    else if (event.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + METRIC_ORDER.length) % METRIC_ORDER.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = METRIC_ORDER.length - 1;
    if (nextIdx === null) return;
    event.preventDefault();
    const nextMetric = METRIC_ORDER[nextIdx];
    setMetric(nextMetric);
    tabRefs.current[nextIdx]?.focus();
  };

  const clampScore = (raw: number): number => Math.min(spec.max, Math.max(spec.min, raw));

  const updateScoreFromText = (kind: 'lab' | 'field', raw: string) => {
    setScoreDrafts((prev) => ({
      ...prev,
      [metric]: { ...prev[metric], [kind]: raw },
    }));
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = clampScore(parsed);
    setScores((prev) => ({
      ...prev,
      [metric]: { ...prev[metric], [kind]: clamped },
    }));
  };

  const commitScoreDraft = (kind: 'lab' | 'field') => {
    const raw = scoreDrafts[metric][kind];
    const parsed = raw.trim() === '' ? NaN : Number(raw);
    const nextVal = Number.isFinite(parsed) ? clampScore(parsed) : scores[metric][kind];
    setScores((prev) => ({
      ...prev,
      [metric]: { ...prev[metric], [kind]: nextVal },
    }));
    setScoreDrafts((prev) => ({
      ...prev,
      [metric]: { ...prev[metric], [kind]: String(nextVal) },
    }));
  };

  const updateScoreFromSlider = (kind: 'lab' | 'field', raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = clampScore(parsed);
    setScores((prev) => ({
      ...prev,
      [metric]: { ...prev[metric], [kind]: clamped },
    }));
    setScoreDrafts((prev) => ({
      ...prev,
      [metric]: { ...prev[metric], [kind]: String(clamped) },
    }));
  };

  const updateBoundedInput = (
    raw: string,
    min: number,
    max: number,
    setDraft: (value: string) => void,
    setNumeric: (value: number) => void,
  ) => {
    setDraft(raw);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    setNumeric(Math.min(max, Math.max(min, parsed)));
  };

  const commitBoundedInput = (
    draft: string,
    fallback: number,
    min: number,
    max: number,
    setDraft: (value: string) => void,
    setNumeric: (value: number) => void,
  ) => {
    const parsed = draft.trim() === '' ? NaN : Number(draft);
    const nextVal = Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
    setNumeric(nextVal);
    setDraft(String(nextVal));
  };

  const applyBeaconPreset = (pv: number, sample: number, routeShare: number) => {
    setPvPerMin(pv);
    setPvDraft(String(pv));
    setSamplePct(sample);
    setSampleDraft(String(sample));
    setRouteSharePct(routeShare);
    setRouteDraft(String(routeShare));
  };

  const toggleDriver = (key: DriverKey) => {
    setDrivers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const formatDuration = (minutes: number): string => {
    if (!Number.isFinite(minutes)) return 'N/A';
    if (minutes < 1) return `${Math.max(1, Math.round(minutes * 60))} sec`;
    if (minutes < 120) return `${minutes.toFixed(1)} min`;
    const hours = minutes / 60;
    if (hours < 48) return `${hours.toFixed(1)} hr`;
    return `${(hours / 24).toFixed(1)} days`;
  };

  const gapHeadline =
    gapDirection === 'aligned'
      ? 'Lab and field broadly agree'
      : gapDirection === 'field-worse'
        ? `Field is worse than lab by ${formatMetricValue(metric, absDelta)}${pctGap !== null ? ` (+${pctGap}%)` : ''}`
        : `Field is faster/lower than lab by ${formatMetricValue(metric, absDelta)}${pctGap !== null ? ` (${pctGap}%)` : ''}`;

  return (
    <section
      className="sp-cwv-lab"
      data-sp-cwv-lab=""
      aria-label="Lab vs Field Diagnostic Explorer"
      style={labBoxStyle}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <div>
          <strong style={{ fontSize: '1.05rem', color: 'var(--sp-ink)' }}>
            Lab vs Field Diagnostic Explorer
          </strong>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--sp-ink-secondary)' }}>
            Compare a synthetic lab score against a real-user p75 score, toggle divergence drivers, and size RUM beacon volume per minute. Runs offline.
          </p>
        </div>
        <span className="sp-mono" style={{ fontSize: '0.72rem', color: 'var(--sp-ink-secondary)' }}>
          Thresholds: web.dev (as of 2026-12-22)
        </span>
      </div>

      {/* Metric tablist */}
      <div role="tablist" aria-label="Core Web Vital metric" style={tablistStyle}>
        {METRIC_ORDER.map((key, idx) => {
          const active = key === metric;
          return (
            <button
              key={key}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`${baseId}-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${baseId}-panel`}
              tabIndex={active ? 0 : -1}
              data-sp-cwv-tab={key}
              onClick={() => setMetric(key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              style={{
                flex: '1 1 90px',
                padding: '7px 14px',
                borderRadius: 'var(--sp-radius-sm)',
                border: active ? '1.5px solid var(--sp-accent)' : '1px solid transparent',
                background: active ? 'var(--sp-accent-soft)' : 'transparent',
                color: active ? 'var(--sp-ink)' : 'var(--sp-ink-secondary)',
                fontWeight: 700,
                fontSize: '0.86rem',
                fontFamily: 'var(--sp-font-mono)',
              }}
            >
              {key}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${metric}`}
      >
        {/* Lab vs Field inputs and live threshold rating */}
        <div style={grid2Style}>
          <div style={panelStyle}>
            <label htmlFor={`${baseId}-lab-input`} style={labelStyle}>
              Lab score ({spec.label}{spec.unit ? `, ${spec.unit}` : ''})
            </label>
            <input
              id={`${baseId}-lab-input`}
              data-sp-cwv-lab-input=""
              type="number"
              min={spec.min}
              max={spec.max}
              step={spec.step}
              value={labDraft}
              onChange={(e) => updateScoreFromText('lab', e.target.value)}
              onBlur={() => commitScoreDraft('lab')}
              style={inputStyle}
            />
            <input
              aria-label={`Lab ${spec.label} slider`}
              type="range"
              min={spec.min}
              max={spec.max}
              step={spec.step}
              value={labVal}
              onChange={(e) => updateScoreFromSlider('lab', e.target.value)}
              style={{ width: '100%', marginTop: 8, accentColor: 'var(--sp-accent)' }}
            />
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="sp-mono" style={{ fontSize: '0.84rem', color: 'var(--sp-ink)' }}>
                {formatMetricValue(metric, labVal)}
              </span>
              <span data-sp-cwv-lab-rating={labRating} style={{ ...badgeStyle, ...ratingStyle(labRating) }}>
                {ratingLabel(labRating)}
              </span>
            </div>
          </div>

          <div style={panelStyle}>
            <label htmlFor={`${baseId}-field-input`} style={labelStyle}>
              Field p75 score ({spec.label}{spec.unit ? `, ${spec.unit}` : ''})
            </label>
            <input
              id={`${baseId}-field-input`}
              data-sp-cwv-field-input=""
              type="number"
              min={spec.min}
              max={spec.max}
              step={spec.step}
              value={fieldDraft}
              onChange={(e) => updateScoreFromText('field', e.target.value)}
              onBlur={() => commitScoreDraft('field')}
              style={inputStyle}
            />
            <input
              aria-label={`Field p75 ${spec.label} slider`}
              type="range"
              min={spec.min}
              max={spec.max}
              step={spec.step}
              value={fieldVal}
              onChange={(e) => updateScoreFromSlider('field', e.target.value)}
              style={{ width: '100%', marginTop: 8, accentColor: 'var(--sp-accent)' }}
            />
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="sp-mono" style={{ fontSize: '0.84rem', color: 'var(--sp-ink)' }}>
                {formatMetricValue(metric, fieldVal)}
              </span>
              <span data-sp-cwv-field-rating={fieldRating} style={{ ...badgeStyle, ...ratingStyle(fieldRating) }}>
                {ratingLabel(fieldRating)}
              </span>
            </div>
          </div>
        </div>

        {/* Live summary */}
        <div
          style={{
            ...panelStyle,
            marginBottom: 14,
            background: 'var(--sp-surface)',
            borderColor: 'var(--sp-accent-border)',
          }}
        >
          <div
            data-sp-cwv-status=""
            aria-live="polite"
            style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--sp-ink)' }}
          >
            {spec.label}: {gapHeadline}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--sp-ink-secondary)', marginTop: 4, fontFamily: 'var(--sp-font-mono)' }}>
            {spec.thresholdNote}
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--sp-ink-secondary)', marginTop: 6 }}>
            {spec.fieldCaveat}
          </div>
        </div>

        {/* Divergence driver toggles */}
        <fieldset style={{ ...panelStyle, marginBottom: 14 }}>
          <legend style={{ ...labelStyle, paddingInline: 4, marginBottom: 0 }}>
            Toggle divergence drivers
          </legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8, marginTop: 8 }}>
            {DRIVERS.map((driver) => {
              const checked = drivers[driver.key];
              return (
                <label
                  key={driver.key}
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'flex-start',
                    padding: '8px 10px',
                    borderRadius: 'var(--sp-radius-sm)',
                    border: `1px solid ${checked ? 'var(--sp-accent-border)' : 'var(--sp-border)'}`,
                    background: checked ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
                    cursor: 'pointer',
                    fontSize: '0.82rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    data-sp-cwv-driver={driver.key}
                    onChange={() => toggleDriver(driver.key)}
                    style={{ marginTop: 2, accentColor: 'var(--sp-accent)' }}
                  />
                  <span>
                    <strong style={{ display: 'block', color: 'var(--sp-ink)' }}>{driver.label}</strong>
                    <span style={{ color: 'var(--sp-ink-secondary)', fontSize: '0.76rem' }}>{driver.shortHint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Why lab & field diverge + prioritized investigation checklist */}
        <div style={grid2Style}>
          <div style={panelStyle} data-sp-cwv-drivers-output="">
            <div style={labelStyle}>Why lab &amp; field diverge ({activeDrivers.length} active)</div>
            {activeDrivers.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--sp-ink-secondary)' }}>
                No divergence drivers selected. Toggle one or more drivers above to inspect metric-specific mechanisms.
              </p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.15em', fontSize: '0.83rem', color: 'var(--sp-ink-secondary)', display: 'grid', gap: 8 }}>
                {activeDrivers.map((d) => {
                  const eff = d.effects[metric];
                  const dirText =
                    eff.direction === 'field-worse'
                      ? 'typically worsens field'
                      : eff.direction === 'field-better'
                        ? 'typically improves field'
                        : 'mixed direction';
                  return (
                    <li key={d.key}>
                      <strong style={{ color: 'var(--sp-ink)' }}>{d.label}</strong>{' '}
                      <span className="sp-mono" style={{ fontSize: '0.72rem', color: 'var(--sp-ink-secondary)' }}>
                        ({dirText})
                      </span>
                      : {eff.why}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div style={panelStyle} data-sp-cwv-checklist="">
            <div style={labelStyle}>Prioritized investigation checklist</div>
            <ol style={{ margin: 0, paddingLeft: '1.25em', fontSize: '0.83rem', color: 'var(--sp-ink-secondary)', display: 'grid', gap: 6 }}>
              {checklist.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Sample-size & beacon-rate calculator (per minute) */}
      <div style={{ ...panelStyle, background: 'var(--sp-surface)' }} data-sp-cwv-beacon-calc="">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <strong style={{ fontSize: '0.92rem', color: 'var(--sp-ink)' }}>
            RUM beacon-rate &amp; sample-size calculator (per minute)
          </strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              style={pillBtnStyle}
              onClick={() => applyBeaconPreset(20000, 10, 100)}
            >
              Northloom avg (20K/min)
            </button>
            <button
              type="button"
              style={pillBtnStyle}
              onClick={() => applyBeaconPreset(100000, 5, 100)}
            >
              Peak 5x (100K/min)
            </button>
            <button
              type="button"
              style={pillBtnStyle}
              onClick={() => applyBeaconPreset(20000, 1, 0.5)}
            >
              Niche route (0.5% @ 1%)
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
          <div>
            <label htmlFor={`${baseId}-pv`} style={labelStyle}>Traffic (pv/min)</label>
            <input
              id={`${baseId}-pv`}
              type="number"
              min={1}
              step={1}
              value={pvDraft}
              onChange={(e) => updateBoundedInput(e.target.value, 1, Number.MAX_SAFE_INTEGER, setPvDraft, setPvPerMin)}
              onBlur={() => commitBoundedInput(pvDraft, pvPerMin, 1, Number.MAX_SAFE_INTEGER, setPvDraft, setPvPerMin)}
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor={`${baseId}-sample`} style={labelStyle}>Sampling (%)</label>
            <input
              id={`${baseId}-sample`}
              type="number"
              min={0.1}
              max={100}
              step="any"
              value={sampleDraft}
              onChange={(e) => updateBoundedInput(e.target.value, 0.1, 100, setSampleDraft, setSamplePct)}
              onBlur={() => commitBoundedInput(sampleDraft, samplePct, 0.1, 100, setSampleDraft, setSamplePct)}
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor={`${baseId}-payload`} style={labelStyle}>Payload mode (ASSUMPTION)</label>
            <select
              id={`${baseId}-payload`}
              value={payloadBytes}
              onChange={(e) => setPayloadBytes(Number(e.target.value))}
              style={inputStyle}
            >
              <option value={600}>Standard batched (~600 B)</option>
              <option value={2000}>Attribution batched (~2,000 B)</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${baseId}-route`} style={labelStyle}>Route share (%)</label>
            <input
              id={`${baseId}-route`}
              type="number"
              min={0.01}
              max={100}
              step="any"
              value={routeDraft}
              onChange={(e) => updateBoundedInput(e.target.value, 0.01, 100, setRouteDraft, setRouteSharePct)}
              onBlur={() => commitBoundedInput(routeDraft, routeSharePct, 0.01, 100, setRouteDraft, setRouteSharePct)}
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor={`${baseId}-margin`} style={labelStyle}>95% CI margin (±pp)</label>
            <select
              id={`${baseId}-margin`}
              value={marginPp}
              onChange={(e) => setMarginPp(Number(e.target.value))}
              style={inputStyle}
            >
              <option value={1}>±1 pp</option>
              <option value={2}>±2 pp</option>
              <option value={3}>±3 pp</option>
              <option value={5}>±5 pp</option>
            </select>
          </div>
        </div>

        <div
          data-sp-cwv-beacon-output=""
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 'var(--sp-radius-sm)',
            border: '1px solid var(--sp-border)',
            background: 'var(--sp-surface-subtle)',
            fontSize: '0.82rem',
          }}
        >
          <div>
            <span style={{ color: 'var(--sp-ink-secondary)', display: 'block', fontSize: '0.74rem' }}>Batched beacons/min</span>
            <strong className="sp-mono" style={{ color: 'var(--sp-ink)' }}>
              {Math.round(beaconMath.sampledPvPerMin).toLocaleString('en-US')} / min
            </strong>
          </div>
          <div>
            <span style={{ color: 'var(--sp-ink-secondary)', display: 'block', fontSize: '0.74rem' }}>Ingest rate</span>
            <strong className="sp-mono" style={{ color: 'var(--sp-ink)' }}>
              {beaconMath.mbPerMinDecimal.toFixed(2)} MB/min ({beaconMath.mibPerMin.toFixed(2)} MiB/min)
            </strong>
          </div>
          <div>
            <span style={{ color: 'var(--sp-ink-secondary)', display: 'block', fontSize: '0.74rem' }}>30-day volume (43,200 min)</span>
            <strong className="sp-mono" style={{ color: 'var(--sp-ink)' }}>
              {beaconMath.monthlyGbDecimal.toFixed(2)} GB/mo
            </strong>
          </div>
          <div>
            <span style={{ color: 'var(--sp-ink-secondary)', display: 'block', fontSize: '0.74rem' }}>
              Samples for 95% CI (p=0.75)
            </span>
            <strong className="sp-mono" style={{ color: 'var(--sp-ink)' }}>
              {beaconMath.requiredSamples.toLocaleString('en-US')} pv (~{formatDuration(beaconMath.minutesToTarget)})
            </strong>
          </div>
        </div>
        <p
          data-sp-cwv-beacon-summary=""
          aria-live="polite"
          className="sp-sr-only"
        >
          {`${Math.round(beaconMath.sampledPvPerMin).toLocaleString('en-US')} beacons per minute, ${beaconMath.mbPerMinDecimal.toFixed(2)} megabytes per minute, ${beaconMath.monthlyGbDecimal.toFixed(2)} gigabytes per month; ${beaconMath.requiredSamples.toLocaleString('en-US')} samples needed in approximately ${formatDuration(beaconMath.minutesToTarget)}.`}
        </p>
        <p style={{ margin: '8px 0 0', fontSize: '0.76rem', color: 'var(--sp-ink-secondary)' }}>
          ASSUMPTION: 1 batched beacon per page view via sendBeacon, 600 B standard JSON or 2,000 B attribution JSON, 30-day month = 43,200 minutes. Sample size uses n = 1.96² × 0.75 × 0.25 / e² for the selected route share ({beaconMath.routeSampledPvPerMin.toFixed(1)} sampled pv/min).
        </p>
      </div>
    </section>
  );
}
