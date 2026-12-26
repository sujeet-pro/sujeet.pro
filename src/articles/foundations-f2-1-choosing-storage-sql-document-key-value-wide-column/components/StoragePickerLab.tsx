import { useMemo, useState, type CSSProperties } from 'react';

type QueryShape = 'adhoc-joins' | 'aggregate-doc' | 'known-key' | 'time-range';
type TxScope = 'multi-entity-acid' | 'single-aggregate' | 'idempotent-single';
type WriteProfile = 'moderate' | 'balanced' | 'heavy-append';
type SchemaStability = 'stable' | 'evolving-nested' | 'sparse-append';
type ConsistencyNeed = 'strict' | 'session-or-quorum' | 'eventual-ok';
type EngineId = 'sql' | 'document' | 'kv' | 'wide-column';

interface Constraints {
  queryShape: QueryShape;
  txScope: TxScope;
  writeProfile: WriteProfile;
  schemaStability: SchemaStability;
  consistencyNeed: ConsistencyNeed;
}

interface Preset {
  id: string;
  label: string;
  context: string;
  constraints: Constraints;
}

interface EngineMeta {
  id: EngineId;
  name: string;
  examples: string;
  engineClass: string;
  mischoiceRisk: string;
  migrationTrigger: string;
}

interface OptionDef<T extends string> {
  value: T;
  label: string;
  hint: string;
}

const QUERY_OPTIONS: OptionDef<QueryShape>[] = [
  { value: 'adhoc-joins', label: 'Ad-hoc joins & filters', hint: 'Cross-entity filtering, reporting, secondary indexes' },
  { value: 'aggregate-doc', label: 'Aggregate document fetch', hint: 'Whole nested record read/written as one unit' },
  { value: 'known-key', label: 'Known key lookup', hint: 'Exact primary-key get/put, opaque payload' },
  { value: 'time-range', label: 'Partition + range scan', hint: 'Time/event windows under one partition key' },
];

const TX_OPTIONS: OptionDef<TxScope>[] = [
  { value: 'multi-entity-acid', label: 'Multi-entity ACID', hint: 'All-or-nothing updates across multiple entities' },
  { value: 'single-aggregate', label: 'Single aggregate / partition', hint: 'Atomic writes scoped to one record or partition' },
  { value: 'idempotent-single', label: 'Single-key / idempotent', hint: 'No cross-record transaction needed' },
];

const WRITE_OPTIONS: OptionDef<WriteProfile>[] = [
  { value: 'moderate', label: 'Low / moderate writes', hint: 'Read-heavy catalog or reference data' },
  { value: 'balanced', label: 'Balanced OLTP', hint: 'Steady read and update mix on mutable rows' },
  { value: 'heavy-append', label: 'Heavy append / write-dominant', hint: 'High ingest rate, mostly immutable records' },
];

const SCHEMA_OPTIONS: OptionDef<SchemaStability>[] = [
  { value: 'stable', label: 'Stable / constrained', hint: 'Strong DDL rules and relational invariants' },
  { value: 'evolving-nested', label: 'Evolving / nested optional', hint: 'Per-category attributes and frequent additions' },
  { value: 'sparse-append', label: 'Sparse / narrow event shape', hint: 'Optional columns, time-bucketed append rows' },
];

const CONSISTENCY_OPTIONS: OptionDef<ConsistencyNeed>[] = [
  { value: 'strict', label: 'Strict / serializable', hint: 'Oversell, double-charge, or stale write is unacceptable' },
  { value: 'session-or-quorum', label: 'Read-your-writes / quorum', hint: 'Freshness matters within a region or session' },
  { value: 'eventual-ok', label: 'Eventual OK', hint: 'Brief staleness tolerated for lower latency or cost' },
];

