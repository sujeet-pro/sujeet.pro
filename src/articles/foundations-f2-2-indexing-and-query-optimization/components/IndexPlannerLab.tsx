import { useMemo, useState } from 'react';

type IndexOrderId =
  | 'tenant-status-created'
  | 'tenant-created-status'
  | 'status-tenant-created'
  | 'status-created-tenant';

type QueryPresetId =
  | 'tenant-open-orders'
  | 'tenant-range-sort'
  | 'global-status-count'
  | 'non-sargable';

type ColumnName = 'tenant_id' | 'status' | 'created_at';
type ColumnRole = 'seek' | 'range-sort' | 'sort' | 'filter' | 'unusable';
type VmHealth = 'clean' | 'churn';

interface IndexOrderDef {
  id: IndexOrderId;
  label: string;
  cols: [ColumnName, ColumnName, ColumnName];
  note: string;
}

interface QueryPresetDef {
  id: QueryPresetId;
  label: string;
  sql: string;
  needsTotalCents: boolean;
  isNonSargable: boolean;
  usesOnlyCount: boolean;
}

interface ColAssessment {
  col: ColumnName;
  role: ColumnRole;
  reason: string;
}

interface PlanEvaluation {
  verdict: 'optimal' | 'partial' | 'poor' | 'none';
  verdictLabel: string;
  scanHint: string;
  cols: ColAssessment[];
  skipScanNote: string | null;
  iosEligible: boolean;
  iosStatus: string;
  iosDetail: string;
  includeEffect: string;
  nonSargableIssues: Array<{ predicate: string; fix: string }>;
}

const INDEX_ORDERS: IndexOrderDef[] = [
  {
    id: 'tenant-status-created',
    label: '(tenant_id, status, created_at)',
    cols: ['tenant_id', 'status', 'created_at'],
    note: 'Equality-Equality-Range/Sort for tenant + status lookups',
  },
  {
    id: 'tenant-created-status',
    label: '(tenant_id, created_at, status)',
    cols: ['tenant_id', 'created_at', 'status'],
    note: 'Equality-Range/Sort-Equality for tenant time windows',
  },
  {
    id: 'status-tenant-created',
    label: '(status, tenant_id, created_at)',
    cols: ['status', 'tenant_id', 'created_at'],
    note: 'Global status leading, followed by tenant and timestamp',
  },
  {
    id: 'status-created-tenant',
    label: '(status, created_at, tenant_id)',
    cols: ['status', 'created_at', 'tenant_id'],
    note: 'Global status queue ordered by timestamp',
  },
];

const QUERY_PRESETS: QueryPresetDef[] = [
  {
    id: 'tenant-open-orders',
    label: 'Tenant recent open orders',
    sql: "SELECT tenant_id, status, created_at, total_cents FROM orders WHERE tenant_id = $1 AND status = 'open' ORDER BY created_at DESC LIMIT 20;",
    needsTotalCents: true,
    isNonSargable: false,
    usesOnlyCount: false,
  },
  {
    id: 'tenant-range-sort',
    label: 'Tenant range + sort',
    sql: 'SELECT tenant_id, status, created_at, total_cents FROM orders WHERE tenant_id = $1 AND created_at >= $2 ORDER BY created_at DESC LIMIT 20;',
    needsTotalCents: true,
    isNonSargable: false,
    usesOnlyCount: false,
  },
  {
    id: 'global-status-count',
    label: 'Global status count',
    sql: "SELECT COUNT(*) FROM orders WHERE status = 'open';",
    needsTotalCents: false,
    isNonSargable: false,
    usesOnlyCount: true,
  },
  {
    id: 'non-sargable',
    label: 'Non-sargable LOWER / LIKE',
    sql: "SELECT tenant_id, status, created_at, total_cents FROM orders WHERE LOWER(customer_email) = $1 AND shipping_name LIKE '%north%' LIMIT 20;",
    needsTotalCents: true,
    isNonSargable: true,
    usesOnlyCount: false,
  },
];

const PAGE_DEPTHS = [1, 10, 100, 1000] as const;
const PAGE_SIZE = 20;

const ROLE_META: Record<ColumnRole, { label: string; bg: string; color: string; border: string }> = {
  seek: {
    label: 'Equality Seek',
    bg: 'var(--sp-status-healthy-soft)',
    color: 'var(--sp-idx-seek-ink)',
    border: 'color-mix(in srgb, var(--sp-status-healthy) 45%, transparent)',
  },
  'range-sort': {
    label: 'Range + Sort',
    bg: 'var(--sp-accent-soft)',
    color: 'var(--sp-idx-range-ink)',
    border: 'var(--sp-accent-border)',
  },
  sort: {
    label: 'Sort Satisfied',
    bg: 'var(--sp-status-fallback-soft)',
    color: 'var(--sp-idx-sort-ink)',
    border: 'color-mix(in srgb, var(--sp-status-fallback) 45%, transparent)',
  },
  filter: {
    label: 'Residual Filter',
    bg: 'var(--sp-status-degraded-soft)',
    color: 'var(--sp-idx-filter-ink)',
    border: 'color-mix(in srgb, var(--sp-status-degraded) 55%, transparent)',
  },
  unusable: {
    label: 'Unusable',
    bg: 'var(--sp-status-failed-soft)',
    color: 'var(--sp-idx-unusable-ink)',
    border: 'color-mix(in srgb, var(--sp-status-failed) 45%, transparent)',
  },
};

