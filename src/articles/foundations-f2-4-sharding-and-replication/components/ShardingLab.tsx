import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';

type LabTab = 'ring' | 'quorum';
type RingAction = 'baseline' | 'add' | 'remove';

const SAMPLE_KEY_COUNT = 1200;
const RING_SIZE = 2 ** 32;
const MIN_SHARDS = 3;
const MAX_SHARDS = 8;
const MIN_VNODES = 1;
const MAX_VNODES = 8;
const MIN_N = 3;
const MAX_N = 7;

// Visually distinct accent hues tuned to stay legible alongside var(--sp-ink) labels.
const SHARD_COLORS = [
  '#2563EB', // blue
  '#059669', // emerald
  '#D97706', // amber
  '#7C3AED', // violet
  '#DC2626', // red
  '#0891B2', // cyan
  '#DB2777', // pink
  '#4F46E5', // indigo
  '#4D7C0F', // dark lime (>= 3:1 non-text contrast in light mode)
];

// Deterministic FNV-1a 32-bit hash (offline, zero dependencies, reproducible across runs).
function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

const SAMPLE_KEYS: { key: string; hash: number }[] = Array.from({ length: SAMPLE_KEY_COUNT }, (_, i) => {
  const key = `order:${String(i).padStart(4, '0')}`;
  return { key, hash: fnv1a32(key) };
});

interface RingPoint {
  token: number;
  shardIndex: number;
  vnodeIndex: number;
}

function buildRing(shardCount: number, vnodesPerShard: number): RingPoint[] {
  const points: RingPoint[] = [];
  for (let s = 0; s < shardCount; s += 1) {
    for (let v = 0; v < vnodesPerShard; v += 1) {
      points.push({
        token: fnv1a32(`shard-${s}#vnode-${v}`),
        shardIndex: s,
        vnodeIndex: v,
      });
    }
  }
  points.sort((a, b) => a.token - b.token || a.shardIndex - b.shardIndex || a.vnodeIndex - b.vnodeIndex);
  return points;
}

function lookupRing(ring: RingPoint[], hash: number): number {
  let lo = 0;
  let hi = ring.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (ring[mid].token < hash) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return lo < ring.length ? ring[lo].shardIndex : ring[0].shardIndex;
}

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function pct(count: number, total: number): string {
  return `${((count / total) * 100).toFixed(1)}%`;
}

// ---- Shared inline styles using --sp-* tokens ----
const labBoxStyle: CSSProperties = {
  margin: '1.5rem 0',
  padding: '20px',
  borderRadius: 'var(--sp-radius-lg)',
  border: '1px solid var(--sp-border-strong)',
  background: 'var(--sp-surface)',
  color: 'var(--sp-ink)',
  boxShadow: 'var(--sp-shadow-sm)',
};

const tablistStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '6px',
  borderBottom: '1px solid var(--sp-border)',
  paddingBottom: '10px',
  marginBottom: '16px',
};

const pillBtnBase: CSSProperties = {
  padding: '7px 14px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border-strong)',
  background: 'var(--sp-surface-subtle)',
  color: 'var(--sp-ink)',
  fontSize: '0.88rem',
  fontWeight: 600,
  cursor: 'pointer',
};

const controlGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: '14px',
  marginBottom: '16px',
};

const fieldStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '6px',
  padding: '12px',
  borderRadius: 'var(--sp-radius-md)',
  border: '1px solid var(--sp-border)',
  background: 'var(--sp-surface-subtle)',
};

const inputRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
};

const numInputStyle: CSSProperties = {
  width: '68px',
  padding: '5px 8px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border-strong)',
  background: 'var(--sp-surface)',
  color: 'var(--sp-ink)',
  fontFamily: 'var(--sp-font-mono)',
  fontSize: '0.9rem',
};

const metricGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
  gap: '12px',
  marginBlock: '14px',
};

const metricCardStyle: CSSProperties = {
  padding: '12px 14px',
  borderRadius: 'var(--sp-radius-md)',
  border: '1px solid var(--sp-border)',
  background: 'var(--sp-surface-subtle)',
};

const metricLabelStyle: CSSProperties = {
  fontFamily: 'var(--sp-font-mono)',
  fontSize: '0.72rem',
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: 'var(--sp-ink-secondary)',
  marginBottom: '4px',
};

const metricValStyle: CSSProperties = {
  fontFamily: 'var(--sp-font-mono)',
  fontSize: '1.25rem',
  fontWeight: 700,
  color: 'var(--sp-ink)',
};

const scrollRegionStyle: CSSProperties = {
  overflowX: 'auto',
  border: '1px solid var(--sp-border)',
  borderRadius: 'var(--sp-radius-md)',
  marginTop: '12px',
  background: 'var(--sp-surface)',
};

const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: '0.86rem',
  color: 'var(--sp-ink)',
  margin: 0,
  display: 'table',
};

const thStyle: CSSProperties = {
  textAlign: 'left',
  padding: '8px 12px',
  background: 'var(--sp-surface-subtle)',
  borderBottom: '1px solid var(--sp-border)',
  fontSize: '0.76rem',
  fontWeight: 700,
  color: 'var(--sp-ink-secondary)',
};

const tdStyle: CSSProperties = {
  padding: '8px 12px',
  borderTop: '1px solid var(--sp-border)',
  fontFamily: 'var(--sp-font-mono)',
  fontSize: '0.83rem',
  color: 'var(--sp-ink)',
};