const PRESETS: Preset[] = [
  {
    id: 'product-catalog',
    label: 'Product Catalog',
    context: 'Northloom SKUs, variants, categories, market prices, and filterable attributes.',
    constraints: {
      queryShape: 'adhoc-joins',
      txScope: 'multi-entity-acid',
      writeProfile: 'moderate',
      schemaStability: 'evolving-nested',
      consistencyNeed: 'session-or-quorum',
    },
  },
  {
    id: 'orders-inventory',
    label: 'Orders & Inventory',
    context: 'Checkout commits, stock reservation, payment state, and line-item invariants.',
    constraints: {
      queryShape: 'adhoc-joins',
      txScope: 'multi-entity-acid',
      writeProfile: 'balanced',
      schemaStability: 'stable',
      consistencyNeed: 'strict',
    },
  },
  {
    id: 'session-store',
    label: 'Session Store',
    context: 'Short-lived session tokens and cart pointers keyed directly by session ID.',
    constraints: {
      queryShape: 'known-key',
      txScope: 'idempotent-single',
      writeProfile: 'balanced',
      schemaStability: 'sparse-append',
      consistencyNeed: 'session-or-quorum',
    },
  },
  {
    id: 'clickstream',
    label: 'Clickstream / Time-Series',
    context: 'Append-heavy storefront events queried by entity and time window with TTL expiry.',
    constraints: {
      queryShape: 'time-range',
      txScope: 'idempotent-single',
      writeProfile: 'heavy-append',
      schemaStability: 'sparse-append',
      consistencyNeed: 'eventual-ok',
    },
  },
];

const ENGINE_META: Record<EngineId, EngineMeta> = {
  sql: {
    id: 'sql',
    name: 'SQL (Relational)',
    examples: 'PostgreSQL, MySQL (+ JSONB/GIN hybrid)',
    engineClass: 'B-tree / MVCC',
    mischoiceRisk:
      'Forcing high-rate immutable event ingest through a single primary adds WAL, index-maintenance, and autovacuum pressure. Poor indexes or long transactions still cause lock waits.',
    migrationTrigger:
      'Sustained primary write CPU/I/O saturation, multi-TB hot tables needing horizontal write sharding, or append-only event traffic crowding out OLTP p99 latency after index tuning.',
  },
  document: {
    id: 'document',
    name: 'Document',
    examples: 'MongoDB, Couchbase',
    engineClass: 'B-tree aggregate store (WiredTiger)',
    mischoiceRisk:
      'Normalizing collections and joining in application code causes N+1 reads and partial updates. Unbounded arrays push documents toward the 16 MiB BSON cap and degrade cache locality.',
    migrationTrigger:
      'Frequent cross-collection joins, multi-document transactions approaching the 60 s default lifetime limit or WiredTiger cache pressure, or write-heavy append streams outgrowing single-primary shards.',
  },
  kv: {
    id: 'kv',
    name: 'Key-Value',
    examples: 'DynamoDB, Redis/Valkey',
    engineClass: 'Hash-partitioned / in-memory or managed KV',
    mischoiceRisk:
      'Unplanned filter queries degenerate into full table scans. Hot keys hit fixed per-partition ceilings (3,000 RCU / 1,000 WCU in DynamoDB), and items cannot exceed 400 KB.',
    migrationTrigger:
      'New ad-hoc reporting or multi-entity join requirements, payload growth past 400 KB without external object offloading, or LSI item collections nearing 10 GB per partition key.',
  },
  'wide-column': {
    id: 'wide-column',
    name: 'Wide-Column',
    examples: 'Apache Cassandra, ScyllaDB',
    engineClass: 'LSM-tree partitioned store',
    mischoiceRisk:
      'No cross-partition joins or unplanned queries. Frequent deletes/TTLs create tombstones (Cassandra warns at 1,000 scanned, fails at 100,000), and large partitions stall compaction and tail latency.',
    migrationTrigger:
      'Multi-entity transactional invariants emerge, ad-hoc query shapes proliferate into duplicated projection tables, or operational burden (repairs, compaction, tombstone hygiene) exceeds team capacity.',
  },
};