function evaluatePlan(
  indexDef: IndexOrderDef,
  query: QueryPresetDef,
  includeTotalCents: boolean,
  vmHealth: VmHealth,
): PlanEvaluation {
  const vmNote =
    vmHealth === 'clean'
      ? 'With 99% all-visible heap pages (ASSUMPTION:), ~1 of 100 candidate entries triggers a heap fetch.'
      : 'With 55% all-visible heap pages (ASSUMPTION: hot churn lagging VACUUM), ~45 of 100 candidate entries fall back to heap fetches.';

  if (query.id === 'non-sargable') {
    return {
      verdict: 'none',
      verdictLabel: 'Index unusable — Seq Scan expected',
      scanHint: 'Seq Scan (filter applied to every row)',
      cols: indexDef.cols.map((col) => ({
        col,
        role: 'unusable',
        reason: 'Not referenced by a sargable predicate in this query.',
      })),
      skipScanNote: null,
      iosEligible: false,
      iosStatus: 'Ineligible (Index not used)',
      iosDetail: 'Neither predicate can drive this composite B-tree, so covering INCLUDE columns have no effect.',
      includeEffect: includeTotalCents
        ? 'INCLUDE (total_cents) adds write and leaf-page bloat with zero read benefit on this query.'
        : 'Adding INCLUDE (total_cents) will not fix non-sargable predicates.',
      nonSargableIssues: [
        {
          predicate: 'LOWER(customer_email) = $1',
          fix: 'Add an expression index on (LOWER(customer_email)) or normalize email to lowercase on write with a standard B-tree.',
        },
        {
          predicate: "shipping_name LIKE '%north%'",
          fix: 'Leading wildcard blocks B-tree prefix seek. Use pg_trgm with GIN (shipping_name gin_trgm_ops) or full-text search (tsvector + GIN).',
        },
      ],
    };
  }

  if (query.id === 'tenant-open-orders') {
    if (indexDef.id === 'tenant-status-created') {
      return {
        verdict: 'optimal',
        verdictLabel: 'Optimal match (Equality -> Equality -> Sort)',
        scanHint: includeTotalCents ? 'Backward Index-Only Scan (LIMIT 20)' : 'Backward Index Scan (LIMIT 20)',
        cols: [
          { col: 'tenant_id', role: 'seek', reason: 'Leading equality narrows directly to one tenant.' },
          { col: 'status', role: 'seek', reason: 'Second equality narrows to open orders within that tenant.' },
          { col: 'created_at', role: 'sort', reason: 'Already ordered within (tenant_id, status); satisfies DESC via backward scan.' },
        ],
        skipScanNote: null,
        iosEligible: includeTotalCents,
        iosStatus: includeTotalCents ? 'Eligible (Index-Only Scan)' : 'Ineligible (Heap fetch required)',
        iosDetail: includeTotalCents
          ? `All projected columns (tenant_id, status, created_at, total_cents) live in the index. ${vmNote}`
          : 'Projection needs total_cents, which is absent from the index. Enable INCLUDE (total_cents) to avoid heap lookups on clean pages.',
        includeEffect: includeTotalCents
          ? 'Covers total_cents, but disables PostgreSQL B-tree deduplication and increases leaf page size.'
          : 'Without INCLUDE (total_cents), each of the 20 returned rows visits the heap.',
        nonSargableIssues: [],
      };
    }

    if (indexDef.id === 'status-tenant-created') {
      return {
        verdict: 'optimal',
        verdictLabel: 'Optimal for this query (weak reuse if status omitted)',
        scanHint: includeTotalCents ? 'Backward Index-Only Scan (LIMIT 20)' : 'Backward Index Scan (LIMIT 20)',
        cols: [
          { col: 'status', role: 'seek', reason: 'Leading equality matches open slice.' },
          { col: 'tenant_id', role: 'seek', reason: 'Second equality narrows directly to one tenant inside open.' },
          { col: 'created_at', role: 'sort', reason: 'Contiguous timestamp order avoids an explicit Sort node.' },
        ],
        skipScanNote:
          'Trade-off: if another hot query filters tenant_id = $1 without status, this index loses its leftmost prefix.',
        iosEligible: includeTotalCents,
        iosStatus: includeTotalCents ? 'Eligible (Index-Only Scan)' : 'Ineligible (Heap fetch required)',
        iosDetail: includeTotalCents
          ? `All projected columns are covered by key + INCLUDE. ${vmNote}`
          : 'Projection needs total_cents; enable INCLUDE (total_cents) to qualify for Index-Only Scan.',
        includeEffect: includeTotalCents
          ? 'Covers total_cents; disables B-tree deduplication on this index.'
          : 'Heap fetch required for total_cents on every matching row.',
        nonSargableIssues: [],
      };
    }

    if (indexDef.id === 'tenant-created-status') {
      return {
        verdict: 'partial',
        verdictLabel: 'Partial fit (walks tenant history filtering status)',
        scanHint: includeTotalCents
          ? 'Backward Index-Only Scan with in-index filter'
          : 'Backward Index Scan with in-index filter',
        cols: [
          { col: 'tenant_id', role: 'seek', reason: 'Leading equality isolates one tenant.' },
          { col: 'created_at', role: 'sort', reason: 'Walks tenant rows newest-first without a Sort step.' },
          { col: 'status', role: 'filter', reason: 'Checked per scanned entry until 20 open rows are found; slow if open is rare.' },
        ],
        skipScanNote:
          'Risk: if a tenant has 100,000 closed orders and 5 recent open ones, the scan reads through all closed entries to satisfy LIMIT 20.',
        iosEligible: includeTotalCents,
        iosStatus: includeTotalCents ? 'Eligible (Index-Only Scan, extra entries scanned)' : 'Ineligible (Heap fetch required)',
        iosDetail: includeTotalCents
          ? `Structurally covering, though it still discards non-open index entries. ${vmNote}`
          : 'Missing total_cents forces heap fetches; non-open rows are filtered in the index before fetching.',
        includeEffect: includeTotalCents
          ? 'Eliminates heap reads for matched open rows, but wider leaves slow the filtered walk and disable deduplication.'
          : 'Heap fetch required for each matched open row.',
        nonSargableIssues: [],
      };
    }

    return {
      verdict: 'poor',
      verdictLabel: 'Poor fit (filters across all tenants)',
      scanHint: includeTotalCents
        ? 'Backward Index-Only Scan with tenant filter (or Sort)'
        : 'Backward Index Scan with tenant filter (or Sort)',
      cols: [
        { col: 'status', role: 'seek', reason: 'Narrows to open orders globally across every tenant.' },
        { col: 'created_at', role: 'sort', reason: 'Walks all open orders newest-first.' },
        { col: 'tenant_id', role: 'filter', reason: 'Cannot narrow after created_at; scans other tenants until 20 matches appear.' },
      ],
      skipScanNote:
        'A small tenant with few recent open orders can force a near-full scan of the global open slice.',
      iosEligible: includeTotalCents,
      iosStatus: includeTotalCents ? 'Eligible (structurally), high wasted reads' : 'Ineligible (Heap fetch required)',
      iosDetail: includeTotalCents
        ? `Covers all columns, yet still scans unrelated tenants' entries. ${vmNote}`
        : 'Missing total_cents forces heap fetches on top of poor index selectivity.',
      includeEffect: includeTotalCents
        ? 'Wider index leaves make scanning unrelated tenants more expensive while disabling deduplication.'
        : 'Fix column order before adding INCLUDE columns.',
      nonSargableIssues: [],
    };
  }

  if (query.id === 'tenant-range-sort') {
    if (indexDef.id === 'tenant-created-status') {
      return {
        verdict: 'optimal',
        verdictLabel: 'Optimal match (Equality -> Range + Sort)',
        scanHint: includeTotalCents ? 'Backward Index-Only Scan (LIMIT 20)' : 'Backward Index Scan (LIMIT 20)',
        cols: [
          { col: 'tenant_id', role: 'seek', reason: 'Leading equality isolates one tenant.' },
          { col: 'created_at', role: 'range-sort', reason: 'Contiguous range >= $2 aligned directly with ORDER BY created_at DESC.' },
          { col: 'status', role: 'unusable', reason: 'Omitted from WHERE/ORDER BY (still returned in SELECT projection); trailing position does not hurt traversal.' },
        ],
        skipScanNote: null,
        iosEligible: includeTotalCents,
        iosStatus: includeTotalCents ? 'Eligible (Index-Only Scan)' : 'Ineligible (Heap fetch required)',
        iosDetail: includeTotalCents
          ? `All projected columns are present in the index. ${vmNote}`
          : 'Projection needs total_cents; enable INCLUDE (total_cents) to avoid heap fetches on clean pages.',
        includeEffect: includeTotalCents
          ? 'Covers total_cents, trading larger leaf pages and disabled B-tree deduplication for zero heap reads on all-visible pages.'
          : 'Without INCLUDE (total_cents), each returned row visits the heap.',
        nonSargableIssues: [],
      };
    }

    if (indexDef.id === 'tenant-status-created') {
      return {
        verdict: 'partial',
        verdictLabel: 'Partial fit (missing middle column breaks sort order)',
        scanHint: 'Index Scan (tenant_id) + residual filter & Sort (or PG 18+ skip scan)',
        cols: [
          { col: 'tenant_id', role: 'seek', reason: 'Leading equality isolates one tenant.' },
          { col: 'status', role: 'unusable', reason: 'Omitted from WHERE/ORDER BY (still returned in SELECT projection); separates created_at into one sorted run per status.' },
          { col: 'created_at', role: 'filter', reason: 'Cannot satisfy contiguous range or global DESC order across omitted status values.' },
        ],
        skipScanNote:
          'PostgreSQL 18+ B-tree skip scan may issue repeated lookups across distinct status values if cardinality is low, still needing a merge/sort for created_at DESC.',
        iosEligible: includeTotalCents,
        iosStatus: includeTotalCents ? 'Eligible (structurally), Sort/extra lookups likely' : 'Ineligible (Heap fetch required)',
        iosDetail: includeTotalCents
          ? `Covering removes heap fetches for matching rows, but does not fix the skipped middle column. ${vmNote}`
          : 'Projection needs total_cents and the missing middle column forces extra work.',
        includeEffect: includeTotalCents
          ? 'Reduces heap fetches but keeps the Sort/filter cost caused by status sitting before created_at.'
          : 'Reordering to (tenant_id, created_at, status) fixes the sort and range directly.',
        nonSargableIssues: [],
      };
    }

    return {
      verdict: 'poor',
      verdictLabel: 'Poor fit (leading status omitted)',
      scanHint: 'Seq Scan likely (or PG 18+ skip scan / full index scan)',
      cols: indexDef.cols.map((col) => {
        if (col === 'status') {
          return { col, role: 'unusable', reason: 'Leading column is omitted from WHERE; breaks standard leftmost-prefix descent.' };
        }
        if (col === 'created_at') {
          return { col, role: 'filter', reason: 'Blocked behind omitted status in standard B-tree traversal (or checked via PG 18+ skip scan).' };
        }
        return { col, role: 'filter', reason: 'Blocked behind omitted status in standard B-tree traversal; PG 18+ skip scan can probe per distinct status value if cardinality is low.' };
      }),
      skipScanNote:
        'PostgreSQL 18+ may try B-tree skip scan across distinct status values only when few exist; otherwise the planner chooses Seq Scan or another index.',
      iosEligible: includeTotalCents,
      iosStatus: includeTotalCents
        ? 'Eligible (structurally), full scan / poor fit'
        : 'Ineligible (Heap fetch required)',
      iosDetail: includeTotalCents
        ? `Even with INCLUDE (total_cents), omitting status prevents a targeted seek. ${vmNote}`
        : 'Leading status is omitted and total_cents is missing; expect Seq Scan or a dedicated (tenant_id, created_at) index.',
      includeEffect: includeTotalCents
        ? 'Adds leaf bloat without fixing the missing leading column.'
        : 'Create (tenant_id, created_at) rather than widening an unused index.',
      nonSargableIssues: [],
    };
  }

  // global-status-count
  const statusLeading = indexDef.cols[0] === 'status';
  if (statusLeading) {
    return {
      verdict: 'optimal',
      verdictLabel: 'Optimal index match (watch selectivity vs Seq Scan)',
      scanHint: 'Index-Only Scan (when visibility map is clean & selectivity is favorable)',
      cols: [
        { col: 'status', role: 'seek', reason: 'Leading equality seeks the contiguous open slice.' },
        { col: indexDef.cols[1], role: 'unusable', reason: 'Not needed for COUNT(*) WHERE status = \'open\'.' },
        { col: indexDef.cols[2], role: 'unusable', reason: 'Not needed for COUNT(*) WHERE status = \'open\'.' },
      ],
      skipScanNote:
        'Cost caveat: if open represents a large share of the table and heap pages are dirty, Seq Scan can still win.',
      iosEligible: true,
      iosStatus: 'Eligible (Index-Only Scan without INCLUDE)',
      iosDetail: `COUNT(*) references no non-key payload columns, so the index already covers it. ${vmNote}`,
      includeEffect: includeTotalCents
        ? 'Counterproductive here: INCLUDE (total_cents) widens leaf pages and disables deduplication without helping COUNT(*).'
        : 'Leaner index (without INCLUDE) keeps deduplication active and fits more entries per 8 KB page.',
      nonSargableIssues: [],
    };
  }

  return {
    verdict: 'poor',
    verdictLabel: 'Poor fit (leading tenant_id omitted)',
    scanHint: 'Full Index-Only Scan (narrow index) or Seq Scan',
    cols: [
      { col: 'tenant_id', role: 'unusable', reason: 'Leading column omitted; blocks targeted leftmost-prefix seek.' },
      {
        col: indexDef.cols[1],
        role: indexDef.cols[1] === 'status' ? 'filter' : 'unusable',
        reason:
          indexDef.cols[1] === 'status'
            ? 'Evaluated across the whole index as a filter (or via PG 18+ skip scan if tenant_id has low cardinality).'
            : 'Not referenced by COUNT(*).',
      },
      {
        col: indexDef.cols[2],
        role: indexDef.cols[2] === 'status' ? 'filter' : 'unusable',
        reason:
          indexDef.cols[2] === 'status'
            ? 'Evaluated across the whole index after tenant_id and created_at.'
            : 'Not referenced by COUNT(*).',
      },
    ],
    skipScanNote:
      'PostgreSQL 18+ skip scan helps only when tenant_id has few distinct values; with thousands of tenants, expect Seq Scan or a partial index WHERE status = \'open\'.',
    iosEligible: true,
    iosStatus: 'Structurally eligible (full-index scan only)',
    iosDetail: `COUNT(*) needs no payload columns, so a full Index-Only Scan is possible if the index is narrower than the heap. ${vmNote}`,
    includeEffect: includeTotalCents
      ? 'Hurts scan cost: INCLUDE (total_cents) bloats leaf pages and disables deduplication, making Seq Scan more likely.'
      : 'A dedicated partial index (e.g., ON orders (id) WHERE status = \'open\') is far smaller for hot queues.',
    nonSargableIssues: [],
  };
}