const liveBoxStyle: CSSProperties = {
  marginTop: '14px',
  padding: '12px 14px',
  borderRadius: 'var(--sp-radius-md)',
  border: '1px solid var(--sp-accent-border)',
  background: 'var(--sp-accent-soft)',
  color: 'var(--sp-ink)',
  fontSize: '0.9rem',
  lineHeight: 1.5,
};

const noteStyle: CSSProperties = {
  marginTop: '14px',
  paddingTop: '10px',
  borderTop: '1px solid var(--sp-border)',
  fontSize: '0.8rem',
  color: 'var(--sp-ink-secondary)',
  lineHeight: 1.5,
};

interface QuorumPreset {
  id: string;
  label: string;
  n: number;
  w: number;
  r: number;
}

const QUORUM_PRESETS: QuorumPreset[] = [
  { id: 'balanced', label: 'Balanced (3/2/2)', n: 3, w: 2, r: 2 },
  { id: 'fast-read', label: 'Fast read (3/3/1)', n: 3, w: 3, r: 1 },
  { id: 'fast-write', label: 'Fast write (3/1/3)', n: 3, w: 1, r: 3 },
  { id: 'tolerate-2', label: 'Tolerate 2 (5/3/3)', n: 5, w: 3, r: 3 },
  { id: 'unsafe', label: 'No overlap (3/1/1)', n: 3, w: 1, r: 1 },
];

