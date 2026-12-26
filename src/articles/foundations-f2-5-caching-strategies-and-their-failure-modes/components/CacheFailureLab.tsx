import { useId, useMemo, useRef, useState, type CSSProperties } from 'react';

type ScenarioId =
  | 'thundering-herd'
  | 'ttl-avalanche'
  | 'cache-penetration'
  | 'hot-key'
  | 'write-race';

type WritePolicy = 'update-after-write' | 'delete-after-write' | 'lease-versioned';
type Verdict = 'Safe' | 'Degraded' | 'Critical';
type RaceOutcome = 'fresh' | 'narrow-window' | 'stale';

interface ScenarioDef {
  id: ScenarioId;
  label: string;
  shortTitle: string;
  summary: string;
  uniqueKeys: number;
  assumptions: string[];
}

interface Mitigations {
  singleflight: boolean;
  ttlJitter: boolean;
  negativeBloom: boolean;
  l1HotKey: boolean;
  writePolicy: WritePolicy;
}

interface TimelineRow {
  step: string;
  actor: string;
  action: string;
  cacheState: string;
}

interface SimResult {
  originQueries: number;
  baselineQueries: number;
  amplificationLabel: string;
  amplificationRatio: number;
  shardLoadPct: number;
  raceOutcome: RaceOutcome;
  verdict: Verdict;
  headline: string;
  formula: string;
  notes: string[];
  timeline: TimelineRow[];
}

const APP_PODS = 10; // ASSUMPTION: 10 stateless application pods behind the load balancer.
const AVALANCHE_KEYS = 1000;
const AVALANCHE_TTL_SEC = 300;
const AVALANCHE_JITTER_PCT = 0.2; // ±20% spread => 120 s expiry window.
const SHARD_CEILING_PER_WINDOW = 200; // ASSUMPTION: scaled single-shard budget per burst window.
const MISSING_SKU_SHARE = 0.8; // ASSUMPTION: 80% of penetration burst targets nonexistent SKUs.
const HOT_KEY_SHARE = 0.8; // ASSUMPTION: 80% of burst targets one celebrity SKU.

const SCENARIOS: ScenarioDef[] = [
  {
    id: 'thundering-herd',
    label: 'Thundering Herd (expiry)',
    shortTitle: 'Hot-key expiry stampede',
    summary: 'One cached key expires while N concurrent requests arrive across 10 app pods.',
    uniqueKeys: 1,
    assumptions: [
      'ASSUMPTION: 10 stateless application pods receive the burst evenly.',
      'ASSUMPTION: L1 near-cache keeps 80% of staggered pods warm through the L2 expiry boundary.',
      'In-process singleflight collapses misses per pod (10 pods => up to 10 origin queries); lease coordination collapses across pods to 1.',
    ],
  },
  {
    id: 'ttl-avalanche',
    label: 'TTL Avalanche (1,000 keys)',
    shortTitle: 'Synchronized 1,000-key expiry',
    summary: '1,000 keys warmed together with a 300 s TTL expire in the same 1 s window.',
    uniqueKeys: AVALANCHE_KEYS,
    assumptions: [
      'ASSUMPTION: 1,000 keys share a 300 s TTL; ±20% jitter spreads expiry over a 120 s window (ceil(1,000 / 120) = 9 keys/s).',
      'Concurrency factor per key scales as max(1, round(N / 250)) (default N = 500 => 2 concurrent misses/key). Without leases, singleflight caps misses at min(concPerKey, 10 pods) per key.',
      'Origin ceiling is evaluated against peak 1 s expiry window.',
    ],
  },
  {
    id: 'cache-penetration',
    label: 'Cache Penetration (missing SKUs)',
    shortTitle: 'Nonexistent-SKU flood',
    summary: '80% of burst requests query nonexistent SKUs that never populate a normal positive cache.',
    uniqueKeys: 1,
    assumptions: [
      'ASSUMPTION: 80% of incoming burst requests target missing SKUs; valid SKUs are already warm.',
      'Bloom filter rejects (1 − FPR) of missing keys; only false positives reach the origin.',
      'ASSUMPTION: If singleflight is also enabled, 50% of false-positive IDs collide on duplicate probes.',
    ],
  },
  {
    id: 'hot-key',
    label: 'Hot Key Spike (1 shard)',
    shortTitle: 'Celebrity SKU shard saturation',
    summary: '80% of burst traffic hits a single cached key owned by one Valkey/Redis shard.',
    uniqueKeys: 1,
    assumptions: [
      'ASSUMPTION: One shard handles up to 200 req/burst window (illustrative scaled budget).',
      'ASSUMPTION: L1 near-cache (1–5 s TTL) serves reads in-process so L2 sees 1 refresh per pod (10 req/window).',
      'Overflow requests above the shard ceiling trigger timeout fallbacks to the origin.',
    ],
  },
  {
    id: 'write-race',
    label: 'Read-Miss / Write Race',
    shortTitle: 'Concurrent read-miss & write race',
    summary: 'Reader A misses while Writer B updates the database from v1 to v2 and invalidates the cache.',
    uniqueKeys: 1,
    assumptions: [
      'Deterministic worst-case interleaving modeled across two separate app pods.',
      'In-process singleflight does not serialize writes arriving on a different pod from the reader.',
      'Only lease/version checks reject a stale SET after a concurrent write invalidates the key.',
    ],
  },
];