export default function IndexPlannerLab() {
  const [indexOrder, setIndexOrder] = useState<IndexOrderId>('tenant-status-created');
  const [queryPreset, setQueryPreset] = useState<QueryPresetId>('tenant-open-orders');
  const [includeTotalCents, setIncludeTotalCents] = useState(false);
  const [vmHealth, setVmHealth] = useState<VmHealth>('clean');
  const [pageDepth, setPageDepth] = useState<(typeof PAGE_DEPTHS)[number]>(100);

  const activeIndex = useMemo(
    () => INDEX_ORDERS.find((idx) => idx.id === indexOrder) ?? INDEX_ORDERS[0],
    [indexOrder],
  );
  const activeQuery = useMemo(
    () => QUERY_PRESETS.find((q) => q.id === queryPreset) ?? QUERY_PRESETS[0],
    [queryPreset],
  );

  const plan = useMemo(
    () => evaluatePlan(activeIndex, activeQuery, includeTotalCents, vmHealth),
    [activeIndex, activeQuery, includeTotalCents, vmHealth],
  );

  const offsetScanned = pageDepth * PAGE_SIZE;
  const offsetDiscarded = (pageDepth - 1) * PAGE_SIZE;
  const keysetScanned = PAGE_SIZE;
  const keysetPct = Math.max(2, Math.round((keysetScanned / offsetScanned) * 100));

  const indexSql = includeTotalCents
    ? `CREATE INDEX idx_orders_exp ON orders (${activeIndex.cols.join(', ')}) INCLUDE (total_cents);`
    : `CREATE INDEX idx_orders_exp ON orders (${activeIndex.cols.join(', ')});`;

  const verdictColor =
    plan.verdict === 'optimal'
      ? 'var(--sp-idx-seek-ink)'
      : plan.verdict === 'partial'
        ? 'var(--sp-idx-range-ink)'
        : 'var(--sp-idx-unusable-ink)';

  const verdictBg =
    plan.verdict === 'optimal'
      ? 'var(--sp-status-healthy-soft)'
      : plan.verdict === 'partial'
        ? 'var(--sp-accent-soft)'
        : 'var(--sp-status-failed-soft)';

  return (
    <section
      className="sp-idx-lab"
      data-sp-index-lab=""
      data-sp-index-order={indexOrder}
      data-sp-query-preset={queryPreset}
      data-sp-ios-eligible={plan.iosEligible ? 'true' : 'false'}
      aria-label="Composite Index and Query Plan Explorer"
      style={{
        margin: '1.5rem 0',
        border: '1px solid var(--sp-border)',
        borderRadius: 'var(--sp-radius-lg)',
        background: 'var(--sp-surface)',
        boxShadow: 'var(--sp-shadow-sm)',
        overflow: 'hidden',
      }}
    >
      <style>{`
        .sp-idx-lab {
          --sp-idx-seek-ink: #065F46;
          --sp-idx-range-ink: #1D4ED8;
          --sp-idx-sort-ink: #6D28D9;
          --sp-idx-filter-ink: var(--sp-ink);
          --sp-idx-unusable-ink: #991B1B;
        }
        [data-sp-scheme="dark"] .sp-idx-lab {
          --sp-idx-seek-ink: #34D399;
          --sp-idx-range-ink: #60A5FA;
          --sp-idx-sort-ink: #C4B5FD;
          --sp-idx-filter-ink: var(--sp-ink);
          --sp-idx-unusable-ink: #FCA5A5;
        }
      `}</style>
      {/* Header */}
      <div
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid var(--sp-border)',
          background: 'var(--sp-surface-subtle)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px 14px',
        }}
      >
        <div>
          <div
            style={{
              fontFamily: 'var(--sp-font-mono)',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: 'var(--sp-accent)',
            }}
          >
            Interactive Explorer
          </div>
          <div style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--sp-ink)', marginTop: 2 }}>
            Composite Index &amp; Query Plan Explorer
          </div>
        </div>
        <span
          style={{
            fontFamily: 'var(--sp-font-mono)',
            fontSize: '0.7rem',
            padding: '3px 9px',
            borderRadius: '999px',
            border: '1px solid var(--sp-border-strong)',
            background: 'var(--sp-surface)',
            color: 'var(--sp-ink-secondary)',
          }}
        >
          Conceptual planner model (not a live PG optimizer)
        </span>
      </div>

      {/* Controls */}
      <div
        style={{
          padding: '16px 18px',
          display: 'grid',
          gap: '16px',
          borderBottom: '1px solid var(--sp-border)',
        }}
      >
        {/* Query Pattern Presets */}
        <div>
          <div
            style={{
              fontFamily: 'var(--sp-font-mono)',
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--sp-ink-muted)',
              marginBottom: '8px',
            }}
          >
            1. Query pattern preset
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {QUERY_PRESETS.map((q) => {
              const active = q.id === queryPreset;
              return (
                <button
                  key={q.id}
                  type="button"
                  data-sp-query-btn={q.id}
                  aria-pressed={active}
                  onClick={() => setQueryPreset(q.id)}
                  style={{
                    padding: '6px 11px',
                    borderRadius: 'var(--sp-radius-sm)',
                    border: active ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border-strong)',
                    background: active ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
                    color: active ? 'var(--sp-accent)' : 'var(--sp-ink)',
                    fontSize: '0.82rem',
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
          <pre
            style={{
              margin: '10px 0 0',
              padding: '10px 12px',
              borderRadius: 'var(--sp-radius-sm)',
              border: '1px solid var(--sp-code-border)',
              background: 'var(--sp-code-bg)',
              color: 'var(--sp-ink)',
              fontFamily: 'var(--sp-font-mono)',
              fontSize: '0.78rem',
              lineHeight: 1.5,
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {activeQuery.sql}
          </pre>
        </div>

        {/* Composite Index Order */}
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend
            style={{
              fontFamily: 'var(--sp-font-mono)',
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--sp-ink-muted)',
              marginBottom: '8px',
            }}
          >
            2. Composite index column order
          </legend>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '8px',
            }}
          >
            {INDEX_ORDERS.map((idx) => {
              const checked = idx.id === indexOrder;
              return (
                <label
                  key={idx.id}
                  data-sp-order-option={idx.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    padding: '9px 11px',
                    borderRadius: 'var(--sp-radius-sm)',
                    border: checked ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border)',
                    background: checked ? 'var(--sp-accent-soft)' : 'var(--sp-surface-subtle)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="sp-idx-order"
                    value={idx.id}
                    checked={checked}
                    onChange={() => setIndexOrder(idx.id)}
                    style={{ marginTop: 3, accentColor: 'var(--sp-accent)' }}
                  />
                  <span style={{ minWidth: 0 }}>
                    <span
                      style={{
                        display: 'block',
                        fontFamily: 'var(--sp-font-mono)',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        color: 'var(--sp-ink)',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {idx.label}
                    </span>
                    <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--sp-ink-secondary)', marginTop: 2 }}>
                      {idx.note}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Covering + Visibility Map toggles */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px 20px',
            alignItems: 'center',
            paddingTop: '4px',
          }}
        >
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.84rem',
              fontWeight: 600,
              color: 'var(--sp-ink)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              data-sp-include-covering=""
              checked={includeTotalCents}
              onChange={(e) => setIncludeTotalCents(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: 'var(--sp-accent)' }}
            />
            <span>
              Add <code style={{ fontFamily: 'var(--sp-font-mono)', fontSize: '0.8em' }}>INCLUDE (total_cents)</code>
            </span>
          </label>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span
              style={{
                fontFamily: 'var(--sp-font-mono)',
                fontSize: '0.72rem',
                color: 'var(--sp-ink-muted)',
                textTransform: 'uppercase',
              }}
            >
              Visibility Map:
            </span>
            <button
              type="button"
              data-sp-vm-btn="clean"
              aria-pressed={vmHealth === 'clean'}
              onClick={() => setVmHealth('clean')}
              style={{
                padding: '4px 9px',
                borderRadius: '999px',
                border: vmHealth === 'clean' ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border-strong)',
                background: vmHealth === 'clean' ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
                color: vmHealth === 'clean' ? 'var(--sp-accent)' : 'var(--sp-ink-secondary)',
                fontSize: '0.76rem',
                fontWeight: 600,
              }}
            >
              99% all-visible
            </button>
            <button
              type="button"
              data-sp-vm-btn="churn"
              aria-pressed={vmHealth === 'churn'}
              onClick={() => setVmHealth('churn')}
              style={{
                padding: '4px 9px',
                borderRadius: '999px',
                border: vmHealth === 'churn' ? '1px solid var(--sp-status-degraded)' : '1px solid var(--sp-border-strong)',
                background: vmHealth === 'churn' ? 'var(--sp-status-degraded-soft)' : 'var(--sp-surface)',
                color: 'var(--sp-ink)',
                fontSize: '0.76rem',
                fontWeight: 600,
              }}
            >
              55% all-visible (hot churn)
            </button>
          </div>
        </div>

        <code
          style={{
            display: 'block',
            padding: '8px 10px',
            borderRadius: 'var(--sp-radius-sm)',
            background: 'var(--sp-surface-subtle)',
            border: '1px solid var(--sp-border)',
            fontFamily: 'var(--sp-font-mono)',
            fontSize: '0.75rem',
            color: 'var(--sp-ink-secondary)',
            overflowWrap: 'anywhere',
          }}
        >
          {indexSql}
        </code>
      </div>

      {/* Output Region */}
      <div style={{ padding: '16px 18px', display: 'grid', gap: '14px' }}>
        {/* Verdict banner (concise live region) */}
        <div
          data-sp-index-summary=""
          aria-live="polite"
          style={{
            padding: '11px 14px',
            borderRadius: 'var(--sp-radius-md)',
            background: verdictBg,
            border: `1px solid color-mix(in srgb, ${verdictColor} 35%, transparent)`,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '6px 12px',
          }}
        >
          <div>
            <strong style={{ color: verdictColor, fontSize: '0.92rem' }}>{plan.verdictLabel}</strong>
            <div style={{ fontSize: '0.82rem', color: 'var(--sp-ink-secondary)', marginTop: 2 }}>
              Expected shape: <span style={{ color: 'var(--sp-ink)', fontWeight: 500 }}>{plan.scanHint}</span>
            </div>
          </div>
        </div>

        {/* Non-sargable warning */}
        {plan.nonSargableIssues.length > 0 && (
          <div
            data-sp-nonsargable-warning=""
            role="note"
            style={{
              padding: '12px 14px',
              borderRadius: 'var(--sp-radius-md)',
              border: '1px solid color-mix(in srgb, var(--sp-status-failed) 45%, transparent)',
              background: 'var(--sp-status-failed-soft)',
              fontSize: '0.84rem',
            }}
          >
            <strong style={{ color: 'var(--sp-diff-rm-ink)', display: 'block', marginBottom: 6 }}>
              Non-sargable predicate warning
            </strong>
            <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px', color: 'var(--sp-ink)' }}>
              {plan.nonSargableIssues.map((issue) => (
                <li key={issue.predicate}>
                  <code style={{ fontFamily: 'var(--sp-font-mono)', fontSize: '0.82em' }}>{issue.predicate}</code>
                  {' — '}
                  {issue.fix}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Per-column role breakdown */}
        <div>
          <div
            style={{
              fontFamily: 'var(--sp-font-mono)',
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--sp-ink-muted)',
              marginBottom: '8px',
            }}
          >
            Column role breakdown (left to right)
          </div>
          <div style={{ display: 'grid', gap: '8px' }}>
            {plan.cols.map((c, idx) => {
              const meta = ROLE_META[c.role];
              return (
                <div
                  key={`${c.col}-${idx}`}
                  data-sp-col-role={c.col}
                  data-sp-role={c.role}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    gap: '4px',
                    padding: '9px 12px',
                    borderRadius: 'var(--sp-radius-sm)',
                    border: '1px solid var(--sp-border)',
                    background: 'var(--sp-surface-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        fontFamily: 'var(--sp-font-mono)',
                        fontSize: '0.72rem',
                        color: 'var(--sp-ink-secondary)',
                      }}
                    >
                      #{idx + 1}
                    </span>
                    <code
                      style={{
                        fontFamily: 'var(--sp-font-mono)',
                        fontSize: '0.84rem',
                        fontWeight: 700,
                        color: 'var(--sp-ink)',
                      }}
                    >
                      {c.col}
                    </code>
                    <span
                      style={{
                        fontFamily: 'var(--sp-font-mono)',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: meta.bg,
                        color: meta.color,
                        border: `1px solid ${meta.border}`,
                      }}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--sp-ink-secondary)' }}>{c.reason}</div>
                </div>
              );
            })}
          </div>
          {plan.skipScanNote && (
            <p style={{ margin: '8px 0 0', fontSize: '0.8rem', color: 'var(--sp-ink-secondary)' }}>
              <strong>Note:</strong> {plan.skipScanNote}
            </p>
          )}
        </div>

        {/* Index-Only Scan + Visibility Map Card */}
        <div
          data-sp-ios-status=""
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--sp-radius-md)',
            border: '1px solid var(--sp-border)',
            background: 'var(--sp-surface-subtle)',
            display: 'grid',
            gap: '4px',
            fontSize: '0.84rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                fontFamily: 'var(--sp-font-mono)',
                fontSize: '0.7rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: 'var(--sp-ink-secondary)',
              }}
            >
              Index-Only Scan:
            </span>
            <strong
              style={{
                color: plan.iosEligible ? 'var(--sp-idx-seek-ink)' : 'var(--sp-idx-unusable-ink)',
              }}
            >
              {plan.iosStatus}
            </strong>
          </div>
          <div style={{ color: 'var(--sp-ink-secondary)' }}>{plan.iosDetail}</div>
          <div style={{ color: 'var(--sp-ink)', fontSize: '0.8rem' }}>
            <strong>Covering trade-off:</strong> {plan.includeEffect}
          </div>
        </div>

        {/* Keyset vs OFFSET Pagination Comparison */}
        <div
          data-sp-pagination-compare=""
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--sp-radius-md)',
            border: '1px solid var(--sp-border)',
            background: 'var(--sp-bg)',
            display: 'grid',
            gap: '10px',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: 'var(--sp-font-mono)',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--sp-ink-muted)',
                }}
              >
                Pagination work comparison (page size = {PAGE_SIZE})
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--sp-ink-secondary)', marginTop: 2 }}>
                Conceptual rows visited at page {pageDepth.toLocaleString('en-US')} (assuming a matching ordered index)
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
              {PAGE_DEPTHS.map((depth) => {
                const active = depth === pageDepth;
                return (
                  <button
                    key={depth}
                    type="button"
                    data-sp-page-depth={depth}
                    aria-pressed={active}
                    onClick={() => setPageDepth(depth)}
                    style={{
                      padding: '4px 9px',
                      borderRadius: 'var(--sp-radius-sm)',
                      border: active ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border-strong)',
                      background: active ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
                      color: active ? 'var(--sp-accent)' : 'var(--sp-ink-secondary)',
                      fontFamily: 'var(--sp-font-mono)',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                    }}
                  >
                    p.{depth.toLocaleString('en-US')}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gap: '8px', fontSize: '0.82rem' }}>
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 8px', marginBottom: 4 }}>
                <span style={{ color: 'var(--sp-ink)' }}>
                  <code>OFFSET {offsetDiscarded.toLocaleString('en-US')} LIMIT {PAGE_SIZE}</code>
                </span>
                <strong style={{ fontFamily: 'var(--sp-font-mono)', color: pageDepth > 1 ? 'var(--sp-diff-rm-ink)' : 'var(--sp-ink)' }}>
                  {offsetScanned.toLocaleString('en-US')} rows scanned ({offsetDiscarded.toLocaleString('en-US')} discarded)
                </strong>
              </div>
              <div style={{ height: 10, borderRadius: 999, background: 'var(--sp-surface-subtle)', overflow: 'hidden', border: '1px solid var(--sp-border)' }}>
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    background: pageDepth > 1 ? 'var(--sp-status-failed)' : 'var(--sp-status-healthy)',
                  }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 8px', marginBottom: 4 }}>
                <span style={{ color: 'var(--sp-ink)' }}>
                  <code>WHERE (created_at, id) &lt; ($ts, $id) LIMIT {PAGE_SIZE}</code>
                </span>
                <strong style={{ fontFamily: 'var(--sp-font-mono)', color: 'var(--sp-diff-add-ink)' }}>
                  {keysetScanned} rows scanned ({pageDepth === 1 ? 'same work (1×)' : `${pageDepth}× less work`})
                </strong>
              </div>
              <div style={{ height: 10, borderRadius: 999, background: 'var(--sp-surface-subtle)', overflow: 'hidden', border: '1px solid var(--sp-border)' }}>
                <div
                  style={{
                    width: `${keysetPct}%`,
                    height: '100%',
                    background: 'var(--sp-status-healthy)',
                  }}
                />
              </div>
            </div>
          </div>

          <div style={{ fontSize: '0.76rem', color: 'var(--sp-ink-muted)' }}>
            Keyset trade-off: constant leaf seek regardless of depth, requires a unique tie-breaker column (<code>id</code>), and cannot jump directly to an arbitrary page number.
          </div>
        </div>
      </div>
    </section>
  );
}
