import { type CSSProperties, type KeyboardEvent, useMemo, useRef, useState } from 'react';

type LabTab = 'cache-key' | 'freshness';

interface CacheRequest {
  id: number;
  path: string;
  language: 'en' | 'fr';
  market: 'US' | 'CA';
  user: 'guest' | 'Alice' | 'Bob';
  query?: string;
}

const requests: readonly CacheRequest[] = [
  { id: 1, path: '/products/linen-shirt', language: 'en', market: 'US', user: 'guest' },
  { id: 2, path: '/products/linen-shirt', language: 'en', market: 'US', user: 'guest' },
  { id: 3, path: '/products/linen-shirt', language: 'fr', market: 'US', user: 'guest' },
  { id: 4, path: '/products/linen-shirt', language: 'fr', market: 'US', user: 'guest' },
  { id: 5, path: '/products/linen-shirt', language: 'en', market: 'CA', user: 'guest' },
  { id: 6, path: '/products/linen-shirt', language: 'en', market: 'CA', user: 'guest' },
  { id: 7, path: '/products/linen-shirt', language: 'en', market: 'US', user: 'Alice' },
  { id: 8, path: '/products/linen-shirt', language: 'en', market: 'US', user: 'Bob' },
  { id: 9, path: '/products/linen-shirt', language: 'en', market: 'US', user: 'guest', query: 'utm_source=email' },
  { id: 10, path: '/products/linen-shirt', language: 'en', market: 'US', user: 'guest', query: 'utm_source=social&fbclid=abc123' },
];

interface SimulationRow {
  request: CacheRequest;
  key: string;
  result: 'miss' | 'hit' | 'private';
  unsafe: boolean;
  storedRepresentation?: string;
}

type CacheEntryState = 'fresh' | 'stale' | 'evicted';

interface TraceEvent {
  id: number;
  timeSec: number;
  event: string;
  stateLabel: string;
  viewerResponse: string;
  originCall: string;
  latencyClass: 'edge-hit' | 'edge-stale' | 'origin-sync' | 'origin-error';
}

interface FreshnessState {
  timeSec: number;
  entryState: CacheEntryState;
  storedVersion: number;
  originVersion: number;
  ageAtStoreSec: number;
  softPurgedAtSec: number | null;
  browserStoredAtSec: number;
  events: TraceEvent[];
  nextId: number;
}

const labBoxStyle: CSSProperties = {
  gridTemplateColumns: 'minmax(0, 1fr)',
  maxWidth: '100%',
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

const controlsBoxStyle: CSSProperties = {
  display: 'grid',
  gap: 8,
  border: '1px solid var(--sp-border)',
  borderRadius: 'var(--sp-radius-md)',
  padding: '12px 14px',
  background: 'var(--sp-surface-subtle)',
  margin: '0 0 14px',
};

const btnRowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  margin: '0 0 14px',
};

const pillStyle: CSSProperties = {
  padding: '6px 11px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border-strong)',
  background: 'var(--sp-surface)',
  color: 'var(--sp-ink)',
  fontSize: '0.82rem',
  fontWeight: 600,
};

const statusBarStyle: CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border)',
  background: 'var(--sp-surface-subtle)',
  fontSize: '0.88rem',
  margin: '0 0 12px',
};

const statGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  gap: 8,
  margin: '0 0 14px',
};

const statCardStyle: CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border)',
  background: 'var(--sp-bg)',
};

function badgeStyle(tone: 'healthy' | 'degraded' | 'failed' | 'fallback' | 'neutral'): CSSProperties {
  const map = {
    healthy: { color: 'var(--sp-diff-add-ink)', bg: 'var(--sp-status-healthy-soft)', border: 'var(--sp-status-healthy)' },
    degraded: { color: 'var(--sp-ink)', bg: 'var(--sp-status-degraded-soft)', border: 'var(--sp-status-degraded)' },
    failed: { color: 'var(--sp-diff-rm-ink)', bg: 'var(--sp-status-failed-soft)', border: 'var(--sp-status-failed)' },
    fallback: { color: 'var(--sp-ink)', bg: 'var(--sp-status-fallback-soft)', border: 'var(--sp-status-fallback)' },
    neutral: { color: 'var(--sp-ink-secondary)', bg: 'var(--sp-surface-subtle)', border: 'var(--sp-border-strong)' },
  }[tone];
  return {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 999,
    fontSize: '0.76rem',
    fontWeight: 600,
    color: map.color,
    background: map.bg,
    border: `1px solid ${map.border}`,
    whiteSpace: 'nowrap',
  };
}