const WEIGHTS: {
  queryShape: Record<QueryShape, Record<EngineId, number>>;
  txScope: Record<TxScope, Record<EngineId, number>>;
  writeProfile: Record<WriteProfile, Record<EngineId, number>>;
  schemaStability: Record<SchemaStability, Record<EngineId, number>>;
  consistencyNeed: Record<ConsistencyNeed, Record<EngineId, number>>;
} = {
  queryShape: {
    'adhoc-joins': { sql: 35, document: 14, kv: 4, 'wide-column': 4 },
    'aggregate-doc': { sql: 22, document: 35, kv: 20, 'wide-column': 14 },
    'known-key': { sql: 18, document: 22, kv: 35, 'wide-column': 22 },
    'time-range': { sql: 18, document: 14, kv: 20, 'wide-column': 35 },
  },
  txScope: {
    'multi-entity-acid': { sql: 25, document: 13, kv: 6, 'wide-column': 3 },
    'single-aggregate': { sql: 20, document: 25, kv: 20, 'wide-column': 18 },
    'idempotent-single': { sql: 14, document: 18, kv: 25, 'wide-column': 25 },
  },
  writeProfile: {
    moderate: { sql: 15, document: 14, kv: 13, 'wide-column': 10 },
    balanced: { sql: 14, document: 13, kv: 14, 'wide-column': 12 },
    'heavy-append': { sql: 6, document: 8, kv: 13, 'wide-column': 15 },
  },
  schemaStability: {
    stable: { sql: 12, document: 7, kv: 6, 'wide-column': 8 },
    'evolving-nested': { sql: 9, document: 12, kv: 8, 'wide-column': 7 },
    'sparse-append': { sql: 6, document: 8, kv: 10, 'wide-column': 12 },
  },
  consistencyNeed: {
    strict: { sql: 13, document: 8, kv: 6, 'wide-column': 3 },
    'session-or-quorum': { sql: 12, document: 11, kv: 11, 'wide-column': 10 },
    'eventual-ok': { sql: 8, document: 9, kv: 13, 'wide-column': 13 },
  },
};