export default function ShardingLab() {
  const uid = useId();
  const titleId = `${uid}-title`;
  const ringTabId = `${uid}-tab-ring`;
  const quorumTabId = `${uid}-tab-quorum`;
  const ringPanelId = `${uid}-panel-ring`;
  const quorumPanelId = `${uid}-panel-quorum`;
  const ringShardsInputId = `${uid}-ring-shards`;
  const ringVnodesInputId = `${uid}-ring-vnodes`;
  const quorumNInputId = `${uid}-quorum-n`;
  const quorumWInputId = `${uid}-quorum-w`;
  const quorumRInputId = `${uid}-quorum-r`;

  const [activeTab, setActiveTab] = useState<LabTab>('ring');
  const ringTabRef = useRef<HTMLButtonElement | null>(null);
  const quorumTabRef = useRef<HTMLButtonElement | null>(null);

  // ---- Tab 1 state: Consistent Hashing Ring ----
  const [baseShards, setBaseShards] = useState<number>(4);
  const [shardsDraft, setShardsDraft] = useState<string>('4');
  const [vnodes, setVnodes] = useState<number>(4);
  const [vnodesDraft, setVnodesDraft] = useState<string>('4');
  const [ringAction, setRingAction] = useState<RingAction>('add');

  // ---- Tab 2 state: Replication Quorum ----
  const [nVal, setNVal] = useState<number>(3);
  const [nDraft, setNDraft] = useState<string>('3');
  const [wVal, setWVal] = useState<number>(2);
  const [wDraft, setWDraft] = useState<string>('2');
  const [rVal, setRVal] = useState<number>(2);
  const [rDraft, setRDraft] = useState<string>('2');
  // Indices of offline nodes (0 = Leader in single-leader comparison).
  const [downNodes, setDownNodes] = useState<number[]>([]);

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: LabTab | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      next = activeTab === 'ring' ? 'quorum' : 'ring';
    } else if (event.key === 'Home') {
      next = 'ring';
    } else if (event.key === 'End') {
      next = 'quorum';
    }
    if (!next) return;
    event.preventDefault();
    setActiveTab(next);
    if (next === 'ring') ringTabRef.current?.focus();
    else quorumTabRef.current?.focus();
  }

  // ---- Tab 1 derived calculations ----
  const ringStats = useMemo(() => {
    const activeShards =
      ringAction === 'add' ? baseShards + 1 : ringAction === 'remove' ? baseShards - 1 : baseShards;

    const baseRing = buildRing(baseShards, vnodes);
    const activeRing = buildRing(activeShards, vnodes);

    let ringMoved = 0;
    let moduloMoved = 0;
    const activeCounts = new Array<number>(activeShards).fill(0);
    const baseCounts = new Array<number>(baseShards).fill(0);

    for (let i = 0; i < SAMPLE_KEYS.length; i += 1) {
      const h = SAMPLE_KEYS[i].hash;
      const bRingShard = lookupRing(baseRing, h);
      const aRingShard = lookupRing(activeRing, h);
      baseCounts[bRingShard] += 1;
      activeCounts[aRingShard] += 1;
      if (bRingShard !== aRingShard) ringMoved += 1;

      const bMod = h % baseShards;
      const aMod = h % activeShards;
      if (bMod !== aMod) moduloMoved += 1;
    }

    const ideal = SAMPLE_KEY_COUNT / activeShards;
    const minKeys = Math.min(...activeCounts);
    const maxKeys = Math.max(...activeCounts);
    const skewRatio = ideal > 0 ? maxKeys / ideal : 1;

    const theoreticalPct =
      ringAction === 'add'
        ? (1 / activeShards) * 100
        : ringAction === 'remove'
          ? (1 / baseShards) * 100
          : 0;

    return {
      activeShards,
      baseRing,
      activeRing,
      ringMoved,
      moduloMoved,
      activeCounts,
      baseCounts,
      ideal,
      minKeys,
      maxKeys,
      skewRatio,
      theoreticalPct,
    };
  }, [baseShards, vnodes, ringAction]);

  // ---- Tab 2 derived calculations ----
  const quorumStats = useMemo(() => {
    const validDown = downNodes.filter((idx) => idx >= 0 && idx < nVal);
    const downSet = new Set(validDown);
    const healthyIndices: number[] = [];
    for (let i = 0; i < nVal; i += 1) {
      if (!downSet.has(i)) healthyIndices.push(i);
    }
    const healthyCount = healthyIndices.length;
    const leaderDown = downSet.has(0);

    const overlapCount = Math.max(0, rVal + wVal - nVal);
    const hasOverlap = rVal + wVal > nVal;
    const writesAvailable = healthyCount >= wVal;
    const readsAvailable = healthyCount >= rVal;
    const writeFaultTolerance = nVal - wVal;
    const readFaultTolerance = nVal - rVal;

    // Pick first W healthy nodes for illustrative write quorum, last R healthy nodes for read quorum.
    const writeSet = new Set(writesAvailable ? healthyIndices.slice(0, wVal) : []);
    const readSet = new Set(readsAvailable ? healthyIndices.slice(healthyCount - rVal) : []);

    let rywRisk: 'low' | 'moderate' | 'high' = 'high';
    let rywLabel = 'High stale-read risk';
    let rywDetail = `R + W = ${rVal + wVal} ≤ N (${nVal}): a read quorum can miss the latest acknowledged write completely.`;
    if (hasOverlap) {
      if (wVal === nVal || rVal === nVal) {
        rywRisk = 'low';
        rywLabel = 'Strong single-axis coverage';
        rywDetail = `Every ${wVal === nVal ? 'write hits all N replicas' : 'read checks all N replicas'}; overlap is guaranteed (${overlapCount} node${overlapCount === 1 ? '' : 's'}), at the cost of zero ${wVal === nVal ? 'write' : 'read'} outage tolerance.`;
      } else {
        rywRisk = 'moderate';
        rywLabel = 'Overlap met (watch edge cases)';
        rywDetail = `R + W = ${rVal + wVal} > N (${nVal}) guarantees at least ${overlapCount} overlapping healthy replica${overlapCount === 1 ? '' : 's'}, assuming no sloppy quorums, clock skew, or concurrent-write LWW loss.`;
      }
    }

    const singleLeaderWriteStatus = leaderDown
      ? 'Blocked until failover (60–120 s RDS Multi-AZ instance; <35 s DB cluster)'
      : healthyCount >= wVal
        ? wVal === 1
          ? 'Writable (async; recent commits at risk on leader crash)'
          : wVal === nVal
            ? 'Writable (full sync; blocks on any follower outage)'
            : `Writable (semi-sync; waits for ${wVal - 1} follower${wVal - 1 === 1 ? '' : 's'})`
        : `Blocked (need ${wVal} healthy nodes, only ${healthyCount} up)`;

    return {
      downSet,
      healthyCount,
      leaderDown,
      overlapCount,
      hasOverlap,
      writesAvailable,
      readsAvailable,
      writeFaultTolerance,
      readFaultTolerance,
      writeSet,
      readSet,
      rywRisk,
      rywLabel,
      rywDetail,
      singleLeaderWriteStatus,
    };
  }, [nVal, wVal, rVal, downNodes]);

  function applyBaseShards(next: number) {
    const clamped = Math.min(MAX_SHARDS, Math.max(MIN_SHARDS, next));
    setBaseShards(clamped);
    setShardsDraft(String(clamped));
  }

  function applyVnodes(next: number) {
    const clamped = Math.min(MAX_VNODES, Math.max(MIN_VNODES, next));
    setVnodes(clamped);
    setVnodesDraft(String(clamped));
  }

  function applyN(next: number) {
    const clamped = Math.min(MAX_N, Math.max(MIN_N, next));
    setNVal(clamped);
    setNDraft(String(clamped));
    if (wVal > clamped) {
      setWVal(clamped);
      setWDraft(String(clamped));
    }
    if (rVal > clamped) {
      setRVal(clamped);
      setRDraft(String(clamped));
    }
    setDownNodes((prev) => prev.filter((idx) => idx < clamped));
  }

  function applyW(next: number) {
    const clamped = Math.min(nVal, Math.max(1, next));
    setWVal(clamped);
    setWDraft(String(clamped));
  }

  function applyR(next: number) {
    const clamped = Math.min(nVal, Math.max(1, next));
    setRVal(clamped);
    setRDraft(String(clamped));
  }

  function applyPreset(preset: QuorumPreset) {
    setNVal(preset.n);
    setNDraft(String(preset.n));
    setWVal(preset.w);
    setWDraft(String(preset.w));
    setRVal(preset.r);
    setRDraft(String(preset.r));
    setDownNodes([]);
  }

  function toggleNodeOutage(index: number) {
    setDownNodes((prev) =>
      prev.includes(index) ? prev.filter((idx) => idx !== index) : [...prev, index].sort((a, b) => a - b),
    );
  }

  function toggleLeaderOutage() {
    toggleNodeOutage(0);
  }

  function toggleReplicaOutage() {
    // Toggle the highest-indexed follower (node N-1) for quick single-replica outage testing.
    const replicaIdx = nVal - 1;
    toggleNodeOutage(replicaIdx);
  }

  // ---- Ring SVG geometry ----
  const cx = 180;
  const cy = 180;
  const radius = 128;

  const arcSegments = useMemo(() => {
    const ring = ringStats.activeRing;
    if (ring.length === 0) return [];
    const segments: { d: string; color: string; shardIndex: number }[] = [];
    for (let i = 0; i < ring.length; i += 1) {
      const curr = ring[i];
      const next = ring[(i + 1) % ring.length];
      const startAngle = (curr.token / RING_SIZE) * 2 * Math.PI - Math.PI / 2;
      let endAngle = (next.token / RING_SIZE) * 2 * Math.PI - Math.PI / 2;
      if (i === ring.length - 1 || endAngle <= startAngle) {
        endAngle += 2 * Math.PI;
      }
      const x1 = cx + radius * Math.cos(startAngle);
      const y1 = cy + radius * Math.sin(startAngle);
      const x2 = cx + radius * Math.cos(endAngle);
      const y2 = cy + radius * Math.sin(endAngle);
      const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
      const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      // Keys in (curr.token, next.token] map to next.shardIndex (matches lookupRing).
      segments.push({
        d,
        color: SHARD_COLORS[next.shardIndex % SHARD_COLORS.length],
        shardIndex: next.shardIndex,
      });
    }
    return segments;
  }, [ringStats.activeRing]);

  return (
    <section
      className="sp-lab sp-sharding-lab"
      data-sp-sharding-lab
      data-sp-active-tab={activeTab}
      aria-labelledby={titleId}
      style={labBoxStyle}
    >
      <h3 id={titleId} style={{ marginTop: 0, marginBottom: '6px' }}>
        Partition Ring &amp; Replication Quorum Explorer
      </h3>
      <p style={{ marginTop: 0, marginBottom: '14px', fontSize: '0.92rem', color: 'var(--sp-ink-secondary)' }}>
        Offline deterministic simulator. Measure exact key remapping on a consistent-hashing ring versus modulo
        sharding, then probe <code>N, W, R</code> quorum overlap and node outages.
      </p>

      <div
        role="tablist"
        aria-label="Sharding and replication simulator tabs"
        style={tablistStyle}
        onKeyDown={handleTabKeyDown}
      >
        <button
          ref={ringTabRef}
          id={ringTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'ring'}
          aria-controls={ringPanelId}
          tabIndex={activeTab === 'ring' ? 0 : -1}
          onClick={() => setActiveTab('ring')}
          style={{
            ...pillBtnBase,
            borderColor: activeTab === 'ring' ? 'var(--sp-accent)' : 'transparent',
            background: activeTab === 'ring' ? 'var(--sp-accent-soft)' : 'transparent',
            color: activeTab === 'ring' ? 'var(--sp-ink)' : 'var(--sp-ink-secondary)',
          }}
        >
          Consistent Hashing Ring
        </button>
        <button
          ref={quorumTabRef}
          id={quorumTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'quorum'}
          aria-controls={quorumPanelId}
          tabIndex={activeTab === 'quorum' ? 0 : -1}
          onClick={() => setActiveTab('quorum')}
          style={{
            ...pillBtnBase,
            borderColor: activeTab === 'quorum' ? 'var(--sp-accent)' : 'transparent',
            background: activeTab === 'quorum' ? 'var(--sp-accent-soft)' : 'transparent',
            color: activeTab === 'quorum' ? 'var(--sp-ink)' : 'var(--sp-ink-secondary)',
          }}
        >
          Replication Quorum (N, W, R)
        </button>
      </div>

      {/* ================= TAB 1: CONSISTENT HASHING RING ================= */}
      <div
        id={ringPanelId}
        role="tabpanel"
        aria-labelledby={ringTabId}
        hidden={activeTab !== 'ring'}
        data-sp-ring-panel
        data-sp-ring-action={ringAction}
        data-sp-base-shards={baseShards}
        data-sp-active-shards={ringStats.activeShards}
        data-sp-vnodes={vnodes}
        data-sp-ring-moved={ringStats.ringMoved}
        data-sp-modulo-moved={ringStats.moduloMoved}
      >
        <div style={controlGridStyle}>
          <div style={fieldStyle}>
            <label htmlFor={ringShardsInputId} style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Baseline shards (N): {baseShards}
            </label>
            <div style={inputRowStyle}>
              <input
                type="range"
                aria-label="Baseline shard count slider"
                min={MIN_SHARDS}
                max={MAX_SHARDS}
                value={baseShards}
                onChange={(e) => applyBaseShards(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <input
                id={ringShardsInputId}
                data-sp-ring-shards-input
                type="number"
                inputMode="numeric"
                min={MIN_SHARDS}
                max={MAX_SHARDS}
                value={shardsDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setShardsDraft(val);
                  const parsed = Number.parseInt(val, 10);
                  if (!Number.isNaN(parsed) && parsed >= MIN_SHARDS && parsed <= MAX_SHARDS) {
                    setBaseShards(parsed);
                  }
                }}
                onBlur={() => applyBaseShards(clampInt(shardsDraft, MIN_SHARDS, MAX_SHARDS, baseShards))}
                style={numInputStyle}
              />
            </div>
          </div>

          <div style={fieldStyle}>
            <label htmlFor={ringVnodesInputId} style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Virtual nodes per shard: {vnodes}
            </label>
            <div style={inputRowStyle}>
              <input
                type="range"
                aria-label="Virtual nodes per shard slider"
                min={MIN_VNODES}
                max={MAX_VNODES}
                value={vnodes}
                onChange={(e) => applyVnodes(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <input
                id={ringVnodesInputId}
                data-sp-ring-vnodes-input
                type="number"
                inputMode="numeric"
                min={MIN_VNODES}
                max={MAX_VNODES}
                value={vnodesDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setVnodesDraft(val);
                  const parsed = Number.parseInt(val, 10);
                  if (!Number.isNaN(parsed) && parsed >= MIN_VNODES && parsed <= MAX_VNODES) {
                    setVnodes(parsed);
                  }
                }}
                onBlur={() => applyVnodes(clampInt(vnodesDraft, MIN_VNODES, MAX_VNODES, vnodes))}
                style={numInputStyle}
              />
            </div>
          </div>

          <div style={fieldStyle}>
            <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>Topology change</span>
            <div role="group" aria-label="Ring topology change" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {(
                [
                  { id: 'baseline', label: `Baseline (${baseShards})` },
                  { id: 'add', label: `Add 1 shard (${baseShards + 1})` },
                  { id: 'remove', label: `Remove 1 shard (${baseShards - 1})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={ringAction === opt.id}
                  data-sp-ring-action-btn={opt.id}
                  onClick={() => setRingAction(opt.id)}
                  style={{
                    ...pillBtnBase,
                    padding: '6px 10px',
                    fontSize: '0.8rem',
                    borderColor: ringAction === opt.id ? 'var(--sp-accent)' : 'var(--sp-border-strong)',
                    background: ringAction === opt.id ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
                    color: 'var(--sp-ink)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div style={metricGridStyle}>
          <div style={metricCardStyle}>
            <div style={metricLabelStyle}>Consistent hash moved</div>
            <div
              style={{
                ...metricValStyle,
                color: ringAction === 'baseline' ? 'var(--sp-ink)' : 'var(--sp-diff-add-ink)',
              }}
              data-sp-ring-moved-pct
            >
              {pct(ringStats.ringMoved, SAMPLE_KEY_COUNT)}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
              {ringStats.ringMoved} / {SAMPLE_KEY_COUNT} keys
              {ringAction !== 'baseline' ? ` (theory ~${ringStats.theoreticalPct.toFixed(1)}%)` : ''}
            </div>
          </div>

          <div style={metricCardStyle}>
            <div style={metricLabelStyle}>Naive hash % N moved</div>
            <div
              style={{
                ...metricValStyle,
                color: ringAction === 'baseline' ? 'var(--sp-ink)' : 'var(--sp-diff-rm-ink)',
              }}
              data-sp-modulo-moved-pct
            >
              {pct(ringStats.moduloMoved, SAMPLE_KEY_COUNT)}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
              {ringStats.moduloMoved} / {SAMPLE_KEY_COUNT} keys remapped
            </div>
          </div>

          <div style={metricCardStyle}>
            <div style={metricLabelStyle}>Max / ideal skew</div>
            <div style={metricValStyle} data-sp-ring-skew>
              {ringStats.skewRatio.toFixed(2)}×
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
              Range: {ringStats.minKeys}–{ringStats.maxKeys} keys (ideal {ringStats.ideal.toFixed(0)})
            </div>
          </div>

          <div style={metricCardStyle}>
            <div style={metricLabelStyle}>Total ring tokens</div>
            <div style={metricValStyle}>{ringStats.activeRing.length}</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
              {ringStats.activeShards} shards × {vnodes} vnode{vnodes === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '16px',
            alignItems: 'start',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              padding: '10px',
              borderRadius: 'var(--sp-radius-md)',
              border: '1px solid var(--sp-border)',
              background: 'var(--sp-bg)',
            }}
          >
            <svg
              viewBox="0 0 360 360"
              width="320"
              height="320"
              role="img"
              aria-label={`Consistent hashing ring showing ${ringStats.activeShards} shards with ${vnodes} virtual nodes per shard (${ringStats.activeRing.length} tokens total)`}
              style={{ maxWidth: '100%', height: 'auto' }}
            >
              <circle cx={cx} cy={cy} r={radius} fill="none" stroke="var(--sp-border-strong)" strokeWidth="10" />
              {arcSegments.map((seg, idx) => (
                <path key={idx} d={seg.d} fill="none" stroke={seg.color} strokeWidth="12" strokeLinecap="butt" />
              ))}
              {ringStats.activeRing.map((pt) => {
                const angle = (pt.token / RING_SIZE) * 2 * Math.PI - Math.PI / 2;
                const x = cx + radius * Math.cos(angle);
                const y = cy + radius * Math.sin(angle);
                const lx = cx + (radius + 22) * Math.cos(angle);
                const ly = cy + (radius + 22) * Math.sin(angle);
                const isNewShard = ringAction === 'add' && pt.shardIndex === baseShards;
                return (
                  <g key={`${pt.shardIndex}-${pt.vnodeIndex}`}>
                    <circle
                      cx={x}
                      cy={y}
                      r={isNewShard ? 7 : 5}
                      fill={SHARD_COLORS[pt.shardIndex % SHARD_COLORS.length]}
                      stroke="var(--sp-bg)"
                      strokeWidth="2"
                    />
                    {ringStats.activeRing.length <= 24 && (
                      <text
                        x={lx}
                        y={ly}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="var(--sp-ink)"
                        fontSize="10"
                        fontFamily="var(--sp-font-mono)"
                      >
                        S{pt.shardIndex}
                      </text>
                    )}
                  </g>
                );
              })}
              <text
                x={cx}
                y={cy - 14}
                textAnchor="middle"
                fill="var(--sp-ink-secondary)"
                fontSize="11"
                fontFamily="var(--sp-font-mono)"
              >
                {ringAction === 'baseline'
                  ? 'BASELINE'
                  : ringAction === 'add'
                    ? `${baseShards} → ${baseShards + 1} SHARDS`
                    : `${baseShards} → ${baseShards - 1} SHARDS`}
              </text>
              <text
                x={cx}
                y={cy + 14}
                textAnchor="middle"
                fill="var(--sp-ink)"
                fontSize="24"
                fontWeight="700"
                fontFamily="var(--sp-font-mono)"
              >
                {pct(ringStats.ringMoved, SAMPLE_KEY_COUNT)}
              </text>
              <text
                x={cx}
                y={cy + 34}
                textAnchor="middle"
                fill="var(--sp-ink-secondary)"
                fontSize="11"
              >
                keys moved
              </text>
            </svg>
          </div>

          <div>
            <div
              role="region"
              aria-label="Key distribution per shard"
              tabIndex={0}
              style={scrollRegionStyle}
            >
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th scope="col" style={thStyle}>Shard</th>
                    <th scope="col" style={thStyle}>Keys</th>
                    <th scope="col" style={thStyle}>Share</th>
                    <th scope="col" style={thStyle}>Load vs ideal</th>
                  </tr>
                </thead>
                <tbody>
                  {ringStats.activeCounts.map((count, idx) => {
                    const sharePct = (count / SAMPLE_KEY_COUNT) * 100;
                    const ratio = count / ringStats.ideal;
                    const added = ringAction === 'add' && idx === baseShards;
                    return (
                      <tr key={idx}>
                        <td style={tdStyle}>
                          <span
                            aria-hidden="true"
                            style={{
                              display: 'inline-block',
                              width: '10px',
                              height: '10px',
                              borderRadius: '999px',
                              background: SHARD_COLORS[idx % SHARD_COLORS.length],
                              marginRight: '8px',
                              verticalAlign: 'middle',
                            }}
                          />
                          S{idx}
                          {added ? ' (new)' : ''}
                        </td>
                        <td style={tdStyle}>{count}</td>
                        <td style={tdStyle}>{sharePct.toFixed(1)}%</td>
                        <td style={tdStyle}>
                          <span
                            style={{
                              color:
                                ratio > 1.35 || ratio < 0.65
                                  ? 'var(--sp-diff-rm-ink)'
                                  : 'var(--sp-ink)',
                              fontWeight: ratio > 1.35 ? 700 : 400,
                            }}
                          >
                            {ratio.toFixed(2)}×
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div aria-live="polite" data-sp-ring-status style={liveBoxStyle}>
          {ringAction === 'baseline' ? (
            <>
              <strong>Baseline ({baseShards} shards, {vnodes} vnodes/shard):</strong> 0 keys moved. Max shard holds{' '}
              <strong>{ringStats.maxKeys}</strong> keys ({ringStats.skewRatio.toFixed(2)}× ideal). Try adding or
              removing 1 shard to compare key movement against modulo hashing.
            </>
          ) : (
            <>
              <strong>
                {ringAction === 'add' ? 'Adding 1 shard' : 'Removing 1 shard'} ({baseShards} →{' '}
                {ringStats.activeShards}):
              </strong>{' '}
              consistent hashing moves <strong>{ringStats.ringMoved}</strong> keys (
              <strong>{pct(ringStats.ringMoved, SAMPLE_KEY_COUNT)}</strong>, theory ~
              {ringStats.theoreticalPct.toFixed(1)}%), whereas naive <code>hash % N</code> moves{' '}
              <strong>{ringStats.moduloMoved}</strong> keys (
              <strong>{pct(ringStats.moduloMoved, SAMPLE_KEY_COUNT)}</strong>). Max shard skew is{' '}
              <strong>{ringStats.skewRatio.toFixed(2)}×</strong> ideal.
            </>
          )}
        </div>
      </div>

      {/* ================= TAB 2: REPLICATION QUORUM (N, W, R) ================= */}
      <div
        id={quorumPanelId}
        role="tabpanel"
        aria-labelledby={quorumTabId}
        hidden={activeTab !== 'quorum'}
        data-sp-quorum-panel
        data-sp-n={nVal}
        data-sp-w={wVal}
        data-sp-r={rVal}
        data-sp-overlap={quorumStats.hasOverlap ? 'true' : 'false'}
        data-sp-writes-available={quorumStats.writesAvailable ? 'true' : 'false'}
        data-sp-reads-available={quorumStats.readsAvailable ? 'true' : 'false'}
        data-sp-leader-down={quorumStats.leaderDown ? 'true' : 'false'}
      >
        <div
          role="group"
          aria-label="Quorum presets"
          style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}
        >
          {QUORUM_PRESETS.map((preset) => {
            const active = nVal === preset.n && wVal === preset.w && rVal === preset.r;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                data-sp-quorum-preset={preset.id}
                onClick={() => applyPreset(preset)}
                style={{
                  ...pillBtnBase,
                  padding: '6px 10px',
                  fontSize: '0.8rem',
                  borderColor: active ? 'var(--sp-accent)' : 'var(--sp-border-strong)',
                  background: active ? 'var(--sp-accent-soft)' : 'var(--sp-surface-subtle)',
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div style={controlGridStyle}>
          <div style={fieldStyle}>
            <label htmlFor={quorumNInputId} style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Replicas (N): {nVal}
            </label>
            <div style={inputRowStyle}>
              <input
                type="range"
                aria-label="Replica count N slider"
                min={MIN_N}
                max={MAX_N}
                value={nVal}
                onChange={(e) => applyN(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <input
                id={quorumNInputId}
                data-sp-quorum-n-input
                type="number"
                inputMode="numeric"
                min={MIN_N}
                max={MAX_N}
                value={nDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setNDraft(val);
                  const parsed = Number.parseInt(val, 10);
                  if (!Number.isNaN(parsed) && parsed >= MIN_N && parsed <= MAX_N) {
                    applyN(parsed);
                  }
                }}
                onBlur={() => applyN(clampInt(nDraft, MIN_N, MAX_N, nVal))}
                style={numInputStyle}
              />
            </div>
          </div>

          <div style={fieldStyle}>
            <label htmlFor={quorumWInputId} style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Write quorum (W): {wVal}
            </label>
            <div style={inputRowStyle}>
              <input
                type="range"
                aria-label="Write quorum W slider"
                min={1}
                max={nVal}
                value={wVal}
                onChange={(e) => applyW(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <input
                id={quorumWInputId}
                data-sp-quorum-w-input
                type="number"
                inputMode="numeric"
                min={1}
                max={nVal}
                value={wDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setWDraft(val);
                  const parsed = Number.parseInt(val, 10);
                  if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= nVal) {
                    setWVal(parsed);
                  }
                }}
                onBlur={() => applyW(clampInt(wDraft, 1, nVal, wVal))}
                style={numInputStyle}
              />
            </div>
          </div>

          <div style={fieldStyle}>
            <label htmlFor={quorumRInputId} style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Read quorum (R): {rVal}
            </label>
            <div style={inputRowStyle}>
              <input
                type="range"
                aria-label="Read quorum R slider"
                min={1}
                max={nVal}
                value={rVal}
                onChange={(e) => applyR(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <input
                id={quorumRInputId}
                data-sp-quorum-r-input
                type="number"
                inputMode="numeric"
                min={1}
                max={nVal}
                value={rDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setRDraft(val);
                  const parsed = Number.parseInt(val, 10);
                  if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= nVal) {
                    setRVal(parsed);
                  }
                }}
                onBlur={() => applyR(clampInt(rDraft, 1, nVal, rVal))}
                style={numInputStyle}
              />
            </div>
          </div>
        </div>

        <div style={{ ...fieldStyle, marginBottom: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Node outages ({quorumStats.healthyCount} / {nVal} healthy)
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              <button
                type="button"
                aria-pressed={quorumStats.leaderDown}
                data-sp-toggle-leader
                onClick={toggleLeaderOutage}
                style={{
                  ...pillBtnBase,
                  padding: '5px 10px',
                  fontSize: '0.78rem',
                  borderColor: quorumStats.leaderDown ? 'var(--sp-status-failed)' : 'var(--sp-border-strong)',
                  background: quorumStats.leaderDown ? 'var(--sp-status-failed-soft)' : 'var(--sp-surface)',
                }}
              >
                {quorumStats.leaderDown ? 'Restore leader' : 'Fail leader (N1)'}
              </button>
              <button
                type="button"
                aria-pressed={quorumStats.downSet.has(nVal - 1)}
                data-sp-toggle-replica
                onClick={toggleReplicaOutage}
                style={{
                  ...pillBtnBase,
                  padding: '5px 10px',
                  fontSize: '0.78rem',
                  borderColor: quorumStats.downSet.has(nVal - 1) ? 'var(--sp-status-failed)' : 'var(--sp-border-strong)',
                  background: quorumStats.downSet.has(nVal - 1) ? 'var(--sp-status-failed-soft)' : 'var(--sp-surface)',
                }}
              >
                {quorumStats.downSet.has(nVal - 1) ? `Restore replica (N${nVal})` : `Fail replica (N${nVal})`}
              </button>
              <button
                type="button"
                disabled={downNodes.length === 0}
                onClick={() => setDownNodes([])}
                style={{
                  ...pillBtnBase,
                  padding: '5px 10px',
                  fontSize: '0.78rem',
                  opacity: downNodes.length === 0 ? 0.5 : 1,
                }}
              >
                Reset nodes
              </button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Individual replica availability"
            style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}
          >
            {Array.from({ length: nVal }, (_, i) => {
              const isDown = quorumStats.downSet.has(i);
              const inW = quorumStats.writeSet.has(i);
              const inR = quorumStats.readSet.has(i);
              const roleTag = isDown
                ? 'DOWN'
                : inW && inR
                  ? 'W ∩ R'
                  : inW
                    ? 'W'
                    : inR
                      ? 'R'
                      : 'UP';
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={isDown}
                  data-sp-node-btn={i + 1}
                  onClick={() => toggleNodeOutage(i)}
                  style={{
                    minWidth: '94px',
                    padding: '10px 10px',
                    borderRadius: 'var(--sp-radius-md)',
                    border: `2px solid ${
                      isDown
                        ? 'var(--sp-status-failed)'
                        : inW && inR
                          ? 'var(--sp-accent)'
                          : 'var(--sp-border-strong)'
                    }`,
                    background: isDown
                      ? 'var(--sp-status-failed-soft)'
                      : inW && inR
                        ? 'var(--sp-accent-soft)'
                        : 'var(--sp-surface)',
                    color: 'var(--sp-ink)',
                    textAlign: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontFamily: 'var(--sp-font-mono)', fontSize: '0.8rem', fontWeight: 700 }}>
                    N{i + 1}
                    {i === 0 ? ' (L)' : ''}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--sp-font-mono)',
                      fontSize: '0.72rem',
                      marginTop: '4px',
                      color: isDown ? 'var(--sp-diff-rm-ink)' : inW && inR ? 'var(--sp-ink)' : 'var(--sp-ink-secondary)',
                      fontWeight: 700,
                    }}
                  >
                    {roleTag}
                  </div>
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--sp-ink-secondary)', marginTop: '4px' }}>
            <code>L</code> marks the leader slot when comparing against single-leader replication.{' '}
            <code>W ∩ R</code> shows the worst-case overlapping healthy replica(s) when choosing disjoint write/read ends.
          </div>
        </div>

        <div style={metricGridStyle}>
          <div style={metricCardStyle}>
            <div style={metricLabelStyle}>Quorum overlap</div>
            <div
              style={{
                ...metricValStyle,
                color: quorumStats.hasOverlap ? 'var(--sp-diff-add-ink)' : 'var(--sp-diff-rm-ink)',
              }}
              data-sp-overlap-verdict
            >
              {quorumStats.hasOverlap ? 'PASS' : 'FAIL'}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
              R + W = {rVal + wVal} {quorumStats.hasOverlap ? '>' : '≤'} N ({nVal}) · overlap: {quorumStats.overlapCount}
            </div>
          </div>

          <div style={metricCardStyle}>
            <div style={metricLabelStyle}>Leaderless writes</div>
            <div
              style={{
                ...metricValStyle,
                color: quorumStats.writesAvailable ? 'var(--sp-diff-add-ink)' : 'var(--sp-diff-rm-ink)',
              }}
              data-sp-write-avail
            >
              {quorumStats.writesAvailable ? 'AVAILABLE' : 'UNAVAILABLE'}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
              Need {wVal} up · tolerates {quorumStats.writeFaultTolerance} down
            </div>
          </div>

          <div style={metricCardStyle}>
            <div style={metricLabelStyle}>Leaderless reads</div>
            <div
              style={{
                ...metricValStyle,
                color: quorumStats.readsAvailable ? 'var(--sp-diff-add-ink)' : 'var(--sp-diff-rm-ink)',
              }}
              data-sp-read-avail
            >
              {quorumStats.readsAvailable ? 'AVAILABLE' : 'UNAVAILABLE'}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)', marginTop: '2px' }}>
              Need {rVal} up · tolerates {quorumStats.readFaultTolerance} down
            </div>
          </div>

          <div style={metricCardStyle}>
            <div style={metricLabelStyle}>Read-your-writes</div>
            <div
              style={{
                ...metricValStyle,
                fontSize: '1.05rem',
                color: quorumStats.rywRisk === 'high' ? 'var(--sp-diff-rm-ink)' : 'var(--sp-ink)',
              }}
              data-sp-ryw-risk
            >
              {quorumStats.rywLabel}
            </div>
          </div>
        </div>

        <div
          role="region"
          aria-label="Quorum configuration summary"
          tabIndex={0}
          style={scrollRegionStyle}
        >
          <table style={tableStyle}>
            <thead>
              <tr>
                <th scope="col" style={thStyle}>Topology model</th>
                <th scope="col" style={thStyle}>Current write status</th>
                <th scope="col" style={thStyle}>Read-your-writes note</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 600 }}>Leaderless quorum</td>
                <td style={tdStyle}>
                  {quorumStats.writesAvailable
                    ? `Accepts writes (${quorumStats.healthyCount} ≥ ${wVal})`
                    : `Rejects writes (${quorumStats.healthyCount} < ${wVal})`}
                </td>
                <td style={tdStyle}>{quorumStats.rywDetail}</td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 600 }}>Single-leader (N1 = Leader)</td>
                <td style={tdStyle}>{quorumStats.singleLeaderWriteStatus}</td>
                <td style={tdStyle}>
                  Safe if reads hit the leader or wait for commit LSN (e.g., PostgreSQL <code>WAIT FOR LSN</code>);
                  stale if routed to lagging async replicas.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div aria-live="polite" data-sp-quorum-status style={liveBoxStyle}>
          <strong>
            N={nVal}, W={wVal}, R={rVal} ({quorumStats.healthyCount}/{nVal} nodes healthy):
          </strong>{' '}
          {quorumStats.hasOverlap
            ? `R + W > N holds (${rVal + wVal} > ${nVal}, min overlap ${quorumStats.overlapCount}).`
            : `R + W > N does NOT hold (${rVal + wVal} ≤ ${nVal}) — stale reads can miss acknowledged writes.`}{' '}
          Leaderless writes are <strong>{quorumStats.writesAvailable ? 'available' : 'unavailable'}</strong>, reads are{' '}
          <strong>{quorumStats.readsAvailable ? 'available' : 'unavailable'}</strong>.{' '}
          {quorumStats.leaderDown && (
            <span>
              In a single-leader topology, losing N1 (leader) halts writes until failover completes.
            </span>
          )}
        </div>
      </div>

      <div style={noteStyle}>
        <strong>Model assumptions:</strong> Consistent hashing uses deterministic FNV-1a 32-bit hashing over{' '}
        <code>{SAMPLE_KEY_COUNT}</code> synthetic keys (<code>order:0000</code>–<code>order:{SAMPLE_KEY_COUNT - 1}</code>
        ) with <code>1–8</code> virtual nodes per shard; actual key distributions depend on your hash function and
        real key skew. The quorum tab assumes strict (non-sloppy) quorums, no network partition split-brain, and no
        concurrent write conflicts — in production, <code>R + W &gt; N</code> alone does not guarantee linearizability.
      </div>
    </section>
  );
}
