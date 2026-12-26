import { useId, useMemo, useRef, useState } from 'react';

type PatternId = 'dual-write' | 'polling' | 'cdc-outbox';
type FaultId =
  | 'none'
  | 'consumer-paused-2h'
  | 'toast-update'
  | 'ddl-rename'
  | 'crash-mid-publish';
type SnapshotMode = 'initial-locked' | 'dblog-incremental';

type Tone = 'healthy' | 'degraded' | 'failed' | 'fallback';

const PAUSE_MINUTES = 120; // 2 hours
const DISK_HEADROOM_GB = 40; // ASSUMPTION: free pg_wal headroom on primary (SI GB)
const CATALOG_VARIANTS = 100_000; // ASSUMPTION: Northloom catalog variants
const CHUNK_ROWS = 1_000;
const INCREMENTAL_CHUNKS_PER_MIN = 10; // ASSUMPTION: 10,000 rows/min throttled DBLog rate
const LOCKED_SNAPSHOT_ROWS_PER_MIN = 25_000; // ASSUMPTION: faster bulk scan, holds snapshot/lock pressure

const PATTERNS: { id: PatternId; label: string; short: string }[] = [
  {
    id: 'dual-write',
    label: 'Dual Write',
    short: 'App commits to PostgreSQL, then calls broker.publish() in a separate network call.',
  },
  {
    id: 'polling',
    label: 'Polling',
    short: 'Periodic SELECT * FROM catalog WHERE updated_at > :hwm against a read replica.',
  },
  {
    id: 'cdc-outbox',
    label: 'Log-based CDC + Outbox',
    short: 'pgoutput logical replication slot + EventRouter over an atomic outbox table.',
  },
];

const FAULTS: { id: FaultId; label: string; short: string }[] = [
  {
    id: 'none',
    label: 'Healthy steady state',
    short: 'Normal catalog price/description updates and hard deletes with consumer active.',
  },
  {
    id: 'consumer-paused-2h',
    label: 'Consumer paused 2 hr',
    short: 'Connector/consumer stopped for 120 minutes while OLTP writes continue.',
  },
  {
    id: 'toast-update',
    label: 'UPDATE on TOASTed description',
    short: 'Price column updates on a row whose large description column is unchanged (no REPLICA IDENTITY FULL).',
  },
  {
    id: 'ddl-rename',
    label: 'DDL column rename',
    short: 'ALTER TABLE catalog RENAME COLUMN title TO display_title runs without expand/contract.',
  },
  {
    id: 'crash-mid-publish',
    label: 'Crash between DB write & broker publish',
    short: 'App process dies immediately after PostgreSQL COMMIT, before sending broker message.',
  },
];

const WAL_PRESETS = [100, 250, 400, 600];
const CAP_PRESETS: { label: string; value: string }[] = [
  { label: '10 GB', value: '10' },
  { label: '20 GB', value: '20' },
  { label: '50 GB', value: '50' },
  { label: 'Unlimited (-1)', value: '-1' },
];

interface TraceRow {
  stage: string;
  actor: string;
  outcome: string;
  detail: string;
  tone: Tone;
}

interface SimResult {
  walRetainedMb: number;
  walRetainedGb: number;
  walFormula: string;
  slotInvalidated: boolean;
  diskFull: boolean;
  slotStatus: string;
  slotTone: Tone;
  searchState: string;
  searchTone: Tone;
  domainIntent: string;
  domainTone: Tone;
  recoveryNote: string;
  snapshotChunks: number;
  snapshotMinutes: number;
  snapshotLockNote: string;
  statusLine: string;
  faultNode: 'none' | 'app' | 'db' | 'slot' | 'connector' | 'broker' | 'sink';
  rows: TraceRow[];
}

function parseDraftNumber(raw: string, fallback: number, min: number, max: number): number {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '.') return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseCapDraft(raw: string): { valid: boolean; valueGb: number } {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '.') {
    return { valid: false, valueGb: 20 };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return { valid: false, valueGb: 20 };
  if (parsed < 0) return { valid: true, valueGb: -1 };
  return { valid: true, valueGb: Math.min(1000, parsed) };
}

function formatGb(gb: number): string {
  return `${gb.toFixed(1)} GB`;
}

function formatMb(mb: number): string {
  return `${Math.round(mb).toLocaleString('en-US')} MB`;
}