const WRITE_POLICIES: { value: WritePolicy; label: string; hint: string }[] = [
  {
    value: 'update-after-write',
    label: 'Update cache after DB write',
    hint: 'Concurrent writers can arrive out of order and overwrite v2 with v1.',
  },
  {
    value: 'delete-after-write',
    label: 'Delete cache after DB write',
    hint: 'Fixes write-vs-write overwrite; leaves read-miss/write race window open.',
  },
  {
    value: 'lease-versioned',
    label: 'Delete + lease / version check',
    hint: 'Rejects stale repopulation when the key version or lease token changed.',
  },
];

function parseClamped(raw: string, min: number, max: number): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (trimmed === '') return { value: null, error: `Enter a value between ${min} and ${max}.` };
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return { value: null, error: 'Enter a valid number.' };
  if (n < min || n > max) return { value: null, error: `Range: ${min} to ${max}.` };
  return { value: n, error: null };
}

function simulate(
  scenario: ScenarioId,
  m: Mitigations,
  concurrent: number,
  originCap: number,
  bloomFprPct: number,
): SimResult {
  const p = bloomFprPct / 100;
  const leaseOn = m.writePolicy === 'lease-versioned';

  if (scenario === 'thundering-herd') {
    const baselineQueries = concurrent;
    let originQueries = concurrent;
    const steps: string[] = [];
    if (m.singleflight && leaseOn) {
      originQueries = 1;
      steps.push('singleflight + lease collapses all pods to 1');
    } else if (m.singleflight) {
      originQueries = Math.min(concurrent, APP_PODS);
      steps.push(`in-process singleflight caps misses to 1 per pod (${APP_PODS} pods)`);
    } else if (leaseOn) {
      originQueries = 1;
      steps.push('cache lease grants repopulation token to 1 caller');
    }
    if (m.l1HotKey) {
      const reduced = Math.max(1, Math.ceil(originQueries * 0.2));
      originQueries = reduced;
      steps.push('staggered L1 near-cache shields 80% of pods during L2 miss');
    }
    const ratio = Number((originQueries / 1).toFixed(1));
    const verdict: Verdict = originQueries <= originCap * 0.5 ? 'Safe' : originQueries <= originCap ? 'Degraded' : 'Critical';
    const notes: string[] = [];
    if (m.ttlJitter && originQueries > originCap) {
      notes.push('TTL jitter does not prevent concurrent misses on a single expiring key—it only separates different keys.');
    }
    if (m.negativeBloom) {
      notes.push('Bloom filters have no effect here because the requested key exists in the origin.');
    }
    if (m.singleflight && !leaseOn && originQueries > 1) {
      notes.push(`Cross-pod misses remain (${originQueries} queries across ${APP_PODS} pods). Add lease/version coordination to reach 1.`);
    }
    const formula = steps.length > 0 ? `${baselineQueries} raw misses -> ${steps.join('; ')} = ${originQueries}` : `${concurrent} concurrent misses × 1 key = ${originQueries} origin queries`;
    return {
      originQueries,
      baselineQueries,
      amplificationLabel: `${ratio}×`,
      amplificationRatio: ratio,
      shardLoadPct: Math.min(999, Math.round((concurrent / SHARD_CEILING_PER_WINDOW) * 100)),
      raceOutcome: leaseOn ? 'fresh' : m.writePolicy === 'delete-after-write' ? 'narrow-window' : 'stale',
      verdict,
      headline:
        verdict === 'Safe'
          ? `Contained: ${originQueries} origin ${originQueries === 1 ? 'query' : 'queries'} for ${concurrent} concurrent requests.`
          : verdict === 'Degraded'
            ? `Elevated miss load: ${originQueries} origin queries vs ${originCap} ceiling.`
            : `Origin stampede: ${originQueries} queries (${ratio}×) exceed the ${originCap} safe ceiling.`,
      formula,
      notes,
      timeline: [
        { step: 'T0', actor: 'Cache', action: 'Hot key TTL hits 0 and expires', cacheState: 'miss' },
        { step: 'T1', actor: 'App fleet', action: `${concurrent} concurrent GETs arrive across ${APP_PODS} pods`, cacheState: 'miss' },
        {
          step: 'T2',
          actor: 'Origin DB',
          action: originQueries === 1 ? '1 coalesced/leased query recomputes value' : `${originQueries} queries hit origin concurrently`,
          cacheState: originQueries <= originCap ? 'repopulating' : 'overloaded',
        },
        { step: 'T3', actor: 'Cache', action: leaseOn ? 'SET accepted only with active lease token' : 'First/last responder writes key back', cacheState: 'warm' },
      ],
    };
  }

  if (scenario === 'ttl-avalanche') {
    const concPerKey = Math.max(1, Math.round(concurrent / 250));
    const jitterWindowSec = AVALANCHE_TTL_SEC * AVALANCHE_JITTER_PCT * 2; // 120 s
    const keysPerWindow = m.ttlJitter ? Math.ceil(AVALANCHE_KEYS / jitterWindowSec) : AVALANCHE_KEYS;
    const perKeyQueries = m.singleflight ? (leaseOn ? 1 : Math.min(concPerKey, APP_PODS)) : concPerKey;
    const baselineQueries = AVALANCHE_KEYS * concPerKey;
    const originQueries = keysPerWindow * perKeyQueries;
    const ratio = Number((originQueries / Math.max(1, keysPerWindow)).toFixed(1));
    const effectiveRatio = Number((originQueries / originCap).toFixed(2));
    const verdict: Verdict = originQueries <= originCap * 0.75 ? 'Safe' : originQueries <= originCap ? 'Degraded' : 'Critical';
    const notes: string[] = [];
    if (!m.ttlJitter) {
      notes.push(`All ${AVALANCHE_KEYS.toLocaleString()} keys expire in the same 1 s bucket; singleflight alone still lets ${originQueries.toLocaleString()} origin queries (${perKeyQueries}/key across pods) hit the origin.`);
    } else {
      notes.push(`±20% jitter on a ${AVALANCHE_TTL_SEC} s TTL spreads expiry across ${jitterWindowSec} s (≈${keysPerWindow} keys/s peak).`);
    }
    if (m.negativeBloom) {
      notes.push('Negative caching / Bloom filters do not slow synchronized expiry of valid keys.');
    }
    const formula = `${keysPerWindow} expiring keys/s × ${perKeyQueries} origin ${perKeyQueries === 1 ? 'query' : 'queries'}/key = ${originQueries} req/s (ceiling ${originCap})`;
    return {
      originQueries,
      baselineQueries,
      amplificationLabel: `${effectiveRatio}× ceiling`,
      amplificationRatio: ratio,
      shardLoadPct: Math.min(999, Math.round(((keysPerWindow * concPerKey) / SHARD_CEILING_PER_WINDOW) * 100)),
      raceOutcome: leaseOn ? 'fresh' : m.writePolicy === 'delete-after-write' ? 'narrow-window' : 'stale',
      verdict,
      headline:
        verdict === 'Safe'
          ? `Avalanche broken: ${originQueries} req/s peak fits under the ${originCap} req/s ceiling.`
          : verdict === 'Degraded'
            ? `Tight headroom: ${originQueries} req/s peak approaches the ${originCap} req/s ceiling.`
            : `TTL avalanche: ${originQueries.toLocaleString()} req/s peak overwhelms the ${originCap} req/s origin ceiling.`,
      formula,
      notes,
      timeline: [
        { step: 'T0', actor: 'Batch job', action: `Warms ${AVALANCHE_KEYS.toLocaleString()} keys at once`, cacheState: m.ttlJitter ? 'TTL 240–360 s' : 'TTL 300 s (flat)' },
        { step: 'T1', actor: 'Clock', action: m.ttlJitter ? `~${keysPerWindow} keys/s expire gradually` : 'All 1,000 keys expire in one second', cacheState: m.ttlJitter ? 'partial miss' : 'mass miss' },
        { step: 'T2', actor: 'Origin DB', action: `Receives ${originQueries.toLocaleString()} req/s peak`, cacheState: originQueries > originCap ? 'saturated' : 'healthy' },
      ],
    };
  }

  if (scenario === 'cache-penetration') {
    const missingReqs = Math.round(concurrent * MISSING_SKU_SHARE);
    const baselineQueries = missingReqs;
    let originQueries = missingReqs;
    const notes: string[] = [];
    let formula = `${concurrent} reqs × 80% missing SKUs = ${missingReqs} origin queries`;
    if (m.negativeBloom) {
      const fpReqs = Math.max(1, Math.ceil(missingReqs * p));
      originQueries = m.singleflight ? Math.max(1, Math.ceil(fpReqs * 0.5)) : fpReqs;
      formula = `${missingReqs} missing × ${bloomFprPct}% Bloom FPR = ${fpReqs}${m.singleflight ? ` -> 50% coalesced = ${originQueries}` : ''}`;
      notes.push(`Bloom filter blocks ${Math.max(0, 100 - bloomFprPct).toFixed(1)}% of nonexistent-SKU lookups before hitting the origin.`);
    } else {
      notes.push('Unique bogus SKU IDs bypass singleflight and TTL jitter completely because every key is distinct and never cached.');
    }
    if (m.ttlJitter && !m.negativeBloom) {
      notes.push('TTL jitter only spreads existing keys; missing keys never hold a positive TTL.');
    }
    const ratio = Number((originQueries / Math.max(1, originCap)).toFixed(2));
    const verdict: Verdict = originQueries <= originCap * 0.5 ? 'Safe' : originQueries <= originCap ? 'Degraded' : 'Critical';
    return {
      originQueries,
      baselineQueries,
      amplificationLabel: `${Math.round((originQueries / Math.max(1, missingReqs)) * 100)}% pass-through`,
      amplificationRatio: ratio,
      shardLoadPct: Math.min(999, Math.round((concurrent / SHARD_CEILING_PER_WINDOW) * 100)),
      raceOutcome: leaseOn ? 'fresh' : m.writePolicy === 'delete-after-write' ? 'narrow-window' : 'stale',
      verdict,
      headline:
        verdict === 'Safe'
          ? `Penetration blocked: only ${originQueries} false-positive ${originQueries === 1 ? 'query reaches' : 'queries reach'} the origin.`
          : verdict === 'Degraded'
            ? `Partial protection: ${originQueries} missing-key queries still hit the origin.`
            : `Origin penetration: ${originQueries} nonexistent-SKU queries bypass cache every burst.`,
      formula,
      notes,
      timeline: [
        { step: 'T0', actor: 'Traffic', action: `${missingReqs} requests probe random missing SKUs`, cacheState: 'absent' },
        { step: 'T1', actor: m.negativeBloom ? 'Bloom / Negative cache' : 'L2 Cache', action: m.negativeBloom ? `Rejects ~${missingReqs - originQueries}; passes ${originQueries}` : `Misses all ${missingReqs} keys`, cacheState: m.negativeBloom ? 'filtered' : 'bypassed' },
        { step: 'T2', actor: 'Origin DB', action: `Executes ${originQueries} empty-result lookups`, cacheState: originQueries > originCap ? 'overloaded' : 'healthy' },
      ],
    };
  }

  if (scenario === 'hot-key') {
    const hotReqs = Math.round(concurrent * HOT_KEY_SHARE);
    const shardReqs = m.l1HotKey ? APP_PODS : hotReqs;
    const shardLoadPct = Math.round((shardReqs / SHARD_CEILING_PER_WINDOW) * 100);
    const baselineQueries = Math.max(0, hotReqs - SHARD_CEILING_PER_WINDOW);
    const originQueries = Math.max(0, shardReqs - SHARD_CEILING_PER_WINDOW);
    const verdict: Verdict = shardLoadPct <= 75 ? 'Safe' : shardLoadPct <= 100 ? 'Degraded' : 'Critical';
    const notes: string[] = [];
    if (m.singleflight && !m.l1HotKey) {
      notes.push('Singleflight collapses cache *misses*, not cache *hits*. The hot shard still serves every read hit.');
    }
    if (m.ttlJitter && !m.l1HotKey) {
      notes.push('TTL jitter cannot split a single key across shards.');
    }
    if (m.l1HotKey) {
      notes.push(`Local L1 near-cache (1–5 s TTL) serves reads in-process; L2 shard sees 1 refresh per pod (${APP_PODS} req/window). Trade-off: up to 5 s stale window across pods.`);
    }
    const formula = m.l1HotKey
      ? `10 pods × 1 L1 refresh = ${shardReqs} req on hot shard (${shardLoadPct}% of ${SHARD_CEILING_PER_WINDOW})`
      : `${concurrent} × 80% hot SKU = ${shardReqs} req on 1 shard (${shardLoadPct}% of ${SHARD_CEILING_PER_WINDOW}); overflow ${originQueries} hits origin`;
    return {
      originQueries,
      baselineQueries,
      amplificationLabel: `${shardLoadPct}% shard`,
      amplificationRatio: shardLoadPct / 100,
      shardLoadPct,
      raceOutcome: leaseOn ? 'fresh' : m.writePolicy === 'delete-after-write' ? 'narrow-window' : 'stale',
      verdict,
      headline:
        verdict === 'Safe'
          ? `Hot shard protected: ${shardReqs} req/window (${shardLoadPct}% load), zero timeout fallbacks.`
          : verdict === 'Degraded'
            ? `Shard near ceiling: ${shardReqs} req/window (${shardLoadPct}% load).`
            : `Single shard saturated at ${shardLoadPct}% (${shardReqs}/${SHARD_CEILING_PER_WINDOW}); ${originQueries} overflow requests fall back to origin.`,
      formula,
      notes,
      timeline: [
        { step: 'T0', actor: 'Traffic spike', action: `${hotReqs} reads target sku:drop-001`, cacheState: 'hot key' },
        { step: 'T1', actor: m.l1HotKey ? 'L1 Near-Cache' : 'L2 Hash Ring', action: m.l1HotKey ? `Absorbs ${hotReqs - APP_PODS} hits locally in RAM` : 'Consistent hash routes all traffic to 1 shard', cacheState: m.l1HotKey ? 'distributed' : 'skewed' },
        { step: 'T2', actor: 'Hot Shard / Origin', action: originQueries > 0 ? `Drops/timeouts send ${originQueries} fallback queries to DB` : `Serves ${shardReqs} req within ceiling`, cacheState: originQueries > 0 ? 'saturated' : 'healthy' },
      ],
    };
  }

  // write-race scenario
  const raceOutcome: RaceOutcome =
    m.writePolicy === 'lease-versioned'
      ? 'fresh'
      : m.writePolicy === 'delete-after-write'
        ? 'narrow-window'
        : 'stale';
  const verdict: Verdict = raceOutcome === 'fresh' ? 'Safe' : raceOutcome === 'narrow-window' ? 'Degraded' : 'Critical';
  const baselineQueries = 2;
  const originQueries = raceOutcome === 'fresh' ? 3 : 2;
  const notes: string[] = [];
  if (m.singleflight) {
    notes.push('In-process singleflight cannot stop a race when Reader A and Writer B land on different pods.');
  }
  if (m.writePolicy === 'update-after-write') {
    notes.push('Write-vs-write reordering leaves v1 cached until TTL expiry even after DB committed v2.');
  } else if (m.writePolicy === 'delete-after-write') {
    notes.push('Delete-after-write eliminates write-vs-write overwrite, yet a slow Reader A that missed before the write can still populate stale v1.');
  } else {
    notes.push('Lease token or monotonic version check rejects Reader A’s stale SET; next read loads v2 cleanly (+1 origin fetch).');
  }
  const timeline: TimelineRow[] =
    m.writePolicy === 'update-after-write'
      ? [
          { step: 'T1', actor: 'Writer A (pod 1)', action: 'Commits DB = v1 (network pause before cache SET)', cacheState: 'v0' },
          { step: 'T2', actor: 'Writer B (pod 2)', action: 'Commits DB = v2 and sets cache = v2', cacheState: 'v2' },
          { step: 'T3', actor: 'Writer A (pod 1)', action: 'Resumes and overwrites cache = v1', cacheState: 'STALE (v1)' },
        ]
      : m.writePolicy === 'delete-after-write'
        ? [
            { step: 'T1', actor: 'Reader A (pod 1)', action: 'Cache miss; reads DB = v1 (slow serialization)', cacheState: 'miss' },
            { step: 'T2', actor: 'Writer B (pod 2)', action: 'Commits DB = v2 and executes DEL key', cacheState: 'deleted' },
            { step: 'T3', actor: 'Reader A (pod 1)', action: 'Writes stale v1 into empty cache', cacheState: 'STALE (v1)' },
          ]
        : [
            { step: 'T1', actor: 'Reader A (pod 1)', action: 'Miss gets lease L1; reads DB = v1', cacheState: 'lease L1' },
            { step: 'T2', actor: 'Writer B (pod 2)', action: 'Commits DB = v2, DEL key (invalidates L1)', cacheState: 'L1 invalidated' },
            { step: 'T3', actor: 'Reader A (pod 1)', action: 'SET with L1 rejected by cache', cacheState: 'empty' },
            { step: 'T4', actor: 'Reader C (pod 3)', action: 'Miss gets L2, reads DB = v2, sets cache = v2', cacheState: 'FRESH (v2)' },
          ];
  return {
    originQueries,
    baselineQueries,
    amplificationLabel: raceOutcome === 'fresh' ? 'Fresh (v2)' : raceOutcome === 'narrow-window' ? 'Race open' : 'Stale (v1)',
    amplificationRatio: 1,
    shardLoadPct: Math.min(100, Math.round((3 / SHARD_CEILING_PER_WINDOW) * 100)),
    raceOutcome,
    verdict,
    headline:
      raceOutcome === 'fresh'
        ? 'Race closed: stale SET rejected by lease/version check; cache converges to v2.'
        : raceOutcome === 'narrow-window'
          ? 'Narrow race window remains: delete-after-write avoids write-vs-write overwrite but allows slow read-miss to write v1.'
          : 'Stale cache persisted: out-of-order update-after-write overwrites v2 with v1 until TTL expiry.',
    formula:
      raceOutcome === 'fresh'
        ? '1 rejected stale SET + 1 fresh refill => converged to DB v2'
        : 'DB holds v2, cache holds v1 until TTL expires (or next invalidation)',
    notes,
    timeline,
  };
}