function scoreEngines(c: Constraints) {
  const ids: EngineId[] = ['sql', 'document', 'kv', 'wide-column'];
  const scored = ids.map((id) => {
    const raw =
      WEIGHTS.queryShape[c.queryShape][id] +
      WEIGHTS.txScope[c.txScope][id] +
      WEIGHTS.writeProfile[c.writeProfile][id] +
      WEIGHTS.schemaStability[c.schemaStability][id] +
      WEIGHTS.consistencyNeed[c.consistencyNeed][id];
    const reasons: string[] = [];

    if (id === 'sql') {
      if (c.queryShape === 'adhoc-joins') reasons.push('Ad-hoc joins and secondary filters favor a cost-based SQL planner.');
      if (c.txScope === 'multi-entity-acid') reasons.push('Multi-entity ACID transactions match MVCC + relational constraints.');
      if (c.schemaStability === 'evolving-nested') reasons.push('PostgreSQL JSONB with GIN indexing covers bounded optional attributes.');
      if (c.writeProfile === 'heavy-append') reasons.push('Heavy append traffic strains a single primary WAL and B-tree indexes.');
    } else if (id === 'document') {
      if (c.queryShape === 'aggregate-doc') reasons.push('Whole-aggregate reads map cleanly to nested documents.');
      if (c.schemaStability === 'evolving-nested') reasons.push('Per-document flexibility avoids frequent DDL migrations (pair with $jsonSchema).');
      if (c.txScope === 'multi-entity-acid') reasons.push('Multi-document transactions work, with 60 s default lifetime and cache overhead.');
      if (c.queryShape === 'adhoc-joins') reasons.push('Cross-collection joins remain awkward compared to SQL.');
    } else if (id === 'kv') {
      if (c.queryShape === 'known-key') reasons.push('Exact-key lookup delivers predictable point-read latency with minimal overhead.');
      if (c.consistencyNeed === 'eventual-ok') reasons.push('Eventual reads halve DynamoDB RCU cost (0.5 vs 1 RCU per 4 KB).');
      if (c.txScope === 'multi-entity-acid') reasons.push('DynamoDB transactions cap at 100 distinct items and 4 MB at 2x capacity cost.');
      if (c.queryShape === 'adhoc-joins') reasons.push('Arbitrary filters force full scans or extra GSIs.');
    } else {
      if (c.queryShape === 'time-range') reasons.push('Clustering-key ordering excels at bounded range scans inside one partition.');
      if (c.writeProfile === 'heavy-append') reasons.push('LSM-tree sequential appends absorb write-heavy ingest without random page writes.');
      if (c.consistencyNeed === 'eventual-ok') reasons.push('Tunable CL (ONE / LOCAL_ONE) cuts latency when brief staleness is acceptable.');
      if (c.txScope === 'multi-entity-acid') reasons.push('No cross-partition ACID joins; Paxos LWT adds round-trip overhead.');
    }

    return {
      meta: ENGINE_META[id],
      score: Math.max(0, Math.min(100, raw)),
      reasons: reasons.slice(0, 2),
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function getDecidingConstraints(c: Constraints): string[] {
  const items: string[] = [];
  if (c.queryShape === 'adhoc-joins') items.push('Query shape (ad-hoc joins & filters) rules out pure key-value and wide-column primary stores.');
  if (c.queryShape === 'aggregate-doc') items.push('Whole-aggregate access rewards single-fetch storage without runtime joins.');
  if (c.queryShape === 'known-key') items.push('Pure primary-key lookups eliminate the need for a general SQL query planner.');
  if (c.queryShape === 'time-range') items.push('Bounded partition + time-range scans match LSM clustering order.');

  if (c.txScope === 'multi-entity-acid') items.push('Multi-entity ACID is a hard gate toward relational SQL (or bounded transaction budgets).');
  if (c.writeProfile === 'heavy-append') items.push('Heavy append ingest rewards LSM sequential write paths over random B-tree page updates.');
  if (c.consistencyNeed === 'strict') items.push('Strict consistency penalizes eventual/tunable multi-leader defaults with coordination overhead.');
  if (c.schemaStability === 'evolving-nested') items.push('Evolving nested attributes favor Document or PostgreSQL JSONB with explicit validation.');

  return items.slice(0, 5);
}

const labBoxStyle: CSSProperties = {
  background: 'var(--sp-surface)',
  border: '1px solid var(--sp-border)',
  borderRadius: 'var(--sp-radius-md)',
  padding: '18px',
  margin: '20px 0',
  boxShadow: 'var(--sp-shadow-sm)',
};

const fieldsetStyle: CSSProperties = {
  border: '1px solid var(--sp-border)',
  borderRadius: 'var(--sp-radius-sm)',
  padding: '10px 12px',
  margin: 0,
  minWidth: 0,
};

const legendStyle: CSSProperties = {
  fontFamily: 'var(--sp-font-mono)',
  fontSize: '0.72rem',
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: 'var(--sp-ink-secondary)',
  padding: '0 4px',
};

export default function StoragePickerLab() {
  const [constraints, setConstraints] = useState<Constraints>(PRESETS[0].constraints);
  const [activePresetId, setActivePresetId] = useState<string>(PRESETS[0].id);

  const ranked = useMemo(() => scoreEngines(constraints), [constraints]);
  const deciding = useMemo(() => getDecidingConstraints(constraints), [constraints]);
  const top = ranked[0];
  const runnerUp = ranked[1];
  const activePreset = PRESETS.find((p) => p.id === activePresetId);

  function updateField<K extends keyof Constraints>(key: K, value: Constraints[K]) {
    setActivePresetId('custom');
    setConstraints((prev) => ({ ...prev, [key]: value }));
  }

  function applyPreset(preset: Preset) {
    setActivePresetId(preset.id);
    setConstraints(preset.constraints);
  }

  const renderGroup = <T extends string>(
    groupName: keyof Constraints,
    legend: string,
    options: OptionDef<T>[],
    current: T,
  ) => (
    <fieldset key={groupName} className="sp-storage-group" style={fieldsetStyle}>
      <legend style={legendStyle}>{legend}</legend>
      <div style={{ display: 'grid', gap: '6px' }}>
        {options.map((opt) => {
          const checked = current === opt.value;
          return (
            <label
              key={opt.value}
              className="sp-storage-option"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '6px 8px',
                borderRadius: 'var(--sp-radius-sm)',
                border: checked ? '1px solid var(--sp-accent-border)' : '1px solid transparent',
                background: checked ? 'var(--sp-accent-soft)' : 'transparent',
                cursor: 'pointer',
                fontSize: '0.86rem',
                lineHeight: 1.35,
              }}
            >
              <input
                type="radio"
                name={`sp-storage-${groupName}`}
                value={opt.value}
                checked={checked}
                onChange={() => updateField(groupName, opt.value as Constraints[typeof groupName])}
                style={{ marginTop: '3px', accentColor: 'var(--sp-accent)' }}
              />
              <span>
                <strong style={{ color: 'var(--sp-ink)', fontWeight: 600 }}>{opt.label}</strong>
                <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--sp-ink-secondary)' }}>
                  {opt.hint}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <section
      className="sp-lab sp-storage-lab"
      data-sp-storage-lab
      data-sp-top-engine={top.meta.id}
      aria-labelledby="sp-storage-lab-title"
      style={labBoxStyle}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', marginBottom: '10px' }}>
        <h3 id="sp-storage-lab-title" style={{ margin: 0, fontSize: '1.15rem', color: 'var(--sp-ink)' }}>
          Workload Storage Picker
        </h3>
        <span
          style={{
            fontFamily: 'var(--sp-font-mono)',
            fontSize: '0.72rem',
            padding: '2px 8px',
            borderRadius: '999px',
            border: '1px solid var(--sp-border-strong)',
            color: 'var(--sp-ink-secondary)',
            background: 'var(--sp-surface-subtle)',
          }}
        >
          Deterministic rubric · Not a benchmark
        </span>
      </div>

      <p style={{ margin: '0 0 12px', fontSize: '0.9rem', color: 'var(--sp-ink-secondary)', lineHeight: 1.5 }}>
        Select a preset scenario or toggle individual workload constraints. Scores (0–100) reflect weighted architectural fit
        across five constraints—not throughput, latency, or vendor price measurements.
      </p>

      <div
        role="group"
        aria-label="Workload presets"
        className="sp-storage-presets"
        style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}
      >
        {PRESETS.map((preset) => {
          const isSelected = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-sp-preset={preset.id}
              aria-pressed={isSelected}
              onClick={() => applyPreset(preset)}
              style={{
                padding: '6px 12px',
                borderRadius: '999px',
                border: isSelected ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border-strong)',
                background: isSelected ? 'var(--sp-accent)' : 'var(--sp-surface-subtle)',
                color: isSelected ? 'var(--sp-bg)' : 'var(--sp-ink)',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {activePreset && (
        <p data-sp-preset-context style={{ margin: '0 0 14px', fontSize: '0.84rem', color: 'var(--sp-ink-secondary)' }}>
          <strong style={{ color: 'var(--sp-ink)' }}>Preset context:</strong> {activePreset.context}
        </p>
      )}

      <div
        className="sp-storage-controls"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '10px',
          marginBottom: '16px',
        }}
      >
        {renderGroup('queryShape', 'Query shape', QUERY_OPTIONS, constraints.queryShape)}
        {renderGroup('txScope', 'Transaction scope', TX_OPTIONS, constraints.txScope)}
        {renderGroup('writeProfile', 'Write profile', WRITE_OPTIONS, constraints.writeProfile)}
        {renderGroup('schemaStability', 'Schema stability', SCHEMA_OPTIONS, constraints.schemaStability)}
        {renderGroup('consistencyNeed', 'Consistency tolerance', CONSISTENCY_OPTIONS, constraints.consistencyNeed)}
      </div>

      <div
        role="status"
        aria-live="polite"
        data-sp-storage-summary
        style={{
          padding: '12px 14px',
          borderRadius: 'var(--sp-radius-sm)',
          border: '1px solid var(--sp-accent-border)',
          background: 'var(--sp-accent-soft)',
          marginBottom: '14px',
          fontSize: '0.9rem',
          color: 'var(--sp-ink)',
        }}
      >
        <strong>Top fit: {top.meta.name}</strong> ({top.score}/100) · Runner-up: {runnerUp.meta.name} ({runnerUp.score}/100)
        {Math.abs(top.score - runnerUp.score) <= 6 && (
          <span style={{ display: 'block', marginTop: '4px', fontSize: '0.82rem', color: 'var(--sp-ink-secondary)' }}>
            {top.score === runnerUp.score
              ? 'Tie (0-point gap)'
              : `Close tie (${top.score - runnerUp.score}-point gap)`}
            : operational familiarity and existing managed tooling decide this call.
          </span>
        )}
      </div>

      <div
        className="sp-storage-results"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '10px',
          marginBottom: '14px',
        }}
      >
        {ranked.map((item, idx) => {
          const isTop = idx === 0;
          return (
            <article
              key={item.meta.id}
              data-sp-engine-card={item.meta.id}
              data-sp-engine-score={item.score}
              style={{
                border: isTop ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border)',
                borderRadius: 'var(--sp-radius-sm)',
                padding: '12px',
                background: isTop ? 'var(--sp-surface-elevated)' : 'var(--sp-surface-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '6px' }}>
                <h4 style={{ margin: 0, fontSize: '0.96rem', color: 'var(--sp-ink)' }}>
                  {isTop ? '1. ' : `${idx + 1}. `}
                  {item.meta.name}
                </h4>
                <span
                  style={{
                    fontFamily: 'var(--sp-font-mono)',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    color: isTop ? 'var(--sp-accent)' : 'var(--sp-ink-secondary)',
                  }}
                >
                  {item.score}/100
                </span>
              </div>

              <div
                aria-hidden="true"
                style={{
                  height: '6px',
                  borderRadius: '999px',
                  background: 'var(--sp-border)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${item.score}%`,
                    height: '100%',
                    background: isTop ? 'var(--sp-accent)' : 'var(--sp-ink-muted)',
                    transition: 'width 160ms ease',
                  }}
                />
              </div>

              <p style={{ margin: 0, fontSize: '0.76rem', fontFamily: 'var(--sp-font-mono)', color: 'var(--sp-ink-muted)' }}>
                {item.meta.engineClass} · {item.meta.examples}
              </p>

              {item.reasons.length > 0 && (
                <ul style={{ margin: '4px 0 0', paddingLeft: '16px', fontSize: '0.8rem', color: 'var(--sp-ink-secondary)', lineHeight: 1.4 }}>
                  {item.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>

      <div
        className="sp-storage-details"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '10px',
          paddingTop: '12px',
          borderTop: '1px solid var(--sp-border)',
          fontSize: '0.84rem',
        }}
      >
        <div data-sp-deciding-constraints>
          <strong style={{ display: 'block', marginBottom: '4px', color: 'var(--sp-ink)' }}>Deciding constraints</strong>
          <ul style={{ margin: 0, paddingLeft: '16px', color: 'var(--sp-ink-secondary)', lineHeight: 1.45 }}>
            {deciding.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
        <div data-sp-mischoice-risk>
          <strong style={{ display: 'block', marginBottom: '4px', color: 'var(--sp-ink)' }}>
            Failure risk if mischosen ({ranked[ranked.length - 1].meta.name})
          </strong>
          <p style={{ margin: 0, color: 'var(--sp-ink-secondary)', lineHeight: 1.45 }}>
            {ranked[ranked.length - 1].meta.mischoiceRisk}
          </p>
        </div>
        <div data-sp-migration-trigger>
          <strong style={{ display: 'block', marginBottom: '4px', color: 'var(--sp-ink)' }}>
            Migration trigger from {top.meta.name}
          </strong>
          <p style={{ margin: 0, color: 'var(--sp-ink-secondary)', lineHeight: 1.45 }}>
            {top.meta.migrationTrigger}
          </p>
        </div>
      </div>

      <p style={{ margin: '12px 0 0', fontSize: '0.76rem', color: 'var(--sp-ink-muted)', lineHeight: 1.45 }}>
        <strong>ASSUMPTION:</strong> Maximum per-dimension weights sum to 100 across query shape (35), transaction scope (25),
        write profile (15), consistency tolerance (13), and schema stability (12); actual per-engine ceilings are 97–100 (SQL
        100, Wide-Column 100, Document 97, Key-Value 97). This runs offline with zero network calls and produces no latency,
        capacity, or pricing estimate.
      </p>
    </section>
  );
}