function simulate(
  pattern: PatternId,
  fault: FaultId,
  walRateMbPerMin: number,
  capGb: number,
  snapshotMode: SnapshotMode,
): SimResult {
  const snapshotChunks = Math.ceil(CATALOG_VARIANTS / CHUNK_ROWS);
  const snapshotMinutes =
    snapshotMode === 'dblog-incremental'
      ? Math.ceil(snapshotChunks / INCREMENTAL_CHUNKS_PER_MIN)
      : Math.ceil(CATALOG_VARIANTS / LOCKED_SNAPSHOT_ROWS_PER_MIN);
  const snapshotLockNote =
    snapshotMode === 'dblog-incremental'
      ? `Zero global table locks · ${snapshotChunks} PK chunks @ ${INCREMENTAL_CHUNKS_PER_MIN}/min (${snapshotMinutes} min, pausable)`
      : `Holds initial consistent snapshot / long repeatable-read txn (${snapshotMinutes} min; risks vacuum bloat & lock waits)`;

  const isUnlimited = capGb < 0;
  const pauseWalMb = walRateMbPerMin * PAUSE_MINUTES;
  const pauseWalGb = pauseWalMb / 1000;

  // Dual Write
  if (pattern === 'dual-write') {
    if (fault === 'crash-mid-publish') {
      return {
        walRetainedMb: 0,
        walRetainedGb: 0,
        walFormula: 'No replication slot (0 MB pinned by CDC)',
        slotInvalidated: false,
        diskFull: false,
        slotStatus: 'Not applicable',
        slotTone: 'fallback',
        searchState: 'Drifted (missing event)',
        searchTone: 'failed',
        domainIntent: 'Partial — lost on crash',
        domainTone: 'failed',
        recoveryNote: 'Requires offline reconciliation job comparing PostgreSQL vs search index to detect silent missing SKU updates.',
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'app',
        statusLine: 'Dual Write + crash between DB write and broker publish: 0 MB slot WAL retained, search index drifted, event lost.',
        rows: [
          { stage: '1. Write', actor: 'Catalog API', outcome: 'Committed', detail: 'UPDATE catalog SET price_cents = 4900 committed in PostgreSQL.', tone: 'healthy' },
          { stage: '2. Publish', actor: 'Catalog API', outcome: 'Process crashed', detail: 'Container OOM-killed before broker.publish("PriceChanged") completed.', tone: 'failed' },
          { stage: '3. Slot / Log', actor: 'PostgreSQL WAL', outcome: 'No slot', detail: 'Physical WAL recycles normally (0 MB pinned); commit is never re-emitted.', tone: 'fallback' },
          { stage: '4. Search', actor: 'Search index', outcome: 'Silent drift', detail: 'Storefront checkout charges $49 while search still shows $59 until manual backfill.', tone: 'failed' },
        ],
      };
    }

    if (fault === 'consumer-paused-2h') {
      return {
        walRetainedMb: 0,
        walRetainedGb: 0,
        walFormula: 'No replication slot (broker retention holds events instead)',
        slotInvalidated: false,
        diskFull: false,
        slotStatus: 'Not applicable',
        slotTone: 'fallback',
        searchState: 'Stale (2 hr behind)',
        searchTone: 'degraded',
        domainIntent: 'Yes — broker events (unless dropped earlier)',
        domainTone: 'degraded',
        recoveryNote: 'Broker buffers events within topic retention (e.g. 7 days), but any prior dual-write crash remains missing.',
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'sink',
        statusLine: 'Dual Write + consumer paused 2 hr: 0 MB DB slot WAL retained, search index 2 hr stale; broker retains published events.',
        rows: [
          { stage: '1. Write + Publish', actor: 'Catalog API', outcome: 'Best-effort', detail: 'Direct DB updates and migrations bypass broker publish entirely.', tone: 'degraded' },
          { stage: '2. Slot / Log', actor: 'PostgreSQL WAL', outcome: 'No slot', detail: '0 MB retained on DB disk; backlog shifts to Kafka broker storage.', tone: 'healthy' },
          { stage: '3. Consumer', actor: 'Search sink', outcome: 'Paused 120 min', detail: 'Lag builds on Kafka partition; resumes from committed consumer group offset.', tone: 'degraded' },
          { stage: '4. Search', actor: 'Search index', outcome: 'Stale + prior gaps', detail: 'Catches up on published events, never recovers pre-existing dual-write misses.', tone: 'degraded' },
        ],
      };
    }

    if (fault === 'toast-update') {
      return {
        walRetainedMb: 0,
        walRetainedGb: 0,
        walFormula: 'No replication slot (app builds payload from request/SELECT)',
        slotInvalidated: false,
        diskFull: false,
        slotStatus: 'Not applicable',
        slotTone: 'fallback',
        searchState: 'Consistent (if app fetches full row)',
        searchTone: 'healthy',
        domainIntent: 'Yes — app controls payload',
        domainTone: 'healthy',
        recoveryNote: 'Dual Write avoids PostgreSQL TOAST decoding quirks, though partial-update payloads can still wipe fields if the sink overwrites blindly.',
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'none',
        statusLine: 'Dual Write + TOASTed description update: no logical decoding involved; app sends event payload directly.',
        rows: [
          { stage: '1. Write', actor: 'Catalog API', outcome: 'Committed', detail: 'Updates price while description stays out-of-line in pg_toast.', tone: 'healthy' },
          { stage: '2. Publish', actor: 'Catalog API', outcome: 'Sent', detail: 'Application constructs PriceChanged event without reading TOAST pointer.', tone: 'healthy' },
          { stage: '3. Search', actor: 'Search sink', outcome: 'Partial patch', detail: 'No __debezium_unavailable_value token emitted; safe if sink patches by field.', tone: 'healthy' },
          { stage: '4. Caveat', actor: 'Reliability', outcome: 'Dual-write risk stays', detail: 'Does not eliminate crash-between-commit-and-publish divergence.', tone: 'degraded' },
        ],
      };
    }

    if (fault === 'ddl-rename') {
      return {
        walRetainedMb: 0,
        walRetainedGb: 0,
        walFormula: 'No replication slot',
        slotInvalidated: false,
        diskFull: false,
        slotStatus: 'Not applicable',
        slotTone: 'fallback',
        searchState: 'Drifted (contract break on deploy skew)',
        searchTone: 'degraded',
        domainIntent: 'Yes — event contract decouples column name',
        domainTone: 'healthy',
        recoveryNote: 'Domain event schema decouples downstream consumers from column renames, though app deploy skew can still drop writes.',
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'app',
        statusLine: 'Dual Write + DDL column rename: domain events shield search schema if old/new app versions stay compatible.',
        rows: [
          { stage: '1. DDL', actor: 'Migration', outcome: 'Column renamed', detail: 'title renamed to display_title in PostgreSQL.', tone: 'degraded' },
          { stage: '2. App publish', actor: 'Catalog API', outcome: 'Version skew risk', detail: 'Old pods crash on missing column until rollout completes.', tone: 'failed' },
          { stage: '3. Contract', actor: 'Broker schema', outcome: 'Decoupled', detail: 'Event payload keeps field title if mapped explicitly in code.', tone: 'healthy' },
          { stage: '4. Search', actor: 'Search index', outcome: 'Gaps during skew', detail: 'Any failed request or missed publish leaves index stale.', tone: 'degraded' },
        ],
      };
    }

    return {
      walRetainedMb: 0,
      walRetainedGb: 0,
      walFormula: 'No replication slot (0 MB pinned)',
      slotInvalidated: false,
      diskFull: false,
      slotStatus: 'Not applicable',
      slotTone: 'fallback',
      searchState: 'Consistent (happy path only)',
      searchTone: 'healthy',
      domainIntent: 'Yes — explicit domain events',
      domainTone: 'healthy',
      recoveryNote: 'Happy path looks clean, but direct SQL fixes, bulk imports, and mid-publish crashes bypass broker publishing.',
      snapshotChunks,
      snapshotMinutes,
      snapshotLockNote,
      faultNode: 'none',
      statusLine: 'Dual Write steady state: 0 MB slot WAL retained, search index looks consistent until a crash or direct SQL bypasses publish.',
      rows: [
        { stage: '1. Write', actor: 'Catalog API', outcome: 'Committed', detail: 'Row written to PostgreSQL catalog table.', tone: 'healthy' },
        { stage: '2. Publish', actor: 'Catalog API', outcome: 'Succeeded', detail: 'Event published in a separate uncoordinated call.', tone: 'healthy' },
        { stage: '3. Search', actor: 'Search index', outcome: 'Updated', detail: 'Happy path converges, hiding the lack of atomicity.', tone: 'healthy' },
        { stage: '4. Blind spot', actor: 'Direct SQL', outcome: 'Bypassed', detail: 'Ad-hoc migrations and DBA scripts never emit events.', tone: 'degraded' },
      ],
    };
  }

  // Polling
  if (pattern === 'polling') {
    if (fault === 'consumer-paused-2h') {
      return {
        walRetainedMb: 0,
        walRetainedGb: 0,
        walFormula: 'No replication slot (query scans updated_at > :hwm)',
        slotInvalidated: false,
        diskFull: false,
        slotStatus: 'Not applicable',
        slotTone: 'fallback',
        searchState: 'Stale + catch-up scan spike',
        searchTone: 'degraded',
        domainIntent: 'No — raw row state only',
        domainTone: 'failed',
        recoveryNote: 'Resuming runs a large range query over 2 hours of updated_at rows. Hard deletes during the pause are permanently lost.',
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'connector',
        statusLine: 'Polling + consumer paused 2 hr: 0 MB slot WAL retained, catch-up query spikes read replica, hard deletes lost.',
        rows: [
          { stage: '1. DB writes', actor: 'PostgreSQL', outcome: 'Unblocked', detail: 'WAL recycles normally; no replication slot pinned.', tone: 'healthy' },
          { stage: '2. Pause', actor: 'Poller job', outcome: 'Stopped 120 min', detail: 'High-water mark (:hwm) stays frozen at T−120m.', tone: 'degraded' },
          { stage: '3. Catch-up', actor: 'Read replica', outcome: 'Query spike', detail: 'SELECT scans full 2-hr window; misses uncommitted-then-visible older timestamps.', tone: 'degraded' },
          { stage: '4. Deletes', actor: 'Search index', outcome: 'Orphaned rows', detail: 'Any hard DELETE in the 2-hr window never appears in search results removal.', tone: 'failed' },
        ],
      };
    }

    if (fault === 'toast-update') {
      return {
        walRetainedMb: 0,
        walRetainedGb: 0,
        walFormula: 'No replication slot (SELECT dereferences full row)',
        slotInvalidated: false,
        diskFull: false,
        slotStatus: 'Not applicable',
        slotTone: 'fallback',
        searchState: 'Consistent (if updated_at bumped)',
        searchTone: 'healthy',
        domainIntent: 'No — raw row state only',
        domainTone: 'failed',
        recoveryNote: 'SQL SELECT always returns the full TOASTed description, avoiding placeholder tokens—at the cost of continuous read-replica I/O.',
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'none',
        statusLine: 'Polling + TOASTed description update: SELECT fetches full column value, but emits raw row state with no domain intent.',
        rows: [
          { stage: '1. Write', actor: 'PostgreSQL', outcome: 'Committed', detail: 'Requires trigger or app discipline to bump updated_at reliably.', tone: 'degraded' },
          { stage: '2. Poll', actor: 'Read replica', outcome: 'Full row read', detail: 'Decompresses TOASTed description on every poll that matches the row.', tone: 'healthy' },
          { stage: '3. Intent', actor: 'Payload', outcome: 'Raw row only', detail: 'Cannot distinguish price change from editorial typo fix.', tone: 'failed' },
          { stage: '4. Hard deletes', actor: 'Search index', outcome: 'Still missed', detail: 'Requires soft-delete column (deleted_at) to propagate removals.', tone: 'degraded' },
        ],
      };
    }

    if (fault === 'ddl-rename') {
      return {
        walRetainedMb: 0,
        walRetainedGb: 0,
        walFormula: 'No replication slot',
        slotInvalidated: false,
        diskFull: false,
        slotStatus: 'Not applicable',
        slotTone: 'fallback',
        searchState: 'Stalled (SQL column error)',
        searchTone: 'failed',
        domainIntent: 'No — raw row state only',
        domainTone: 'failed',
        recoveryNote: 'Poller SQL query fails immediately with undefined_column until query and sink mapping are updated.',
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'connector',
        statusLine: 'Polling + DDL column rename: poller SELECT fails with undefined_column; search index stalls.',
        rows: [
          { stage: '1. DDL', actor: 'Migration', outcome: 'Column renamed', detail: 'title renamed to display_title in catalog.', tone: 'degraded' },
          { stage: '2. Poll query', actor: 'Poller job', outcome: 'ERROR 42703', detail: 'SELECT title FROM catalog fails; :hwm freezes.', tone: 'failed' },
          { stage: '3. Coupling', actor: 'Search sink', outcome: 'Schema-coupled', detail: 'Downstream pipeline depends directly on table column names.', tone: 'failed' },
          { stage: '4. Recovery', actor: 'Operator', outcome: 'Patch + re-run', detail: 'Update SQL alias, redeploy poller, and re-scan from frozen :hwm.', tone: 'degraded' },
        ],
      };
    }

    if (fault === 'crash-mid-publish') {
      return {
        walRetainedMb: 0,
        walRetainedGb: 0,
        walFormula: 'No replication slot (re-polls from :hwm)',
        slotInvalidated: false,
        diskFull: false,
        slotStatus: 'Not applicable',
        slotTone: 'fallback',
        searchState: 'Consistent (at-least-once after restart)',
        searchTone: 'healthy',
        domainIntent: 'No — raw row state only',
        domainTone: 'failed',
        recoveryNote: 'Because :hwm is only saved after publishing, a crash replays the batch safely—provided search upserts are idempotent.',
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'none',
        statusLine: 'Polling + crash between DB write and publish: next poll retries from last :hwm; no lost update, no domain intent.',
        rows: [
          { stage: '1. DB commit', actor: 'PostgreSQL', outcome: 'Committed', detail: 'Row committed with updated_at timestamp.', tone: 'healthy' },
          { stage: '2. Crash', actor: 'Catalog API', outcome: 'No impact', detail: 'Poller reads persisted DB state independently of app process.', tone: 'healthy' },
          { stage: '3. Caveat', actor: 'Clock skew', outcome: 'Ordering hazard', detail: 'Long transactions may commit after :hwm advances past statement now().', tone: 'degraded' },
          { stage: '4. Deletes', actor: 'Search index', outcome: 'Blind to hard delete', detail: 'Still drops hard deletes unless soft-deleted.', tone: 'degraded' },
        ],
      };
    }

    return {
      walRetainedMb: 0,
      walRetainedGb: 0,
      walFormula: 'No replication slot (0 MB pinned)',
      slotInvalidated: false,
      diskFull: false,
      slotStatus: 'Not applicable',
      slotTone: 'fallback',
      searchState: 'Eventual (misses hard deletes)',
      searchTone: 'degraded',
      domainIntent: 'No — raw row state only',
      domainTone: 'failed',
      recoveryNote: 'Workable only when a read replica is available, deletes are soft-deleted, and polling lag is acceptable.',
      snapshotChunks,
      snapshotMinutes,
      snapshotLockNote,
      faultNode: 'none',
      statusLine: 'Polling steady state: 0 MB slot WAL retained, continuous replica query load, misses hard deletes, raw row state only.',
      rows: [
        { stage: '1. Query', actor: 'Read replica', outcome: 'Repeating tax', detail: 'Runs SELECT ... WHERE updated_at > :hwm every poll interval.', tone: 'degraded' },
        { stage: '2. Hard deletes', actor: 'Search index', outcome: 'Not captured', detail: 'Deleted rows vanish without leaving a tombstone event.', tone: 'failed' },
        { stage: '3. Ordering', actor: 'Timestamp', outcome: 'Fragile', detail: 'Multi-row transactions share now(); cannot group atomic commits.', tone: 'degraded' },
        { stage: '4. Domain intent', actor: 'Payload', outcome: 'Absent', detail: 'Emits full row snapshot, not business event type.', tone: 'failed' },
      ],
    };
  }

  // Log-based CDC + Outbox
  if (fault === 'consumer-paused-2h') {
    const slotInvalidated = !isUnlimited && pauseWalGb > capGb;
    const diskFull = (isUnlimited || capGb >= DISK_HEADROOM_GB) && pauseWalGb >= DISK_HEADROOM_GB;
    const effectiveRetainedGb = slotInvalidated ? Math.min(capGb, pauseWalGb) : pauseWalGb;

    if (diskFull) {
      return {
        walRetainedMb: pauseWalMb,
        walRetainedGb: pauseWalGb,
        walFormula: `${walRateMbPerMin} MB/min × ${PAUSE_MINUTES} min = ${formatMb(pauseWalMb)} (${formatGb(pauseWalGb)}) ≥ ${DISK_HEADROOM_GB}.0 GB headroom`,
        slotInvalidated: false,
        diskFull: true,
        slotStatus: 'Disk full — primary writes halted',
        slotTone: 'failed',
        searchState: 'Stalled (primary outage)',
        searchTone: 'failed',
        domainIntent: 'Yes — outbox events preserved in WAL',
        domainTone: 'healthy',
        recoveryNote: `Unbounded retention (${isUnlimited ? '-1' : `${capGb} GB`}) allowed pg_wal to exhaust the ${DISK_HEADROOM_GB} GB ASSUMPTION headroom. Drop the slot or expand disk immediately to restore writes, then run a ${snapshotMode === 'dblog-incremental' ? 'DBLog incremental' : 'full initial'} snapshot.`,
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'slot',
        statusLine: `CDC + Outbox + 2 hr pause: ${formatGb(pauseWalGb)} WAL hits ${DISK_HEADROOM_GB} GB disk headroom with cap ${isUnlimited ? '-1 (unlimited)' : `${capGb} GB`}. Primary disk full.`,
        rows: [
          { stage: '1. Pause', actor: 'Debezium connector', outcome: 'Stopped 120 min', detail: 'Slot restart_lsn freezes; PostgreSQL cannot recycle any newer WAL segments.', tone: 'failed' },
          { stage: '2. WAL growth', actor: 'pg_wal', outcome: `${formatGb(pauseWalGb)} retained`, detail: `Cluster-wide WAL (${walRateMbPerMin} MB/min × 120 min) fills ${DISK_HEADROOM_GB} GB free headroom.`, tone: 'failed' },
          { stage: '3. Slot cap', actor: 'max_slot_wal_keep_size', outcome: isUnlimited ? 'Disabled (-1)' : `${capGb} GB (> headroom)`, detail: 'PostgreSQL keeps pinning WAL instead of invalidating the slot.', tone: 'failed' },
          { stage: '4. Primary DB', actor: 'PostgreSQL', outcome: 'Writes halted', detail: 'Disk-full PANIC/read-only state stops checkout and catalog writes.', tone: 'failed' },
        ],
      };
    }

    if (slotInvalidated) {
      return {
        walRetainedMb: pauseWalMb,
        walRetainedGb: pauseWalGb,
        walFormula: `${walRateMbPerMin} MB/min × ${PAUSE_MINUTES} min = ${formatMb(pauseWalMb)} (${formatGb(pauseWalGb)}) > ${capGb}.0 GB cap`,
        slotInvalidated: true,
        diskFull: false,
        slotStatus: 'Slot invalidated (wal_status = lost)',
        slotTone: 'failed',
        searchState: 'Resync required (snapshot)',
        searchTone: 'failed',
        domainIntent: 'Yes — outbox intact; historical gap needs replay',
        domainTone: 'degraded',
        recoveryNote: `PostgreSQL invalidated the slot after passing ${capGb} GB to keep the primary alive (${DISK_HEADROOM_GB} GB headroom protected). Recreate slot and run ${snapshotMode === 'dblog-incremental' ? `DBLog incremental snapshot (${snapshotChunks} chunks, ${snapshotMinutes} min, zero global locks)` : `initial snapshot (${snapshotMinutes} min, snapshot/lock pressure)`}.`,
        snapshotChunks,
        snapshotMinutes,
        snapshotLockNote,
        faultNode: 'slot',
        statusLine: `CDC + Outbox + 2 hr pause: ${formatGb(pauseWalGb)} demanded exceeds ${capGb} GB cap. Slot invalidated; primary safe; resync required.`,
        rows: [
          { stage: '1. Pause', actor: 'Debezium connector', outcome: 'Stopped 120 min', detail: `Connector down while cluster generates ${walRateMbPerMin} MB/min WAL.`, tone: 'degraded' },
          { stage: '2. Cap hit', actor: 'max_slot_wal_keep_size', outcome: `Capped at ${capGb}.0 GB`, detail: `Projected ${formatGb(pauseWalGb)} crossed ${capGb}.0 GB; PG released WAL (≈${formatGb(effectiveRetainedGb)} max pinned).`, tone: 'degraded' },
          { stage: '3. Slot state', actor: 'pg_replication_slots', outcome: 'Invalidated (lost)', detail: 'wal_status = lost. Connector cannot resume from old LSN.', tone: 'failed' },
          { stage: '4. Primary vs Search', actor: 'Recovery', outcome: 'Primary up · Resync', detail: `OLTP stays healthy; search needs ${snapshotMode === 'dblog-incremental' ? 'DBLog watermark' : 'initial locked'} snapshot (${snapshotMinutes} min).`, tone: 'degraded' },
        ],
      };
    }

    return {
      walRetainedMb: pauseWalMb,
      walRetainedGb: pauseWalGb,
      walFormula: `${walRateMbPerMin} MB/min × ${PAUSE_MINUTES} min = ${formatMb(pauseWalMb)} (${formatGb(pauseWalGb)}) ≤ ${isUnlimited ? '∞' : `${capGb}.0 GB`} cap`,
      slotInvalidated: false,
      diskFull: false,
      slotStatus: 'Active / Retained (resumable)',
      slotTone: 'degraded',
      searchState: 'Consistent after catch-up',
      searchTone: 'degraded',
      domainIntent: 'Yes — outbox events preserved',
      domainTone: 'healthy',
      recoveryNote: `Retained WAL (${formatGb(pauseWalGb)}) stayed inside both the ${isUnlimited ? 'unlimited' : `${capGb} GB`} cap and ${DISK_HEADROOM_GB} GB disk headroom. When the connector restarts, pgoutput streams from restart_lsn with zero data loss.`,
      snapshotChunks,
      snapshotMinutes,
      snapshotLockNote,
      faultNode: 'slot',
      statusLine: `CDC + Outbox + 2 hr pause: ${formatGb(pauseWalGb)} WAL retained within cap. Slot intact; search consistent after catch-up.`,
      rows: [
        { stage: '1. Pause', actor: 'Debezium connector', outcome: 'Stopped 120 min', detail: 'Consumer offline; restart_lsn pauses while OLTP continues writing.', tone: 'degraded' },
        { stage: '2. WAL buffer', actor: 'pg_wal', outcome: `${formatGb(pauseWalGb)} retained`, detail: `Fits under cap (${isUnlimited ? '-1 unlimited' : `${capGb}.0 GB`}) and ${DISK_HEADROOM_GB}.0 GB disk headroom.`, tone: 'degraded' },
        { stage: '3. Resume', actor: 'pgoutput stream', outcome: 'Resumed at LSN', detail: 'Connector decodes all 2 hr of missed commits in commit order.', tone: 'healthy' },
        { stage: '4. Search', actor: 'Search index', outcome: 'Consistent after lag', detail: 'Idempotent LSN-gated upserts and tombstones restore exact parity.', tone: 'healthy' },
      ],
    };
  }

  if (fault === 'toast-update') {
    return {
      walRetainedMb: 0,
      walRetainedGb: 0,
      walFormula: 'Steady state (connector active; ~0 MB lag)',
      slotInvalidated: false,
      diskFull: false,
      slotStatus: 'Active (reserved)',
      slotTone: 'healthy',
      searchState: 'Corrupted (raw CDC) · Safe (outbox)',
      searchTone: 'failed',
      domainIntent: 'Yes — outbox bypasses TOAST bug',
      domainTone: 'healthy',
      recoveryNote: 'Raw table CDC without REPLICA IDENTITY FULL emits __debezium_unavailable_value for unchanged TOASTed columns. Fix raw CDC with REPLICA IDENTITY FULL (higher WAL volume) or sink merge guards; outbox rows are insert-only so they never emit TOAST placeholders.',
      snapshotChunks,
      snapshotMinutes,
      snapshotLockNote,
      faultNode: 'connector',
      statusLine: 'CDC + TOAST update: raw table CDC emits __debezium_unavailable_value placeholder; outbox table (INSERT-only) stays intact.',
      rows: [
        { stage: '1. Write', actor: 'PostgreSQL', outcome: 'Committed', detail: 'UPDATE catalog SET price_cents = 4900 leaves >2 KB description in pg_toast.', tone: 'healthy' },
        { stage: '2. Raw CDC decode', actor: 'pgoutput', outcome: 'Placeholder emitted', detail: 'Without REPLICA IDENTITY FULL, Debezium sends __debezium_unavailable_value.', tone: 'failed' },
        { stage: '3. Naive sink', actor: 'Search index', outcome: 'Corrupted field', detail: 'Overwriting full document replaces product description with placeholder token.', tone: 'failed' },
        { stage: '4. Outbox path', actor: 'EventRouter', outcome: 'Protected', detail: 'INSERT-only outbox emits explicit PriceChanged JSON with no TOAST update omission.', tone: 'healthy' },
      ],
    };
  }

  if (fault === 'ddl-rename') {
    return {
      walRetainedMb: 0,
      walRetainedGb: 0,
      walFormula: 'Steady state (slot keeps advancing or stalls on failure)',
      slotInvalidated: false,
      diskFull: false,
      slotStatus: 'Active (watch lag if task fails)',
      slotTone: 'degraded',
      searchState: 'Stalled (raw schema break) · Decoupled (outbox)',
      searchTone: 'degraded',
      domainIntent: 'Yes — outbox contract decoupled',
      domainTone: 'healthy',
      recoveryNote: 'Raw table CDC immediately emits remove(title)+add(display_title), violating BACKWARD_TRANSITIVE Schema Registry compatibility. Use expand-and-contract DDL migrations; outbox events keep their versioned schema intact.',
      snapshotChunks,
      snapshotMinutes,
      snapshotLockNote,
      faultNode: 'broker',
      statusLine: 'CDC + DDL column rename: raw CDC breaks Schema Registry BACKWARD compatibility; outbox contract shields downstream consumers.',
      rows: [
        { stage: '1. DDL', actor: 'Migration', outcome: 'Column renamed', detail: 'title → display_title breaks existing raw-table consumers.', tone: 'failed' },
        { stage: '2. Raw CDC topic', actor: 'Schema Registry', outcome: 'Compatibility error', detail: 'BACKWARD_TRANSITIVE rejects rename (appears as drop + incompatible add).', tone: 'failed' },
        { stage: '3. Outbox topic', actor: 'EventRouter', outcome: 'Unchanged contract', detail: 'Business table rename does not alter outbox event schema version.', tone: 'healthy' },
        { stage: '4. Safe pattern', actor: 'Expand/Contract', outcome: 'Required for raw', detail: 'Add nullable column → dual-write → backfill → switch readers → drop old.', tone: 'degraded' },
      ],
    };
  }

  if (fault === 'crash-mid-publish') {
    return {
      walRetainedMb: 0,
      walRetainedGb: 0,
      walFormula: 'Steady state (~0 MB pinned; WAL holds commit atomically)',
      slotInvalidated: false,
      diskFull: false,
      slotStatus: 'Active (reserved)',
      slotTone: 'healthy',
      searchState: 'Consistent (recovered from WAL)',
      searchTone: 'healthy',
      domainIntent: 'Yes — outbox row committed atomically',
      domainTone: 'healthy',
      recoveryNote: 'Because the catalog update and outbox INSERT share one PostgreSQL transaction, the crash after COMMIT cannot drop the event. Debezium reads the committed WAL record and publishes to Kafka exactly once (KIP-618).',
      snapshotChunks,
      snapshotMinutes,
      snapshotLockNote,
      faultNode: 'none',
      statusLine: 'CDC + Outbox + crash after DB commit: atomic transaction preserved event in WAL; search index stays consistent with domain intent.',
      rows: [
        { stage: '1. Single txn', actor: 'Catalog API + PG', outcome: 'Atomic COMMIT', detail: 'UPDATE catalog + INSERT INTO outbox commit together in one WAL transaction.', tone: 'healthy' },
        { stage: '2. App crash', actor: 'Catalog API', outcome: 'Recovered automatically', detail: 'Container dies before returning HTTP 200; app never talks to Kafka directly.', tone: 'healthy' },
        { stage: '3. Decode', actor: 'Debezium + EOS', outcome: 'Published', detail: 'pgoutput reads committed outbox row; EventRouter emits PriceChanged with aggregate_id key.', tone: 'healthy' },
        { stage: '4. Search', actor: 'Search index', outcome: 'Consistent', detail: 'Idempotent upsert keyed on source LSN applies the change once.', tone: 'healthy' },
      ],
    };
  }

  // Healthy steady state
  return {
    walRetainedMb: 0,
    walRetainedGb: 0,
    walFormula: 'Steady state (slot lag ≈ 0–5 MB while consumer keeps up)',
    slotInvalidated: false,
    diskFull: false,
    slotStatus: 'Active (reserved)',
    slotTone: 'healthy',
    searchState: 'Consistent',
    searchTone: 'healthy',
    domainIntent: 'Yes — domain events via outbox',
    domainTone: 'healthy',
    recoveryNote: `Healthy steady state. If a slot ever invalidates or a new sink joins, ${snapshotMode === 'dblog-incremental' ? `DBLog incremental snapshot backfills ${CATALOG_VARIANTS.toLocaleString('en-US')} variants in ${snapshotChunks} chunks (${snapshotMinutes} min) with zero global locks.` : `initial locked snapshot scans ${CATALOG_VARIANTS.toLocaleString('en-US')} variants in ~${snapshotMinutes} min with elevated snapshot/lock pressure.`}`,
    snapshotChunks,
    snapshotMinutes,
    snapshotLockNote,
    faultNode: 'none',
    statusLine: `CDC + Outbox steady state: slot active (~0 MB lag), search index consistent, domain intent preserved. Snapshot mode: ${snapshotMode}.`,
    rows: [
      { stage: '1. Write', actor: 'PostgreSQL', outcome: 'Atomic txn', detail: 'Business mutation + INSERT INTO outbox share one commit LSN.', tone: 'healthy' },
      { stage: '2. Slot / Decode', actor: 'pgoutput slot', outcome: 'Active (reserved)', detail: 'Streams committed changes in LSN order; heartbeat.interval.ms advances idle slots.', tone: 'healthy' },
      { stage: '3. Transform', actor: 'EventRouter / SMT', outcome: 'Shaped + tombstones', detail: 'Routes outbox events to domain topics; preserves null tombstones on deletes.', tone: 'healthy' },
      { stage: '4. Sinks', actor: 'Search / Cache / DW', outcome: 'Converged', detail: 'Idempotent consumers gate upserts by LSN and translate tombstones to deletes.', tone: 'healthy' },
    ],
  };
}