const STYLES: Record<string, CSSProperties> = {
  root: {
    margin: '1.5rem 0',
    padding: '20px',
    borderRadius: 'var(--sp-radius-lg)',
    border: '1px solid var(--sp-border)',
    background: 'var(--sp-surface)',
    boxShadow: 'var(--sp-shadow-sm)',
    color: 'var(--sp-ink)',
  },
  header: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: '8px 16px',
    marginBottom: '14px',
  },
  title: {
    margin: 0,
    fontSize: '1.05rem',
    fontWeight: 700,
    letterSpacing: '-0.01em',
  },
  resetBtn: {
    padding: '5px 12px',
    borderRadius: 'var(--sp-radius-sm)',
    border: '1px solid var(--sp-border-strong)',
    background: 'var(--sp-surface-subtle)',
    color: 'var(--sp-ink)',
    fontSize: '0.8rem',
    fontWeight: 600,
  },
  label: {
    display: 'block',
    margin: '0 0 8px',
    fontFamily: 'var(--sp-font-mono)',
    fontSize: '0.72rem',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: 'var(--sp-ink-secondary)',
  },
  scenarioRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    marginBottom: '16px',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: '16px',
    marginBottom: '16px',
  },
  panel: {
    padding: '14px',
    borderRadius: 'var(--sp-radius-md)',
    border: '1px solid var(--sp-border)',
    background: 'var(--sp-surface-subtle)',
  },
  checkRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '8px',
    padding: '6px 0',
    fontSize: '0.88rem',
    cursor: 'pointer',
  },
  fieldRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    marginBottom: '10px',
  },
  input: {
    width: '100%',
    maxWidth: '180px',
    padding: '6px 10px',
    borderRadius: 'var(--sp-radius-sm)',
    border: '1px solid var(--sp-border-strong)',
    background: 'var(--sp-surface)',
    color: 'var(--sp-ink)',
    fontFamily: 'var(--sp-font-mono)',
    fontSize: '0.86rem',
  },
  metricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '10px',
    marginBottom: '14px',
  },
  metricCard: {
    padding: '12px',
    borderRadius: 'var(--sp-radius-sm)',
    border: '1px solid var(--sp-border)',
    background: 'var(--sp-surface)',
  },
  metricKicker: {
    fontFamily: 'var(--sp-font-mono)',
    fontSize: '0.68rem',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--sp-ink-secondary)',
    marginBottom: '4px',
  },
  metricValue: {
    fontFamily: 'var(--sp-font-mono)',
    fontSize: '1.15rem',
    fontWeight: 700,
    color: 'var(--sp-ink)',
  },
  tableWrap: {
    overflowX: 'auto',
    border: '1px solid var(--sp-border)',
    borderRadius: 'var(--sp-radius-sm)',
    background: 'var(--sp-surface)',
    marginTop: '12px',
  },
  table: {
    display: 'table',
    width: '100%',
    minWidth: '520px',
    borderCollapse: 'collapse',
    fontSize: '0.84rem',
    margin: 0,
  },
  th: {
    textAlign: 'left',
    padding: '8px 12px',
    background: 'var(--sp-surface-subtle)',
    color: 'var(--sp-ink-secondary)',
    fontFamily: 'var(--sp-font-mono)',
    fontSize: '0.72rem',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    borderBottom: '1px solid var(--sp-border)',
  },
  td: {
    padding: '8px 12px',
    borderTop: '1px solid var(--sp-border)',
    verticalAlign: 'top',
    color: 'var(--sp-ink)',
  },
};