function initialFreshnessState(): FreshnessState {
  return {
    timeSec: 0,
    entryState: 'fresh',
    storedVersion: 1,
    originVersion: 1,
    ageAtStoreSec: 0,
    softPurgedAtSec: null,
    browserStoredAtSec: 0,
    nextId: 2,
    events: [
      {
        id: 1,
        timeSec: 0,
        event: 'Initial warm fetch (GET /products/linen-shirt)',
        stateLabel: 'Fresh (v1, age 0s)',
        viewerResponse: '200 OK · v1 (stored)',
        originCall: 'Yes (sync fill)',
        latencyClass: 'origin-sync',
      },
    ],
  };
}

function classifyAge(
  ageSec: number,
  timeSec: number,
  entryState: CacheEntryState,
  softPurgedAtSec: number | null,
  sMaxAge: number,
  swr: number,
  sie: number,
): 'fresh' | 'swr' | 'sie-only' | 'expired' | 'evicted' {
  if (entryState === 'evicted') return 'evicted';
  if (entryState === 'fresh' && ageSec <= sMaxAge) return 'fresh';
  const staleFor =
    entryState === 'stale' && softPurgedAtSec !== null
      ? Math.max(0, timeSec - softPurgedAtSec)
      : Math.max(0, ageSec - sMaxAge);
  if (swr > 0 && staleFor <= swr) return 'swr';
  if (sie > 0 && staleFor <= sie) return 'sie-only';
  return 'expired';
}