const LAB_CSS = `
.sp-cdc-lab {
  margin: 1.8rem 0;
  padding: 20px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
}
.sp-cdc-head {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--sp-border);
}
.sp-cdc-kicker {
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sp-accent);
  margin: 0 0 4px;
}
.sp-cdc-title {
  margin: 0 0 4px;
  font-size: 1.25rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}
.sp-cdc-sub {
  margin: 0;
  font-size: 0.88rem;
  color: var(--sp-ink-secondary);
  max-width: 68ch;
}
.sp-cdc-controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}
@media (max-width: 820px) {
  .sp-cdc-controls { grid-template-columns: minmax(0, 1fr); }
}
.sp-cdc-fieldset {
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-cdc-legend {
  padding: 0 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-cdc-radio-list {
  display: grid;
  gap: 8px;
  margin-top: 8px;
}
.sp-cdc-radio-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface);
  cursor: pointer;
}
.sp-cdc-radio-item[data-sp-selected="true"] {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
}
.sp-cdc-radio-item input[type="radio"] {
  margin-top: 3px;
  accent-color: var(--sp-accent);
  flex-shrink: 0;
}
.sp-cdc-radio-title {
  display: block;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--sp-ink);
  line-height: 1.3;
}
.sp-cdc-radio-desc {
  display: block;
  margin-top: 2px;
  font-size: 0.77rem;
  color: var(--sp-ink-secondary);
  line-height: 1.35;
}
.sp-cdc-params {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
}
@media (max-width: 820px) {
  .sp-cdc-params { grid-template-columns: minmax(0, 1fr); }
}
.sp-cdc-param-box {
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  padding: 12px 14px;
  min-width: 0;
}
.sp-cdc-label {
  display: block;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
  margin-bottom: 6px;
}
.sp-cdc-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sp-cdc-input {
  width: 100%;
  min-width: 0;
  padding: 6px 10px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-family: var(--sp-font-mono);
  font-size: 0.9rem;
  font-weight: 600;
}
.sp-cdc-unit {
  font-family: var(--sp-font-mono);
  font-size: 0.76rem;
  color: var(--sp-ink-secondary);
  white-space: nowrap;
}
.sp-cdc-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.sp-cdc-preset {
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink-secondary);
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 600;
}
.sp-cdc-preset[aria-pressed="true"] {
  border-color: var(--sp-accent);
  background: var(--sp-accent);
  color: var(--sp-bg);
}
.sp-cdc-hint {
  margin: 6px 0 0;
  font-size: 0.75rem;
  color: var(--sp-ink-secondary);
  line-height: 1.4;
}
.sp-cdc-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}
@media (max-width: 820px) {
  .sp-cdc-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 460px) {
  .sp-cdc-metrics { grid-template-columns: minmax(0, 1fr); }
}
.sp-cdc-metric {
  padding: 11px 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-cdc-metric-label {
  font-family: var(--sp-font-mono);
  font-size: 0.69rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-cdc-metric-value {
  margin-top: 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.94rem;
  font-weight: 700;
  color: var(--sp-ink);
  overflow-wrap: anywhere;
}
.sp-cdc-metric-sub {
  margin-top: 3px;
  font-size: 0.74rem;
  color: var(--sp-ink-secondary);
  line-height: 1.35;
}
.sp-cdc-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-family: var(--sp-font-mono);
  font-size: 0.74rem;
  font-weight: 700;
  border: 1px solid transparent;
}
.sp-cdc-badge[data-sp-tone="healthy"] {
  background: var(--sp-status-healthy-soft);
  color: var(--sp-diff-add-ink);
  border-color: var(--sp-status-healthy);
}
.sp-cdc-badge[data-sp-tone="failed"] {
  background: var(--sp-status-failed-soft);
  color: var(--sp-diff-rm-ink);
  border-color: var(--sp-status-failed);
}
.sp-cdc-badge[data-sp-tone="degraded"] {
  background: var(--sp-status-degraded-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-degraded);
}
.sp-cdc-badge[data-sp-tone="fallback"] {
  background: var(--sp-status-fallback-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-fallback);
}
.sp-cdc-status-bar {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 0.82rem;
  color: var(--sp-ink);
}
.sp-cdc-btn {
  padding: 5px 11px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
}
.sp-cdc-btn:hover {
  border-color: var(--sp-accent);
}
.sp-cdc-diagram-wrap {
  margin-top: 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-bg);
  overflow-x: auto;
  padding: 12px;
}
.sp-cdc-diagram-wrap svg {
  display: block;
  width: 100%;
  min-width: 620px;
  height: auto;
}
.sp-cdc-meter {
  margin-top: 12px;
  padding: 11px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-cdc-meter-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--sp-font-mono);
  font-size: 0.74rem;
  color: var(--sp-ink-secondary);
  margin-bottom: 6px;
}
.sp-cdc-bar-track {
  position: relative;
  height: 14px;
  border-radius: 999px;
  background: var(--sp-border);
  overflow: hidden;
}
.sp-cdc-bar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 150ms ease;
}
.sp-cdc-bar-fill[data-sp-tone="healthy"] { background: var(--sp-status-healthy); }
.sp-cdc-bar-fill[data-sp-tone="degraded"] { background: var(--sp-status-degraded); }
.sp-cdc-bar-fill[data-sp-tone="failed"] { background: var(--sp-status-failed); }
.sp-cdc-bar-fill[data-sp-tone="fallback"] { background: var(--sp-status-fallback); }
.sp-cdc-cap-marker {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--sp-ink);
}
.sp-cdc-table-wrap {
  margin-top: 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
  overflow-x: auto;
}
.sp-cdc-lab .sp-cdc-table {
  width: 100%;
  min-width: 620px;
  border-collapse: collapse;
  font-size: 0.82rem;
  line-height: 1.45;
  margin: 0;
  display: table;
}
.sp-cdc-lab .sp-cdc-table th,
.sp-cdc-lab .sp-cdc-table td {
  padding: 8px 10px;
  border-top: 1px solid var(--sp-border);
  text-align: left;
  vertical-align: top;
}
.sp-cdc-lab .sp-cdc-table thead th {
  border-top: none;
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sp-ink-secondary);
}
.sp-cdc-recovery {
  margin-top: 12px;
  padding: 11px 14px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  font-size: 0.83rem;
  line-height: 1.5;
  color: var(--sp-ink);
}
.sp-cdc-assumptions {
  margin: 12px 0 0;
  font-size: 0.76rem;
  color: var(--sp-ink-secondary);
  line-height: 1.5;
}
`;