const DEFAULT_MITIGATIONS: Mitigations = {
  singleflight: false,
  ttlJitter: false,
  negativeBloom: false,
  l1HotKey: false,
  writePolicy: 'update-after-write',
};

export default function CacheFailureLab() {
  const idPrefix = useId();
  const titleId = `${idPrefix}-title`;
  const writePolicyName = `${idPrefix}-write-policy`;
  const concurrentId = `${idPrefix}-concurrent`;
  const originCapId = `${idPrefix}-origin-cap`;
  const bloomFprId = `${idPrefix}-bloom-fpr`;

  const [scenario, setScenario] = useState<ScenarioId>('thundering-herd');
  const [mitigations, setMitigations] = useState<Mitigations>(DEFAULT_MITIGATIONS);

  const [concurrentDraft, setConcurrentDraft] = useState('500');
  const [concurrentVal, setConcurrentVal] = useState(500);
  const [originCapDraft, setOriginCapDraft] = useState('50');
  const [originCapVal, setOriginCapVal] = useState(50);
  const [bloomFprDraft, setBloomFprDraft] = useState('1');
  const [bloomFprVal, setBloomFprVal] = useState(1);

  const summaryRef = useRef<HTMLDivElement>(null);

  const concurrentCheck = parseClamped(concurrentDraft, 10, 5000);
  const originCapCheck = parseClamped(originCapDraft, 1, 500);
  const bloomFprCheck = parseClamped(bloomFprDraft, 0.1, 10);

  const activeScenario = useMemo(
    () => SCENARIOS.find((s) => s.id === scenario) ?? SCENARIOS[0],
    [scenario],
  );

  const result = useMemo(
    () => simulate(scenario, mitigations, concurrentVal, originCapVal, bloomFprVal),
    [scenario, mitigations, concurrentVal, originCapVal, bloomFprVal],
  );

  function toggleFlag(key: 'singleflight' | 'ttlJitter' | 'negativeBloom' | 'l1HotKey') {
    setMitigations((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function handleReset() {
    setScenario('thundering-herd');
    setMitigations(DEFAULT_MITIGATIONS);
    setConcurrentDraft('500');
    setConcurrentVal(500);
    setOriginCapDraft('50');
    setOriginCapVal(50);
    setBloomFprDraft('1');
    setBloomFprVal(1);
    summaryRef.current?.focus();
  }

  const verdictStyle: CSSProperties =
    result.verdict === 'Safe'
      ? {
          borderColor: 'var(--sp-status-healthy)',
          background: 'var(--sp-status-healthy-soft)',
          color: 'var(--sp-diff-add-ink)',
        }
      : result.verdict === 'Degraded'
        ? {
            borderColor: 'var(--sp-status-degraded)',
            background: 'var(--sp-status-degraded-soft)',
            color: 'var(--sp-ink)',
          }
        : {
            borderColor: 'var(--sp-status-failed)',
            background: 'var(--sp-status-failed-soft)',
            color: 'var(--sp-diff-rm-ink)',
          };

  const raceLabel =
    result.raceOutcome === 'fresh'
      ? 'Fresh (v2)'
      : result.raceOutcome === 'narrow-window'
        ? 'Race window open'
        : 'Stale (v1)';

  return (
    <section
      data-sp-cache-failure-lab=""
      data-sp-scenario={scenario}
      data-sp-verdict={result.verdict.toLowerCase()}
      data-sp-race={result.raceOutcome}
      aria-labelledby={titleId}
      style={STYLES.root}
    >
      <div style={STYLES.header}>
        <div>
          <h3 id={titleId} style={STYLES.title}>
            Cache Failure Mode &amp; Mitigation Simulator
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--sp-ink-secondary)' }}>
            Offline deterministic model. Toggle scenarios, mitigations, and write ordering to inspect origin amplification and stale-race risk.
          </p>
        </div>
        <button type="button" data-sp-reset="" onClick={handleReset} style={STYLES.resetBtn}>
          Reset defaults
        </button>
      </div>

      <span style={STYLES.label}>1. Failure scenario</span>
      <div role="group" aria-label="Failure scenarios" style={STYLES.scenarioRow}>
        {SCENARIOS.map((s) => {
          const active = s.id === scenario;
          return (
            <button
              key={s.id}
              type="button"
              data-sp-scenario-btn={s.id}
              aria-pressed={active}
              onClick={() => setScenario(s.id)}
              style={{
                padding: '7px 12px',
                borderRadius: 'var(--sp-radius-sm)',
                border: active ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border-strong)',
                background: active ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
                color: active ? 'var(--sp-accent)' : 'var(--sp-ink)',
                fontSize: '0.82rem',
                fontWeight: active ? 700 : 500,
              }}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      <div style={STYLES.grid}>
        <fieldset style={{ ...STYLES.panel, margin: 0 }}>
          <legend style={STYLES.label}>2. Runtime mitigations</legend>
          <label style={STYLES.checkRow}>
            <input
              type="checkbox"
              data-sp-mitigation="singleflight"
              checked={mitigations.singleflight}
              onChange={() => toggleFlag('singleflight')}
              style={{ marginTop: '3px', accentColor: 'var(--sp-accent)' }}
            />
            <span>
              <strong>Request coalescing / singleflight</strong>
              <br />
              <span style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)' }}>
                Deduplicates concurrent in-flight misses per app pod.
              </span>
            </span>
          </label>
          <label style={STYLES.checkRow}>
            <input
              type="checkbox"
              data-sp-mitigation="ttl-jitter"
              checked={mitigations.ttlJitter}
              onChange={() => toggleFlag('ttlJitter')}
              style={{ marginTop: '3px', accentColor: 'var(--sp-accent)' }}
            />
            <span>
              <strong>TTL jitter (±20%)</strong>
              <br />
              <span style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)' }}>
                Spreads synchronized expiries across a 120 s window for 300 s TTLs.
              </span>
            </span>
          </label>
          <label style={STYLES.checkRow}>
            <input
              type="checkbox"
              data-sp-mitigation="negative-bloom"
              checked={mitigations.negativeBloom}
              onChange={() => toggleFlag('negativeBloom')}
              style={{ marginTop: '3px', accentColor: 'var(--sp-accent)' }}
            />
            <span>
              <strong>Negative caching / Bloom filter</strong>
              <br />
              <span style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)' }}>
                Rejects nonexistent keys before hitting the origin store.
              </span>
            </span>
          </label>
          <label style={STYLES.checkRow}>
            <input
              type="checkbox"
              data-sp-mitigation="l1-hot-key"
              checked={mitigations.l1HotKey}
              onChange={() => toggleFlag('l1HotKey')}
              style={{ marginTop: '3px', accentColor: 'var(--sp-accent)' }}
            />
            <span>
              <strong>Local L1 hot-key near-cache (1–5 s)</strong>
              <br />
              <span style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)' }}>
                Serves hot reads in-process; L2 shard sees 1 refresh per pod.
              </span>
            </span>
          </label>
        </fieldset>

        <fieldset style={{ ...STYLES.panel, margin: 0 }}>
          <legend style={STYLES.label}>3. Write &amp; invalidation ordering</legend>
          {WRITE_POLICIES.map((wp) => (
            <label key={wp.value} style={STYLES.checkRow}>
              <input
                type="radio"
                name={writePolicyName}
                data-sp-write-policy={wp.value}
                checked={mitigations.writePolicy === wp.value}
                onChange={() => setMitigations((prev) => ({ ...prev, writePolicy: wp.value }))}
                style={{ marginTop: '3px', accentColor: 'var(--sp-accent)' }}
              />
              <span>
                <strong>{wp.label}</strong>
                <br />
                <span style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)' }}>
                  {wp.hint}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        <div style={STYLES.panel}>
          <span style={STYLES.label}>4. Burst parameters</span>
          <div style={STYLES.fieldRow}>
            <label htmlFor={concurrentId} style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              Concurrent requests (10–5,000)
            </label>
            <input
              id={concurrentId}
              type="text"
              inputMode="numeric"
              data-sp-input="concurrent"
              value={concurrentDraft}
              onChange={(e) => {
                const next = e.target.value;
                setConcurrentDraft(next);
                const parsed = parseClamped(next, 10, 5000);
                if (parsed.value !== null) setConcurrentVal(Math.round(parsed.value));
              }}
              style={STYLES.input}
            />
            {concurrentCheck.error && (
              <span style={{ fontSize: '0.76rem', color: 'var(--sp-diff-rm-ink)' }}>
                {concurrentCheck.error} Using last valid: {concurrentVal}.
              </span>
            )}
          </div>

          <div style={STYLES.fieldRow}>
            <label htmlFor={originCapId} style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              Origin safe ceiling (1–500 req/window)
            </label>
            <input
              id={originCapId}
              type="text"
              inputMode="numeric"
              data-sp-input="origin-cap"
              value={originCapDraft}
              onChange={(e) => {
                const next = e.target.value;
                setOriginCapDraft(next);
                const parsed = parseClamped(next, 1, 500);
                if (parsed.value !== null) setOriginCapVal(Math.round(parsed.value));
              }}
              style={STYLES.input}
            />
            {originCapCheck.error && (
              <span style={{ fontSize: '0.76rem', color: 'var(--sp-diff-rm-ink)' }}>
                {originCapCheck.error} Using last valid: {originCapVal}.
              </span>
            )}
          </div>

          <div style={{ ...STYLES.fieldRow, marginBottom: 0 }}>
            <label htmlFor={bloomFprId} style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              Bloom filter FPR % (0.1–10)
            </label>
            <input
              id={bloomFprId}
              type="text"
              inputMode="decimal"
              data-sp-input="bloom-fpr"
              value={bloomFprDraft}
              onChange={(e) => {
                const next = e.target.value;
                setBloomFprDraft(next);
                const parsed = parseClamped(next, 0.1, 10);
                if (parsed.value !== null) setBloomFprVal(parsed.value);
              }}
              style={STYLES.input}
            />
            {bloomFprCheck.error && (
              <span style={{ fontSize: '0.76rem', color: 'var(--sp-diff-rm-ink)' }}>
                {bloomFprCheck.error} Using last valid: {bloomFprVal}%.
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        ref={summaryRef}
        tabIndex={-1}
        data-sp-cfl-summary=""
        aria-live="polite"
        style={{
          padding: '14px 16px',
          borderRadius: 'var(--sp-radius-md)',
          border: '1px solid var(--sp-border-strong)',
          background: 'var(--sp-surface)',
          marginBottom: '14px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', marginBottom: '6px' }}>
          <span
            data-sp-cfl-verdict=""
            style={{
              display: 'inline-block',
              padding: '2px 10px',
              borderRadius: '999px',
              border: '1px solid',
              fontFamily: 'var(--sp-font-mono)',
              fontSize: '0.74rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              ...verdictStyle,
            }}
          >
            Verdict: {result.verdict}
          </span>
          <strong style={{ fontSize: '0.94rem' }}>{activeScenario.shortTitle}</strong>
        </div>
        <p style={{ margin: '0 0 6px', fontSize: '0.9rem' }}>{result.headline}</p>
        <p style={{ margin: 0, fontFamily: 'var(--sp-font-mono)', fontSize: '0.78rem', color: 'var(--sp-ink-secondary)' }}>
          Formula: {result.formula}
        </p>
      </div>

      <div style={STYLES.metricsGrid}>
        <div style={STYLES.metricCard}>
          <div style={STYLES.metricKicker}>Origin queries</div>
          <div style={STYLES.metricValue} data-sp-metric="origin-queries">
            {result.originQueries.toLocaleString()}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
            Baseline: {result.baselineQueries.toLocaleString()}
          </div>
        </div>
        <div style={STYLES.metricCard}>
          <div style={STYLES.metricKicker}>Amplification / Load</div>
          <div style={STYLES.metricValue} data-sp-metric="amplification">
            {result.amplificationLabel}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
            Origin ceiling: {originCapVal}/window
          </div>
        </div>
        <div style={STYLES.metricCard}>
          <div style={STYLES.metricKicker}>Hot-shard load</div>
          <div style={STYLES.metricValue} data-sp-metric="shard-load">
            {result.shardLoadPct}%
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
            Shard cap: {SHARD_CEILING_PER_WINDOW}/window
          </div>
        </div>
        <div style={STYLES.metricCard}>
          <div style={STYLES.metricKicker}>Race outcome</div>
          <div style={STYLES.metricValue} data-sp-metric="race-outcome">
            {raceLabel}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
            Policy: {mitigations.writePolicy}
          </div>
        </div>
      </div>

      {result.notes.length > 0 && (
        <ul style={{ margin: '0 0 12px', paddingLeft: '1.25rem', fontSize: '0.84rem', color: 'var(--sp-ink-secondary)' }}>
          {result.notes.map((n, i) => (
            <li key={i} style={{ marginBottom: '4px' }}>
              {n}
            </li>
          ))}
        </ul>
      )}

      <div
        role="region"
        tabIndex={0}
        aria-label="Event sequence timeline for selected cache scenario"
        style={STYLES.tableWrap}
      >
        <table style={STYLES.table}>
          <thead>
            <tr>
              <th scope="col" style={STYLES.th}>Step</th>
              <th scope="col" style={STYLES.th}>Actor</th>
              <th scope="col" style={STYLES.th}>Action</th>
              <th scope="col" style={STYLES.th}>Cache state</th>
            </tr>
          </thead>
          <tbody>
            {result.timeline.map((row) => (
              <tr key={row.step}>
                <td style={{ ...STYLES.td, fontFamily: 'var(--sp-font-mono)', fontWeight: 600 }}>{row.step}</td>
                <td style={STYLES.td}>{row.actor}</td>
                <td style={STYLES.td}>{row.action}</td>
                <td style={{ ...STYLES.td, fontFamily: 'var(--sp-font-mono)', fontSize: '0.8rem' }}>{row.cacheState}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details style={{ marginTop: '12px', fontSize: '0.8rem', color: 'var(--sp-ink-secondary)' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--sp-ink)' }}>
          Model assumptions &amp; scope
        </summary>
        <ul style={{ margin: '8px 0 0', paddingLeft: '1.25rem' }}>
          {activeScenario.assumptions.map((a, i) => (
            <li key={i} style={{ marginBottom: '3px' }}>
              {a}
            </li>
          ))}
          <li>
            Values are illustrative deterministic calculations for comparing failure mechanisms—not production benchmarks or vendor latency guarantees.
          </li>
        </ul>
      </details>
    </section>
  );
}