export default function CacheKeyLab() {
  const [activeTab, setActiveTab] = useState<LabTab>('cache-key');
  const keyTabRef = useRef<HTMLButtonElement>(null);
  const freshTabRef = useRef<HTMLButtonElement>(null);

  // Cache-key simulator state
  const [varyLanguage, setVaryLanguage] = useState(true);
  const [varyMarket, setVaryMarket] = useState(true);
  const [personalizedIsPrivate, setPersonalizedIsPrivate] = useState(true);
  const [stripTrackingParams, setStripTrackingParams] = useState(true);

  // Freshness & purge trace state
  const [maxAge, setMaxAge] = useState(30);
  const [sMaxAge, setSMaxAge] = useState(60);
  const [swr, setSwr] = useState(120);
  const [sie, setSie] = useState(3600);
  const [originOutage, setOriginOutage] = useState(false);
  const [tagPurgeMode, setTagPurgeMode] = useState<'soft' | 'hard'>('soft');
  const [trace, setTrace] = useState<FreshnessState>(initialFreshnessState);

  const rows = useMemo(() => {
    const cache = new Map<string, string>();
    const simulation: SimulationRow[] = [];

    for (const request of requests) {
      const personalized = request.user !== 'guest';
      const representation = personalized
        ? `Account-specific page for ${request.user}`
        : `Public ${request.language}/${request.market} page`;
      const querySuffix = !stripTrackingParams && request.query ? `?${request.query}` : '';
      const keyParts = [`GET ${request.path}${querySuffix}`];
      if (varyLanguage) keyParts.push(`Accept-Language=${request.language}`);
      if (varyMarket) keyParts.push(`X-Market=${request.market}`);
      const key = keyParts.join(' · ');

      if (personalized && personalizedIsPrivate) {
        simulation.push({ request, key, result: 'private', unsafe: false });
        continue;
      }

      const storedRepresentation = cache.get(key);
      if (storedRepresentation === undefined) {
        cache.set(key, representation);
        simulation.push({ request, key, result: 'miss', unsafe: false });
      } else {
        simulation.push({
          request,
          key,
          result: 'hit',
          unsafe: storedRepresentation !== representation,
          storedRepresentation,
        });
      }
    }

    return { simulation, distinctKeys: cache.size };
  }, [varyLanguage, varyMarket, personalizedIsPrivate, stripTrackingParams]);

  const candidateHits = rows.simulation.filter((row) => row.result === 'hit').length;
  const unsafeHits = rows.simulation.filter((row) => row.unsafe).length;
  const originRequests = rows.simulation.filter((row) => row.result !== 'hit').length;
  const safeHits = candidateHits - unsafeHits;
  const hitPct = Math.round((candidateHits / requests.length) * 100);

  const currentAge = Math.max(0, trace.timeSec - trace.ageAtStoreSec);
  const currentPhase = classifyAge(currentAge, trace.timeSec, trace.entryState, trace.softPurgedAtSec, sMaxAge, swr, sie);
  const browserAge = Math.max(0, trace.timeSec - trace.browserStoredAtSec);
  const browserFresh = maxAge > 0 && browserAge < maxAge;

  const activePreset: 'safe' | 'missing-vary' | 'leak-private' | 'fragmented' | null =
    varyLanguage && varyMarket && personalizedIsPrivate && stripTrackingParams
      ? 'safe'
      : !varyLanguage && !varyMarket && personalizedIsPrivate && stripTrackingParams
        ? 'missing-vary'
        : varyLanguage && varyMarket && !personalizedIsPrivate && stripTrackingParams
          ? 'leak-private'
          : varyLanguage && varyMarket && personalizedIsPrivate && !stripTrackingParams
            ? 'fragmented'
            : null;

  const cacheControlHeader = [
    `public`,
    `max-age=${maxAge}`,
    `s-maxage=${sMaxAge}`,
    swr > 0 ? `stale-while-revalidate=${swr}` : null,
    sie > 0 ? `stale-if-error=${sie}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  function appendTrace(next: FreshnessState, ev: Omit<TraceEvent, 'id'>): FreshnessState {
    return {
      ...next,
      nextId: next.nextId + 1,
      events: [{ ...ev, id: next.nextId }, ...next.events].slice(0, 12),
    };
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const nextTab: LabTab =
      event.key === 'Home'
        ? 'cache-key'
        : event.key === 'End'
          ? 'freshness'
          : activeTab === 'cache-key'
            ? 'freshness'
            : 'cache-key';
    setActiveTab(nextTab);
    (nextTab === 'cache-key' ? keyTabRef : freshTabRef).current?.focus();
  }

  function applyPreset(preset: 'safe' | 'missing-vary' | 'leak-private' | 'fragmented') {
    if (preset === 'safe') {
      setVaryLanguage(true);
      setVaryMarket(true);
      setPersonalizedIsPrivate(true);
      setStripTrackingParams(true);
    } else if (preset === 'missing-vary') {
      setVaryLanguage(false);
      setVaryMarket(false);
      setPersonalizedIsPrivate(true);
      setStripTrackingParams(true);
    } else if (preset === 'leak-private') {
      setVaryLanguage(true);
      setVaryMarket(true);
      setPersonalizedIsPrivate(false);
      setStripTrackingParams(true);
    } else {
      setVaryLanguage(true);
      setVaryMarket(true);
      setPersonalizedIsPrivate(true);
      setStripTrackingParams(false);
    }
  }

  function handleOriginPublish() {
    setTrace((prev) =>
      appendTrace(
        { ...prev, originVersion: prev.originVersion + 1 },
        {
          timeSec: prev.timeSec,
          event: `Origin publish (v${prev.originVersion + 1} live)`,
          stateLabel:
            prev.entryState === 'evicted'
              ? 'Edge slot is evicted (empty)'
              : `Edge still holds v${prev.storedVersion} (${prev.entryState})`,
          viewerResponse: 'No viewer request yet',
          originCall: 'No (origin deploy)',
          latencyClass: 'edge-hit',
        },
      ),
    );
  }

  function handlePurge(kind: 'soft' | 'hard' | 'tag') {
    const effective = kind === 'tag' ? tagPurgeMode : kind;
    const label =
      kind === 'tag'
        ? `Tag purge #product:linen-shirt (${effective})`
        : kind === 'soft'
          ? 'Soft purge (mark stale)'
          : 'Hard purge (evict)';

    setTrace((prev) => {
      if (effective === 'soft' && prev.entryState === 'evicted') {
        return appendTrace(prev, {
          timeSec: prev.timeSec,
          event: label,
          stateLabel: 'Evicted (nothing to mark stale)',
          viewerResponse: 'Awaiting next request',
          originCall: 'No (control plane)',
          latencyClass: 'origin-sync',
        });
      }
      const prevAge = Math.max(0, prev.timeSec - prev.ageAtStoreSec);
      const wasFresh = prev.entryState === 'fresh' && prevAge <= sMaxAge;
      const nextState: FreshnessState = {
        ...prev,
        entryState: effective === 'hard' ? 'evicted' : 'stale',
        softPurgedAtSec: effective === 'hard' ? null : wasFresh ? prev.timeSec : prev.softPurgedAtSec,
      };
      return appendTrace(nextState, {
        timeSec: prev.timeSec,
        event: label,
        stateLabel: effective === 'hard' ? 'Evicted (empty slot)' : `Stale (v${prev.storedVersion} retained)`,
        viewerResponse: 'Awaiting next request',
        originCall: 'No (control plane)',
        latencyClass: effective === 'hard' ? 'origin-sync' : 'edge-stale',
      });
    });
  }

  function handleAdvanceAndRequest(deltaSec: number) {
    setTrace((prev) => {
      const nextTime = prev.timeSec + deltaSec;
      const age = Math.max(0, nextTime - prev.ageAtStoreSec);
      const phase = classifyAge(age, nextTime, prev.entryState, prev.softPurgedAtSec, sMaxAge, swr, sie);

      if (phase === 'fresh') {
        return appendTrace(
          { ...prev, timeSec: nextTime, browserStoredAtSec: nextTime },
          {
            timeSec: nextTime,
            event: `Advance +${deltaSec}s · Viewer GET`,
            stateLabel: `Fresh (v${prev.storedVersion}, Age: ${age}s)`,
            viewerResponse: `200 OK · v${prev.storedVersion} (HIT)`,
            originCall: 'No',
            latencyClass: 'edge-hit',
          },
        );
      }

      if (phase === 'evicted') {
        if (originOutage) {
          return appendTrace(
            { ...prev, timeSec: nextTime },
            {
              timeSec: nextTime,
              event: `Advance +${deltaSec}s · Viewer GET`,
              stateLabel: 'Evicted (no stale copy)',
              viewerResponse: '503 Service Unavailable',
              originCall: 'Yes (sync · failed)',
              latencyClass: 'origin-error',
            },
          );
        }
        return appendTrace(
          {
            ...prev,
            timeSec: nextTime,
            entryState: 'fresh',
            storedVersion: prev.originVersion,
            ageAtStoreSec: nextTime,
            softPurgedAtSec: null,
            browserStoredAtSec: nextTime,
          },
          {
            timeSec: nextTime,
            event: `Advance +${deltaSec}s · Viewer GET`,
            stateLabel: `Refilled Fresh (v${prev.originVersion}, Age: 0s)`,
            viewerResponse: `200 OK · v${prev.originVersion} (MISS)`,
            originCall: 'Yes (sync fetch)',
            latencyClass: 'origin-sync',
          },
        );
      }

      if (phase === 'swr') {
        if (originOutage) {
          const retained = sie > 0;
          return appendTrace(
            {
              ...prev,
              timeSec: nextTime,
              entryState: retained ? prev.entryState : 'evicted',
              softPurgedAtSec: retained ? prev.softPurgedAtSec : null,
              browserStoredAtSec: nextTime,
            },
            {
              timeSec: nextTime,
              event: `Advance +${deltaSec}s · Viewer GET`,
              stateLabel: retained
                ? `Stale retained (SWR + SIE · v${prev.storedVersion})`
                : `Stale served once; async 503 with SIE=0`,
              viewerResponse: retained
                ? `200 OK · v${prev.storedVersion} (STALE · origin 503)`
                : `200 OK · v${prev.storedVersion} (STALE · SIE=0)`,
              originCall: 'Yes (async · 503)',
              latencyClass: 'edge-stale',
            },
          );
        }
        return appendTrace(
          {
            ...prev,
            timeSec: nextTime,
            entryState: 'fresh',
            storedVersion: prev.originVersion,
            ageAtStoreSec: nextTime,
            softPurgedAtSec: null,
            browserStoredAtSec: nextTime,
          },
          {
            timeSec: nextTime,
            event: `Advance +${deltaSec}s · Viewer GET`,
            stateLabel: `Stale served; async fill -> v${prev.originVersion} (Fresh)`,
            viewerResponse: `200 OK · v${prev.storedVersion} (UPDATING)`,
            originCall: 'Yes (async bg)',
            latencyClass: 'edge-stale',
          },
        );
      }

      if (phase === 'sie-only') {
        if (originOutage) {
          return appendTrace(
            { ...prev, timeSec: nextTime, browserStoredAtSec: nextTime },
            {
              timeSec: nextTime,
              event: `Advance +${deltaSec}s · Viewer GET`,
              stateLabel: `Stale served via SIE (v${prev.storedVersion}, Age: ${age}s)`,
              viewerResponse: `200 OK · v${prev.storedVersion} (STALE-IF-ERROR)`,
              originCall: 'Yes (sync · 503)',
              latencyClass: 'edge-stale',
            },
          );
        }
        return appendTrace(
          {
            ...prev,
            timeSec: nextTime,
            entryState: 'fresh',
            storedVersion: prev.originVersion,
            ageAtStoreSec: nextTime,
            softPurgedAtSec: null,
            browserStoredAtSec: nextTime,
          },
          {
            timeSec: nextTime,
            event: `Advance +${deltaSec}s · Viewer GET`,
            stateLabel: `Revalidated Fresh (v${prev.originVersion}, Age: 0s)`,
            viewerResponse: `200 OK · v${prev.originVersion} (EXPIRED -> sync)`,
            originCall: 'Yes (sync fetch)',
            latencyClass: 'origin-sync',
          },
        );
      }

      // Expired beyond both SWR and SIE windows
      if (originOutage) {
        return appendTrace(
          { ...prev, timeSec: nextTime },
          {
            timeSec: nextTime,
            event: `Advance +${deltaSec}s · Viewer GET`,
            stateLabel: `Expired past SIE (Age: ${age}s)`,
            viewerResponse: '503 Service Unavailable',
            originCall: 'Yes (sync · failed)',
            latencyClass: 'origin-error',
          },
        );
      }
      return appendTrace(
        {
          ...prev,
          timeSec: nextTime,
          entryState: 'fresh',
          storedVersion: prev.originVersion,
          ageAtStoreSec: nextTime,
          softPurgedAtSec: null,
          browserStoredAtSec: nextTime,
        },
        {
          timeSec: nextTime,
          event: `Advance +${deltaSec}s · Viewer GET`,
          stateLabel: `Refilled Fresh (v${prev.originVersion}, Age: 0s)`,
          viewerResponse: `200 OK · v${prev.originVersion} (EXPIRED -> sync)`,
          originCall: 'Yes (sync fetch)',
          latencyClass: 'origin-sync',
        },
      );
    });
  }

  function handleResetTrace() {
    setOriginOutage(false);
    setTrace(initialFreshnessState());
  }

  return (
    <section
      className="sp-lab sp-cache-key-lab"
      data-sp-cache-lab
      aria-labelledby="sp-cache-key-lab-title"
      style={labBoxStyle}
    >
      <h3 id="sp-cache-key-lab-title" style={{ marginTop: 0 }}>
        Interactive caching lab
      </h3>
      <p style={{ marginBottom: 8 }}>
        Two deterministic models with no network calls: test whether a shared cache key leaks or fragments responses,
        then step a single object through RFC 9111 freshness, RFC 5861 stale windows, purges, and origin outages.
      </p>

      <div
        role="tablist"
        aria-label="Caching simulator modes"
        style={tablistStyle}
        onKeyDown={handleTabKeyDown}
      >
        <button
          ref={keyTabRef}
          id="sp-cache-tab-key"
          type="button"
          role="tab"
          aria-selected={activeTab === 'cache-key'}
          aria-controls="sp-cache-panel-key"
          tabIndex={activeTab === 'cache-key' ? 0 : -1}
          onClick={() => setActiveTab('cache-key')}
          style={{
            ...pillStyle,
            borderColor: activeTab === 'cache-key' ? 'var(--sp-accent)' : 'transparent',
            background: activeTab === 'cache-key' ? 'var(--sp-accent-soft)' : 'transparent',
            color: activeTab === 'cache-key' ? 'var(--sp-accent)' : 'var(--sp-ink-secondary)',
          }}
        >
          Cache-Key &amp; Privacy Simulator
        </button>
        <button
          ref={freshTabRef}
          id="sp-cache-tab-fresh"
          type="button"
          role="tab"
          aria-selected={activeTab === 'freshness'}
          aria-controls="sp-cache-panel-fresh"
          tabIndex={activeTab === 'freshness' ? 0 : -1}
          onClick={() => setActiveTab('freshness')}
          style={{
            ...pillStyle,
            borderColor: activeTab === 'freshness' ? 'var(--sp-accent)' : 'transparent',
            background: activeTab === 'freshness' ? 'var(--sp-accent-soft)' : 'transparent',
            color: activeTab === 'freshness' ? 'var(--sp-accent)' : 'var(--sp-ink-secondary)',
          }}
        >
          Freshness &amp; Purge Trace
        </button>
      </div>

      <div
        id="sp-cache-panel-key"
        role="tabpanel"
        aria-labelledby="sp-cache-tab-key"
        hidden={activeTab !== 'cache-key'}
      >
        <div role="group" style={btnRowStyle} aria-label="Cache-key presets">
          <button
            type="button"
            aria-pressed={activePreset === 'safe'}
            style={{
              ...pillStyle,
              borderColor: activePreset === 'safe' ? 'var(--sp-accent)' : 'var(--sp-border-strong)',
              background: activePreset === 'safe' ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
              color: activePreset === 'safe' ? 'var(--sp-accent)' : 'var(--sp-ink)',
            }}
            onClick={() => applyPreset('safe')}
          >
            Preset: Safe default
          </button>
          <button
            type="button"
            aria-pressed={activePreset === 'missing-vary'}
            style={{
              ...pillStyle,
              borderColor: activePreset === 'missing-vary' ? 'var(--sp-accent)' : 'var(--sp-border-strong)',
              background: activePreset === 'missing-vary' ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
              color: activePreset === 'missing-vary' ? 'var(--sp-accent)' : 'var(--sp-ink)',
            }}
            onClick={() => applyPreset('missing-vary')}
          >
            Preset: Missing Vary
          </button>
          <button
            type="button"
            aria-pressed={activePreset === 'leak-private'}
            style={{
              ...pillStyle,
              borderColor: activePreset === 'leak-private' ? 'var(--sp-accent)' : 'var(--sp-border-strong)',
              background: activePreset === 'leak-private' ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
              color: activePreset === 'leak-private' ? 'var(--sp-accent)' : 'var(--sp-ink)',
            }}
            onClick={() => applyPreset('leak-private')}
          >
            Preset: Leak private
          </button>
          <button
            type="button"
            aria-pressed={activePreset === 'fragmented'}
            style={{
              ...pillStyle,
              borderColor: activePreset === 'fragmented' ? 'var(--sp-accent)' : 'var(--sp-border-strong)',
              background: activePreset === 'fragmented' ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
              color: activePreset === 'fragmented' ? 'var(--sp-accent)' : 'var(--sp-ink)',
            }}
            onClick={() => applyPreset('fragmented')}
          >
            Preset: Keep utm_*
          </button>
        </div>

        <fieldset style={controlsBoxStyle}>
          <legend style={{ fontWeight: 600, fontSize: '0.84rem', padding: '0 6px' }}>
            Shared-cache key &amp; privacy policy
          </legend>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={varyLanguage}
              onChange={(event) => setVaryLanguage(event.currentTarget.checked)}
            />
            <span>
              Vary by <code>Accept-Language</code> (normalized)
            </span>
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={varyMarket}
              onChange={(event) => setVaryMarket(event.currentTarget.checked)}
            />
            <span>
              Vary by <code>X-Market</code>
            </span>
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={personalizedIsPrivate}
              onChange={(event) => setPersonalizedIsPrivate(event.currentTarget.checked)}
            />
            <span>
              Treat account-specific responses as <code>private</code> (bypass shared cache)
            </span>
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={stripTrackingParams}
              onChange={(event) => setStripTrackingParams(event.currentTarget.checked)}
            />
            <span>
              Strip tracking query params (<code>utm_*</code>, <code>fbclid</code>) from cache key
            </span>
          </label>
        </fieldset>

        <div style={statGridStyle}>
          <div style={statCardStyle}>
            <div style={{ fontSize: '0.75rem', color: 'var(--sp-ink-muted)', fontFamily: 'var(--sp-font-mono)' }}>
              CANDIDATE MATCHES
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>
              {candidateHits}/{requests.length} ({hitPct}%)
            </div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: '0.75rem', color: 'var(--sp-ink-muted)', fontFamily: 'var(--sp-font-mono)' }}>
              SAFE REUSES
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--sp-diff-add-ink)' }}>{safeHits}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: '0.75rem', color: 'var(--sp-ink-muted)', fontFamily: 'var(--sp-font-mono)' }}>
              UNSAFE REUSES
            </div>
            <div
              style={{
                fontSize: '1.25rem',
                fontWeight: 700,
                color: unsafeHits > 0 ? 'var(--sp-diff-rm-ink)' : 'var(--sp-ink)',
              }}
            >
              {unsafeHits}
            </div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: '0.75rem', color: 'var(--sp-ink-muted)', fontFamily: 'var(--sp-font-mono)' }}>
              ORIGIN / ENTRIES
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>
              {originRequests} / {rows.distinctKeys}
            </div>
          </div>
        </div>

        <p role="status" aria-live="polite" data-sp-cache-summary style={statusBarStyle}>
          Candidate key matches: {candidateHits}/{requests.length} ({hitPct}%); safe reuses: {safeHits}; unsafe reuses:{' '}
          {unsafeHits}; requests sent to origin: {originRequests}; distinct cache entries: {rows.distinctKeys}.
        </p>

        <div role="region" aria-label="Cache-key simulation results" tabIndex={0} style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%' }}>
            <caption style={{ textAlign: 'left', fontSize: '0.8rem', color: 'var(--sp-ink-muted)', paddingBottom: 6 }}>
              Modeled request order (10 fixed requests) and shared-cache result
            </caption>
            <thead>
              <tr>
                <th scope="col">Request</th>
                <th scope="col">Representation</th>
                <th scope="col">Modeled cache key</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.simulation.map(({ request, key, result, unsafe, storedRepresentation }) => (
                <tr key={request.id} data-sp-cache-request={request.id} data-sp-cache-unsafe={unsafe ? 'true' : 'false'}>
                  <th scope="row" style={{ whiteSpace: 'nowrap' }}>
                    #{request.id} · {request.language}/{request.market} · {request.user}
                    {request.query ? (
                      <div style={{ fontSize: '0.76rem', color: 'var(--sp-ink-muted)', fontWeight: 400 }}>
                        ?{request.query}
                      </div>
                    ) : null}
                  </th>
                  <td>
                    {request.user === 'guest'
                      ? `Public ${request.language}/${request.market}`
                      : `Account page for ${request.user}`}
                  </td>
                  <td>
                    <code>{key}</code>
                  </td>
                  <td>
                    {result === 'private' ? (
                      <span style={badgeStyle('fallback')}>Private · bypassed</span>
                    ) : result === 'miss' ? (
                      <span style={badgeStyle('neutral')}>Miss · stored</span>
                    ) : unsafe ? (
                      <span style={badgeStyle('failed')}>Unsafe · reused {storedRepresentation}</span>
                    ) : (
                      <span style={badgeStyle('healthy')}>Hit · safe</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--sp-ink-muted)', marginTop: 10, marginBottom: 0 }}>
          <strong>Model assumptions:</strong> Requests arrive sequentially at one shared cache PoP; public responses
          differ by language and market; tracking query params do not alter response bytes; Alice and Bob receive
          user-specific output. No latency, billing, or production hit-ratio forecast is implied.
        </p>
      </div>

      <div
        id="sp-cache-panel-fresh"
        role="tabpanel"
        aria-labelledby="sp-cache-tab-fresh"
        hidden={activeTab !== 'freshness'}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 10,
            padding: '12px 14px',
            border: '1px solid var(--sp-border)',
            borderRadius: 'var(--sp-radius-md)',
            background: 'var(--sp-surface-subtle)',
            marginBottom: 14,
          }}
        >
          <label style={{ display: 'grid', gap: 4, fontSize: '0.82rem' }}>
            <span>
              Browser <code>max-age</code>
            </span>
            <select
              value={maxAge}
              onChange={(e) => setMaxAge(Number(e.currentTarget.value))}
              style={{ ...pillStyle, fontWeight: 500 }}
            >
              <option value={0}>0s (always revalidate)</option>
              <option value={30}>30s</option>
              <option value={60}>60s</option>
            </select>
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: '0.82rem' }}>
            <span>
              Shared <code>s-maxage</code>
            </span>
            <select
              value={sMaxAge}
              onChange={(e) => setSMaxAge(Number(e.currentTarget.value))}
              style={{ ...pillStyle, fontWeight: 500 }}
            >
              <option value={60}>60s (1 min)</option>
              <option value={300}>300s (5 min)</option>
              <option value={3600}>3600s (1 hr)</option>
            </select>
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: '0.82rem' }}>
            <span>
              <code>stale-while-revalidate</code>
            </span>
            <select
              value={swr}
              onChange={(e) => setSwr(Number(e.currentTarget.value))}
              style={{ ...pillStyle, fontWeight: 500 }}
            >
              <option value={0}>0s (disabled)</option>
              <option value={120}>120s (2 min)</option>
              <option value={600}>600s (10 min)</option>
            </select>
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: '0.82rem' }}>
            <span>
              <code>stale-if-error</code>
            </span>
            <select
              value={sie}
              onChange={(e) => setSie(Number(e.currentTarget.value))}
              style={{ ...pillStyle, fontWeight: 500 }}
            >
              <option value={0}>0s (disabled)</option>
              <option value={3600}>3600s (1 hr)</option>
              <option value={86400}>86400s (24 hr)</option>
            </select>
          </label>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px 18px',
            alignItems: 'center',
            marginBottom: 14,
            fontSize: '0.88rem',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={originOutage}
              onChange={(e) => setOriginOutage(e.currentTarget.checked)}
            />
            <span>Simulate origin outage (returns 503)</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Tag purge mode:</span>
            <select
              value={tagPurgeMode}
              onChange={(e) => setTagPurgeMode(e.currentTarget.value as 'soft' | 'hard')}
              style={{ ...pillStyle, padding: '4px 8px', fontWeight: 500 }}
            >
              <option value="soft">Soft (mark stale)</option>
              <option value="hard">Hard (evict)</option>
            </select>
          </label>
        </div>

        <p style={{ fontSize: '0.82rem', margin: '0 0 12px', color: 'var(--sp-ink-secondary)' }}>
          Emitted header: <code>Cache-Control: {cacheControlHeader}</code>
        </p>

        <div style={btnRowStyle}>
          <button type="button" style={pillStyle} onClick={handleOriginPublish}>
            Publish origin v{trace.originVersion + 1}
          </button>
          <button type="button" style={pillStyle} onClick={() => handleAdvanceAndRequest(30)}>
            Advance +30s &amp; GET
          </button>
          <button type="button" style={pillStyle} onClick={() => handleAdvanceAndRequest(120)}>
            Advance +120s &amp; GET
          </button>
          <button type="button" style={pillStyle} onClick={() => handleAdvanceAndRequest(3600)}>
            Advance +3600s &amp; GET
          </button>
          <button type="button" style={pillStyle} onClick={() => handlePurge('soft')}>
            Soft purge
          </button>
          <button type="button" style={pillStyle} onClick={() => handlePurge('hard')}>
            Hard purge
          </button>
          <button type="button" style={pillStyle} onClick={() => handlePurge('tag')}>
            Tag purge (#product:linen-shirt)
          </button>
          <button type="button" style={pillStyle} onClick={handleResetTrace}>
            Reset trace
          </button>
        </div>

        <p role="status" aria-live="polite" data-sp-freshness-summary style={statusBarStyle}>
          Clock <code>t={trace.timeSec}s</code> · Age <code>{currentAge}s</code> · Shared cache:{' '}
          <strong>
            {currentPhase === 'fresh'
              ? `Fresh (v${trace.storedVersion})`
              : currentPhase === 'swr'
                ? `Stale · inside SWR (v${trace.storedVersion})`
                : currentPhase === 'sie-only'
                  ? `Stale · inside SIE only (v${trace.storedVersion})`
                  : currentPhase === 'evicted'
                    ? 'Evicted (empty)'
                    : `Expired past SWR/SIE (v${trace.storedVersion})`}
          </strong>{' '}
          · Browser: <strong>{browserFresh ? 'Fresh' : 'Revalidate'}</strong> · Origin version:{' '}
          <strong>v{trace.originVersion}</strong>
          {originOutage ? ' · Origin outage ON (503)' : ''}
        </p>

        <div role="region" aria-label="Freshness and purge trace events" tabIndex={0} style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%' }}>
            <caption style={{ textAlign: 'left', fontSize: '0.8rem', color: 'var(--sp-ink-muted)', paddingBottom: 6 }}>
              Request &amp; invalidation trace (most recent first, up to 12 events)
            </caption>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Event</th>
                <th scope="col">Shared cache state</th>
                <th scope="col">Viewer response</th>
                <th scope="col">Origin call</th>
              </tr>
            </thead>
            <tbody>
              {trace.events.map((ev) => (
                <tr key={ev.id} data-sp-trace-row={ev.id}>
                  <td style={{ whiteSpace: 'nowrap', fontFamily: 'var(--sp-font-mono)', fontSize: '0.82rem' }}>
                    t={ev.timeSec}s
                  </td>
                  <td>{ev.event}</td>
                  <td>{ev.stateLabel}</td>
                  <td>
                    <span
                      style={badgeStyle(
                        ev.latencyClass === 'edge-hit'
                          ? 'healthy'
                          : ev.latencyClass === 'edge-stale'
                            ? 'degraded'
                            : ev.latencyClass === 'origin-error'
                              ? 'failed'
                              : 'neutral',
                      )}
                    >
                      {ev.viewerResponse}
                    </span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{ev.originCall}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--sp-ink-muted)', marginTop: 10, marginBottom: 0 }}>
          <strong>Model assumptions:</strong> Single-PoP trace illustrating RFC 9111 freshness precedence (
          <code>s-maxage</code> overrides <code>max-age</code> for shared caches) and RFC 5861 stale windows. Purges
          affect the shared cache only; browser freshness is tracked independently from <code>max-age</code> and the
          last <code>200 OK</code> response. Async revalidation is modeled as completing immediately after serving the
          stale response when origin is healthy. Does not simulate multi-PoP propagation skew, LRU eviction, or CDN
          maximum TTL caps.
        </p>
      </div>
    </section>
  );
}