export default function CdcPipelineLab() {
  const headingId = useId();
  const patternGroupId = useId();
  const faultGroupId = useId();
  const walInputId = useId();
  const capInputId = useId();
  const snapGroupId = useId();
  const arrowId = useId();
  const tableWrapRef = useRef<HTMLDivElement | null>(null);

  const [pattern, setPattern] = useState<PatternId>('cdc-outbox');
  const [fault, setFault] = useState<FaultId>('consumer-paused-2h');
  const [walRateDraft, setWalRateDraft] = useState<string>('250');
  const [capDraft, setCapDraft] = useState<string>('20');
  const [snapshotMode, setSnapshotMode] = useState<SnapshotMode>('dblog-incremental');

  const walRateMbPerMin = parseDraftNumber(walRateDraft, 250, 1, 10_000);
  const parsedCap = parseCapDraft(capDraft);
  const capGb = parsedCap.valueGb;

  const result = useMemo(
    () => simulate(pattern, fault, walRateMbPerMin, capGb, snapshotMode),
    [pattern, fault, walRateMbPerMin, capGb, snapshotMode],
  );

  const barScaleGb = Math.max(DISK_HEADROOM_GB, capGb > 0 ? capGb * 1.15 : 0, result.walRetainedGb * 1.1, 50);
  const fillPct = Math.min(100, (result.walRetainedGb / barScaleGb) * 100);
  const capPct = capGb > 0 ? Math.min(100, (capGb / barScaleGb) * 100) : null;
  const headroomPct = Math.min(100, (DISK_HEADROOM_GB / barScaleGb) * 100);

  function resetAll() {
    setPattern('cdc-outbox');
    setFault('consumer-paused-2h');
    setWalRateDraft('250');
    setCapDraft('20');
    setSnapshotMode('dblog-incremental');
    if (tableWrapRef.current) {
      tableWrapRef.current.scrollLeft = 0;
    }
  }

  const nodeFill = (id: SimResult['faultNode']) =>
    result.faultNode === id ? 'var(--sp-status-failed-soft)' : 'var(--sp-surface)';
  const nodeStroke = (id: SimResult['faultNode']) =>
    result.faultNode === id ? 'var(--sp-status-failed)' : 'var(--sp-border-strong)';

  const thirdBoxLabel =
    pattern === 'cdc-outbox'
      ? 'Replication slot'
      : pattern === 'polling'
        ? 'Read replica'
        : 'App publish';
  const fourthBoxLabel =
    pattern === 'cdc-outbox'
      ? 'Debezium + SMT'
      : pattern === 'polling'
        ? 'Poller (:hwm)'
        : 'Kafka producer';

  return (
    <section
      className="sp-cdc-lab"
      data-sp-cdc-lab
      data-sp-pattern={pattern}
      data-sp-fault={fault}
      data-sp-slot-invalidated={String(result.slotInvalidated)}
      data-sp-disk-full={String(result.diskFull)}
      data-sp-wal-gb={result.walRetainedGb.toFixed(1)}
      data-sp-consistency={result.searchState}
      data-sp-domain-intent={result.domainIntent}
      data-sp-snapshot-mode={snapshotMode}
      aria-labelledby={headingId}
    >
      <style>{LAB_CSS}</style>

      <div className="sp-cdc-head">
        <p className="sp-cdc-kicker">Interactive lab</p>
        <h3 id={headingId} className="sp-cdc-title">
          CDC WAL Slot &amp; Snapshot Simulator
        </h3>
        <p className="sp-cdc-sub">
          Toggle capture pattern, inject a fault, and tune PostgreSQL WAL generation and{' '}
          <code>max_slot_wal_keep_size</code>. Inspect exact WAL disk retained over a 2-hour pause, slot invalidation vs disk-full behavior, search-index consistency, and domain-intent preservation.
        </p>
      </div>

      <div className="sp-cdc-controls">
        <fieldset className="sp-cdc-fieldset" aria-labelledby={patternGroupId}>
          <legend id={patternGroupId} className="sp-cdc-legend">
            1. Capture pattern
          </legend>
          <div className="sp-cdc-radio-list">
            {PATTERNS.map((item) => (
              <label
                key={item.id}
                className="sp-cdc-radio-item"
                data-sp-selected={pattern === item.id ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name={`sp-cdc-pattern-${patternGroupId}`}
                  checked={pattern === item.id}
                  onChange={() => setPattern(item.id)}
                />
                <span>
                  <span className="sp-cdc-radio-title">{item.label}</span>
                  <span className="sp-cdc-radio-desc">{item.short}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="sp-cdc-fieldset" aria-labelledby={faultGroupId}>
          <legend id={faultGroupId} className="sp-cdc-legend">
            2. Inject fault
          </legend>
          <div className="sp-cdc-radio-list">
            {FAULTS.map((item) => (
              <label
                key={item.id}
                className="sp-cdc-radio-item"
                data-sp-selected={fault === item.id ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name={`sp-cdc-fault-${faultGroupId}`}
                  checked={fault === item.id}
                  onChange={() => setFault(item.id)}
                />
                <span>
                  <span className="sp-cdc-radio-title">{item.label}</span>
                  <span className="sp-cdc-radio-desc">{item.short}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="sp-cdc-params">
        <div className="sp-cdc-param-box">
          <label htmlFor={walInputId} className="sp-cdc-label">
            Cluster WAL rate
          </label>
          <div className="sp-cdc-input-row">
            <input
              id={walInputId}
              type="text"
              inputMode="decimal"
              className="sp-cdc-input"
              value={walRateDraft}
              onChange={(ev) => setWalRateDraft(ev.currentTarget.value)}
              aria-describedby={`${walInputId}-hint`}
            />
            <span className="sp-cdc-unit">MB/min</span>
          </div>
          <div className="sp-cdc-presets" role="group" aria-label="WAL generation rate presets">
            {WAL_PRESETS.map((rate) => (
              <button
                key={rate}
                type="button"
                className="sp-cdc-preset"
                aria-pressed={walRateMbPerMin === rate}
                onClick={() => setWalRateDraft(String(rate))}
              >
                {rate}
              </button>
            ))}
          </div>
          <p id={`${walInputId}-hint`} className="sp-cdc-hint">
            2 hr (120 min) total: <strong>{formatMb(walRateMbPerMin * PAUSE_MINUTES)}</strong> ({formatGb((walRateMbPerMin * PAUSE_MINUTES) / 1000)} SI).
          </p>
        </div>

        <div className="sp-cdc-param-box">
          <label htmlFor={capInputId} className="sp-cdc-label">
            max_slot_wal_keep_size
          </label>
          <div className="sp-cdc-input-row">
            <input
              id={capInputId}
              type="text"
              inputMode="decimal"
              className="sp-cdc-input"
              value={capDraft}
              onChange={(ev) => setCapDraft(ev.currentTarget.value)}
              aria-describedby={`${capInputId}-hint`}
            />
            <span className="sp-cdc-unit">GB</span>
          </div>
          <div className="sp-cdc-presets" role="group" aria-label="Slot WAL cap presets">
            {CAP_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className="sp-cdc-preset"
                aria-pressed={capDraft.trim() === preset.value}
                onClick={() => setCapDraft(preset.value)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <p id={`${capInputId}-hint`} className="sp-cdc-hint">
            Use <code>-1</code> for PostgreSQL default (unlimited). Primary free headroom: <strong>{DISK_HEADROOM_GB} GB</strong> (ASSUMPTION).
          </p>
        </div>

        <div className="sp-cdc-param-box" role="group" aria-labelledby={snapGroupId}>
          <span id={snapGroupId} className="sp-cdc-label">
            Recovery / backfill snapshot
          </span>
          <div className="sp-cdc-presets" style={{ marginTop: 4 }}>
            <button
              type="button"
              className="sp-cdc-preset"
              aria-pressed={snapshotMode === 'dblog-incremental'}
              onClick={() => setSnapshotMode('dblog-incremental')}
            >
              DBLog incremental
            </button>
            <button
              type="button"
              className="sp-cdc-preset"
              aria-pressed={snapshotMode === 'initial-locked'}
              onClick={() => setSnapshotMode('initial-locked')}
            >
              Initial snapshot
            </button>
          </div>
          <p className="sp-cdc-hint">{result.snapshotLockNote}</p>
        </div>
      </div>

      <div className="sp-cdc-status-bar">
        <span role="status" aria-live="polite" data-sp-live-status>
          {result.statusLine}
        </span>
        <button type="button" className="sp-cdc-btn" onClick={resetAll}>
          Reset defaults
        </button>
      </div>

      <div className="sp-cdc-metrics">
        <div className="sp-cdc-metric" data-sp-metric="wal-retained">
          <div className="sp-cdc-metric-label">WAL disk retained</div>
          <div className="sp-cdc-metric-value">{formatGb(result.walRetainedGb)}</div>
          <div className="sp-cdc-metric-sub">{result.walFormula}</div>
        </div>
        <div className="sp-cdc-metric" data-sp-metric="slot-status">
          <div className="sp-cdc-metric-label">Slot / disk verdict</div>
          <div className="sp-cdc-metric-value">
            <span className="sp-cdc-badge" data-sp-tone={result.slotTone}>
              {result.slotStatus}
            </span>
          </div>
          <div className="sp-cdc-metric-sub">
            {capGb < 0 ? 'Cap: -1 (unlimited)' : `Cap: ${capGb} GB`} · Headroom: {DISK_HEADROOM_GB} GB
          </div>
        </div>
        <div className="sp-cdc-metric" data-sp-metric="search-consistency">
          <div className="sp-cdc-metric-label">Search-index consistency</div>
          <div className="sp-cdc-metric-value">
            <span className="sp-cdc-badge" data-sp-tone={result.searchTone}>
              {result.searchState}
            </span>
          </div>
          <div className="sp-cdc-metric-sub">Catalog → search index mirror</div>
        </div>
        <div className="sp-cdc-metric" data-sp-metric="domain-intent">
          <div className="sp-cdc-metric-label">Domain intent preserved</div>
          <div className="sp-cdc-metric-value">
            <span className="sp-cdc-badge" data-sp-tone={result.domainTone}>
              {result.domainIntent}
            </span>
          </div>
          <div className="sp-cdc-metric-sub">Business event vs raw row</div>
        </div>
      </div>

      <div className="sp-cdc-meter" aria-label="WAL retention compared to slot cap and disk headroom">
        <div className="sp-cdc-meter-head">
          <span>
            pg_wal slot retention: <strong>{formatGb(result.walRetainedGb)}</strong> ({formatMb(result.walRetainedMb)})
          </span>
          <span>
            {capGb < 0 ? 'No slot cap (-1)' : `Slot cap: ${capGb}.0 GB`} · Free disk headroom: {DISK_HEADROOM_GB}.0 GB
          </span>
        </div>
        <div className="sp-cdc-bar-track">
          <div
            className="sp-cdc-bar-fill"
            data-sp-tone={result.diskFull || result.slotInvalidated ? 'failed' : result.walRetainedGb > 0 ? 'degraded' : 'healthy'}
            style={{ width: `${fillPct}%` }}
          />
          {capPct !== null && (
            <div
              className="sp-cdc-cap-marker"
              style={{ left: `${capPct}%` }}
              title={`max_slot_wal_keep_size = ${capGb} GB`}
            />
          )}
          <div
            className="sp-cdc-cap-marker"
            style={{ left: `${headroomPct}%`, background: 'var(--sp-status-failed)' }}
            title={`Disk headroom = ${DISK_HEADROOM_GB} GB`}
          />
        </div>
      </div>

      <div
        className="sp-cdc-diagram-wrap"
        role="region"
        tabIndex={0}
        aria-label="Pipeline diagram showing where the selected fault affects replication and search sync"
      >
        <svg viewBox="0 0 760 118" role="img" aria-label="CDC pipeline flow diagram">
          <defs>
            <marker
              id={arrowId}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--sp-ink-secondary)" />
            </marker>
          </defs>

          {[
            { x: 10, id: 'app' as const, top: 'Catalog API', sub: 'Write path' },
            { x: 138, id: 'db' as const, top: 'PostgreSQL', sub: pattern === 'cdc-outbox' ? 'Tables + outbox' : 'Catalog table' },
            { x: 266, id: 'slot' as const, top: thirdBoxLabel, sub: pattern === 'cdc-outbox' ? 'pgoutput WAL' : pattern === 'polling' ? 'updated_at idx' : 'separate call' },
            { x: 394, id: 'connector' as const, top: fourthBoxLabel, sub: pattern === 'cdc-outbox' ? 'LSN + chunks' : pattern === 'polling' ? 'SQL SELECT' : 'no atomicity' },
            { x: 522, id: 'broker' as const, top: 'Kafka topics', sub: 'Registry / keys' },
            { x: 646, id: 'sink' as const, top: 'Search index', sub: 'Cache + DW' },
          ].map((box, i, arr) => (
            <g key={box.x}>
              <rect
                x={box.x}
                y="22"
                width="104"
                height="66"
                rx="8"
                fill={nodeFill(box.id)}
                stroke={nodeStroke(box.id)}
                strokeWidth={result.faultNode === box.id ? 2.5 : 1.4}
              />
              <text
                x={box.x + 52}
                y="49"
                textAnchor="middle"
                fill="var(--sp-ink)"
                fontSize="11"
                fontWeight="700"
                fontFamily="var(--sp-font-sans)"
              >
                {box.top}
              </text>
              <text
                x={box.x + 52}
                y="67"
                textAnchor="middle"
                fill="var(--sp-ink-secondary)"
                fontSize="9.5"
                fontFamily="var(--sp-font-mono)"
              >
                {box.sub}
              </text>
              {i < arr.length - 1 && (
                <line
                  x1={box.x + 104}
                  y1="55"
                  x2={arr[i + 1]!.x - 2}
                  y2="55"
                  stroke="var(--sp-ink-secondary)"
                  strokeWidth="1.5"
                  markerEnd={`url(#${arrowId})`}
                />
              )}
            </g>
          ))}
        </svg>
      </div>

      <div
        ref={tableWrapRef}
        className="sp-cdc-table-wrap"
        role="region"
        tabIndex={0}
        aria-label="Step-by-step consequence trace for the active capture pattern and fault"
      >
        <table className="sp-cdc-table">
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col">Component</th>
              <th scope="col">Outcome</th>
              <th scope="col">Mechanism &amp; impact</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row) => (
              <tr key={row.stage}>
                <td><strong>{row.stage}</strong></td>
                <td style={{ fontFamily: 'var(--sp-font-mono)', fontSize: '0.79rem', whiteSpace: 'nowrap' }}>{row.actor}</td>
                <td>
                  <span className="sp-cdc-badge" data-sp-tone={row.tone}>
                    {row.outcome}
                  </span>
                </td>
                <td>{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sp-cdc-recovery">
        <strong>Recovery &amp; design note:</strong> {result.recoveryNote}
      </div>

      <p className="sp-cdc-assumptions">
        <strong>ASSUMPTION:</strong> Offline deterministic model using SI units (<code>1 GB = 1,000 MB</code>), a fixed 120-minute (2 hr) consumer pause, <code>{DISK_HEADROOM_GB} GB</code> free primary <code>pg_wal</code> headroom, and Northloom&apos;s <code>{CATALOG_VARIANTS.toLocaleString('en-US')}</code> catalog variants chunked at <code>{CHUNK_ROWS.toLocaleString('en-US')}</code> rows/chunk. PostgreSQL&apos;s <code>max_slot_wal_keep_size</code> default is <code>-1</code> (unlimited) per official PostgreSQL runtime replication docs.
      </p>
    </section>
  );
}
