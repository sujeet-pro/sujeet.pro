import { useId, useMemo, useState } from 'react';

type TraceId =
  | 'stale-after-return'
  | 'causal-reply-inversion'
  | 'lost-own-write'
  | 'concurrent-diverge';

type ModelId =
  | 'linearizable'
  | 'sequential'
  | 'causal'
  | 'read-your-writes'
  | 'eventual';

type ProfileId = 'pc-ec' | 'pc-el' | 'pa-el' | 'pa-ec';

interface TraceOperation {
  id: string;
  client: 'Client A' | 'Client B' | 'Client C' | 'Client D';
  kind: 'write' | 'read';
  label: string;
  start: number;
  end: number;
  note: string;
}

interface ModelVerdict {
  id: ModelId;
  name: string;
  allowed: boolean;
  reason: string;
}

interface ExecutionTrace {
  id: TraceId;
  title: string;
  short: string;
  initialValue: string;
  maxTick: number;
  summary: string;
  operations: TraceOperation[];
  verdicts: ModelVerdict[];
}

interface PacelcState {
  branchLabel: string;
  availability: string;
  availabilityTone: 'healthy' | 'degraded' | 'failed';
  latencyPath: string;
  latencyBand: string;
  staleRisk: string;
  staleTone: 'healthy' | 'degraded' | 'failed';
  explanation: string;
}

interface PacelcProfile {
  id: ProfileId;
  label: string;
  examples: string;
  short: string;
  northloomFit: string;
  healthy: PacelcState;
  partitioned: PacelcState;
}

const TRACES: ExecutionTrace[] = [
  {
    id: 'stale-after-return',
    title: 'Stale read after completed write',
    short: 'A writes stock=0 and finishes. B starts later and reads 1. C later reads 0.',
    initialValue: 'stock = 1',
    maxTick: 8,
    summary:
      'Because Client B started strictly after Client A completed, real-time order requires B to observe 0. Yet a single global order [R_B(1), W_A(0), R_C(0)] preserves every client program order, so Sequential and Causal consistency still accept the trace.',
    operations: [
      {
        id: 'op-a1',
        client: 'Client A',
        kind: 'write',
        label: 'W(stock, 0) → ok',
        start: 0,
        end: 2,
        note: 'Committed on primary at t=2.',
      },
      {
        id: 'op-b1',
        client: 'Client B',
        kind: 'read',
        label: 'R(stock) → 1',
        start: 3,
        end: 5,
        note: 'Started after A returned, read lagging replica.',
      },
      {
        id: 'op-c1',
        client: 'Client C',
        kind: 'read',
        label: 'R(stock) → 0',
        start: 6,
        end: 7.5,
        note: 'Replica caught up; reads converged value.',
      },
    ],
    verdicts: [
      {
        id: 'linearizable',
        name: 'Linearizable',
        allowed: false,
        reason: 'B began at t=3 (after A finished at t=2) yet returned pre-write value 1.',
      },
      {
        id: 'sequential',
        name: 'Sequential',
        allowed: true,
        reason: 'Global order [R_B(1), W_A(0), R_C(0)] satisfies each client program order.',
      },
      {
        id: 'causal',
        name: 'Causal',
        allowed: true,
        reason: 'No read-from or program-order dependency links W_A(0) to R_B(1).',
      },
      {
        id: 'read-your-writes',
        name: 'Read-Your-Writes',
        allowed: true,
        reason: 'Applies per session to a client own writes; B never wrote stock.',
      },
      {
        id: 'eventual',
        name: 'Eventual',
        allowed: true,
        reason: 'No further writes occur and later reads converge to 0; SEC adds deterministic CRDT merge.',
      },
    ],
  },
  {
    id: 'causal-reply-inversion',
    title: 'Causal reply inversion',
    short: 'A posts m1. B reads m1 and writes reply r1. C reads r1, then sees m=null.',
    initialValue: 'm = null, r = null',
    maxTick: 8,
    summary:
      'A read-from chain (W_A(m1) → R_B(m1) → W_B(r1) → R_C(r1)) forces m1 to precede r1 causally. Client C observing r1 before seeing m1 forms a causal cycle, violating Causal, Sequential, and Linearizable guarantees while still satisfying Read-Your-Writes and Eventual consistency.',
    operations: [
      {
        id: 'op-ca1',
        client: 'Client A',
        kind: 'write',
        label: 'W(m, "m1")',
        start: 0,
        end: 1.5,
        note: 'Original thread message posted.',
      },
      {
        id: 'op-cb1',
        client: 'Client B',
        kind: 'read',
        label: 'R(m) → "m1"',
        start: 2,
        end: 3,
        note: 'Reads m1 before replying.',
      },
      {
        id: 'op-cb2',
        client: 'Client B',
        kind: 'write',
        label: 'W(r, "r1")',
        start: 3.2,
        end: 4.5,
        note: 'Causally dependent on m1.',
      },
      {
        id: 'op-cc1',
        client: 'Client C',
        kind: 'read',
        label: 'R(r) → "r1"',
        start: 5,
        end: 6,
        note: 'Sees reply r1 first.',
      },
      {
        id: 'op-cc2',
        client: 'Client C',
        kind: 'read',
        label: 'R(m) → null',
        start: 6.2,
        end: 7.5,
        note: 'Then misses original message m1.',
      },
    ],
    verdicts: [
      {
        id: 'linearizable',
        name: 'Linearizable',
        allowed: false,
        reason: 'Violates real-time order and causality between m1 and r1.',
      },
      {
        id: 'sequential',
        name: 'Sequential',
        allowed: false,
        reason: 'No single total order satisfies B (R(m1) before W(r1)) and C (R(r1) before R_C(m)→null).',
      },
      {
        id: 'causal',
        name: 'Causal',
        allowed: false,
        reason: 'C observes causally dependent reply r1 without its cause m1.',
      },
      {
        id: 'read-your-writes',
        name: 'Read-Your-Writes',
        allowed: true,
        reason: 'C wrote neither m1 nor r1; session write visibility does not catch cross-client causality.',
      },
      {
        id: 'eventual',
        name: 'Eventual',
        allowed: true,
        reason: 'Eventually all replicas receive both m1 and r1; intermediate order is unconstrained (SEC adds deterministic CRDT merge).',
      },
    ],
  },
  {
    id: 'lost-own-write',
    title: 'Lost own write (stale refresh)',
    short: 'A updates email to new, refreshes and reads old from a lagging follower, then reads new.',
    initialValue: 'email = "old"',
    maxTick: 8.5,
    summary:
      'Because the stale read occurs in the same client session after its own completed write, every ordering model from Read-Your-Writes up to Linearizability rejects this execution. Only unconstrained Eventual consistency permits it because replicas converge later.',
    operations: [
      {
        id: 'op-la1',
        client: 'Client A',
        kind: 'write',
        label: 'W(email, "new")',
        start: 0,
        end: 2,
        note: 'Accepted by primary leader.',
      },
      {
        id: 'op-la2',
        client: 'Client A',
        kind: 'read',
        label: 'R(email) → "old"',
        start: 3,
        end: 4.5,
        note: 'Routed to lagging async follower.',
      },
      {
        id: 'op-la3',
        client: 'Client A',
        kind: 'read',
        label: 'R(email) → "new"',
        start: 6.5,
        end: 8,
        note: 'Follower finished replaying WAL.',
      },
    ],
    verdicts: [
      {
        id: 'linearizable',
        name: 'Linearizable',
        allowed: false,
        reason: 'Read at t=3 started after write finished at t=2 and returned old.',
      },
      {
        id: 'sequential',
        name: 'Sequential',
        allowed: false,
        reason: 'Violates Client A own program order W("new") → R("old").',
      },
      {
        id: 'causal',
        name: 'Causal',
        allowed: false,
        reason: 'Program order inside Client A creates a causal edge W("new") → R("old").',
      },
      {
        id: 'read-your-writes',
        name: 'Read-Your-Writes',
        allowed: false,
        reason: 'Client A failed to observe its own completed write.',
      },
      {
        id: 'eventual',
        name: 'Eventual',
        allowed: true,
        reason: 'Replicas converge to "new" by t=6.5; temporary regression is allowed (SEC adds deterministic CRDT merge).',
      },
    ],
  },
  {
    id: 'concurrent-diverge',
    title: 'Concurrent write divergence',
    short: 'A writes jacket and B writes boots concurrently. C reads jacket→boots; D reads boots→jacket.',
    initialValue: 'cart = ""',
    maxTick: 9,
    summary:
      'Because W_A and W_B overlap in time with no causal edge between them, Causal consistency allows Client C and Client D to observe opposite orders. Linearizability and Sequential consistency forbid the split observation because no single global order matches both readers.',
    operations: [
      {
        id: 'op-da1',
        client: 'Client A',
        kind: 'write',
        label: 'W(cart, "jacket")',
        start: 0.5,
        end: 3.5,
        note: 'Concurrent with Client B.',
      },
      {
        id: 'op-db1',
        client: 'Client B',
        kind: 'write',
        label: 'W(cart, "boots")',
        start: 0.5,
        end: 3.5,
        note: 'Concurrent with Client A.',
      },
      {
        id: 'op-dc1',
        client: 'Client C',
        kind: 'read',
        label: 'R → "jacket"',
        start: 4.5,
        end: 5.5,
        note: 'Replica 1 applied A first.',
      },
      {
        id: 'op-dc2',
        client: 'Client C',
        kind: 'read',
        label: 'R → "boots"',
        start: 6,
        end: 7,
        note: 'Replica 1 applied B second.',
      },
      {
        id: 'op-dd1',
        client: 'Client D',
        kind: 'read',
        label: 'R → "boots"',
        start: 4.5,
        end: 5.5,
        note: 'Replica 2 applied B first.',
      },
      {
        id: 'op-dd2',
        client: 'Client D',
        kind: 'read',
        label: 'R → "jacket"',
        start: 6,
        end: 7,
        note: 'Replica 2 applied A second.',
      },
    ],
    verdicts: [
      {
        id: 'linearizable',
        name: 'Linearizable',
        allowed: false,
        reason: 'No single linearization order lets C see jacket→boots while D sees boots→jacket.',
      },
      {
        id: 'sequential',
        name: 'Sequential',
        allowed: false,
        reason: 'Different clients disagree on the global order of W_A and W_B.',
      },
      {
        id: 'causal',
        name: 'Causal',
        allowed: true,
        reason: 'W_A and W_B are concurrent (unrelated); causal consistency permits divergent orders. Convergence requires a merge rule or CRDT (Causal+).',
      },
      {
        id: 'read-your-writes',
        name: 'Read-Your-Writes',
        allowed: true,
        reason: 'Neither writer read back an older state.',
      },
      {
        id: 'eventual',
        name: 'Eventual',
        allowed: true,
        reason: 'Once updates stop and anti-entropy runs (t=9), both replicas converge; SEC adds deterministic CRDT merge.',
      },
    ],
  },
];

const PROFILES: PacelcProfile[] = [
  {
    id: 'pc-ec',
    label: 'PC/EC (CP partition, EC normal)',
    examples: 'Spanner, etcd (default), CockroachDB, DynamoDB (ConsistentRead / MRSC)',
    short: 'Refuses minority-side ops on partition; coordinates on every write/read normally.',
    northloomFit: 'Inventory decrements, checkout reservations, unique coupon redemptions.',
    healthy: {
      branchLabel: 'Else (E) — Normal network',
      availability: 'All nodes accept R/W via quorum leader',
      availabilityTone: 'healthy',
      latencyPath: 'Client → leader → synchronous quorum ack (+ commit-wait on Spanner)',
      latencyBand: 'ASSUMPTION: ~1–5 ms intra-region; 40–150 ms cross-region RTT',
      staleRisk: 'None (linearizable / strictly serializable)',
      staleTone: 'healthy',
      explanation:
        'Zero partitions does not remove physics: every write waits for a quorum round trip, and linearizable reads confirm leadership (ReadIndex / lease / quorum) before replying.',
    },
    partitioned: {
      branchLabel: 'Partition (P) — Network split active',
      availability: 'Minority side rejects or blocks; majority stays available',
      availabilityTone: 'failed',
      latencyPath: 'Majority follows normal quorum path; minority times out / returns error',
      latencyBand: 'Minority: fail fast at timeout (never infinite retry loop)',
      staleRisk: 'None (minority refuses to serve stale values)',
      staleTone: 'healthy',
      explanation:
        'Under Gilbert-Lynch definitions, rejecting requests on the minority side forfeits total Availability (A) to keep linearizability (C) intact.',
    },
  },
  {
    id: 'pc-el',
    label: 'PC/EL (CP/EL — CP partition, EL normal)',
    examples: 'ZooKeeper (default reads without sync), PNUTS, Cosmos DB (bounded staleness)',
    short: 'Writes require quorum on partition; normal reads serve locally without waiting for leader.',
    northloomFit: 'Configuration snapshots, feature flags, session-tolerant metadata reads.',
    healthy: {
      branchLabel: 'Else (E) — Normal network',
      availability: 'All nodes accept reads locally; writes route to leader quorum',
      availabilityTone: 'healthy',
      latencyPath: 'Reads: local replica only · Writes: synchronous quorum ack',
      latencyBand: 'ASSUMPTION: reads <1 ms local; writes wait for quorum RTT',
      staleRisk: 'Bounded lag window (no real-time read linearizability without sync)',
      staleTone: 'degraded',
      explanation:
        'Avoids the read-coordination latency tax during normal operation. In ZooKeeper, clients still see a single-system image per session, and call sync before a read when they need linearizability.',
    },
    partitioned: {
      branchLabel: 'Partition (P) — Network split active',
      availability: 'Minority blocks writes; reads depend on read-only mode',
      availabilityTone: 'degraded',
      latencyPath: 'Writes fail without quorum; minority reads either fail or degrade if enabled',
      latencyBand: 'Minority writes fail at quorum timeout',
      staleRisk: 'Bounded on majority; stale if minority read-only mode is enabled',
      staleTone: 'degraded',
      explanation:
        'Preserves write safety via majority consensus (Zab / Paxos) while trading away real-time read freshness unless the caller opts into an explicit sync barrier.',
    },
  },
  {
    id: 'pa-el',
    label: 'PA/EL (AP partition, EL normal)',
    examples: 'Cassandra (default ONE), DynamoDB (default eventual / MREC)',
    short: 'Serves local reads and writes both normally and during partitions; accepts staleness.',
    northloomFit: 'Catalog browse pages, PDP metadata cache, clickstream and view counters.',
    healthy: {
      branchLabel: 'Else (E) — Normal network',
      availability: 'All nodes serve R/W locally',
      availabilityTone: 'healthy',
      latencyPath: 'Client → nearest replica (async replication to peers)',
      latencyBand: 'ASSUMPTION: ~1–5 ms local replica round trip',
      staleRisk: 'Windowed replication lag (typically sub-second; unbounded under backlog)',
      staleTone: 'degraded',
      explanation:
        'Optimizes tail latency and throughput on every request. Async replication means a reader hitting a lagging replica can observe pre-write state.',
    },
    partitioned: {
      branchLabel: 'Partition (P) — Network split active',
      availability: 'Both sides accept R/W independently',
      availabilityTone: 'healthy',
      latencyPath: 'Local replica only on each side; reconciliation deferred until heal',
      latencyBand: 'ASSUMPTION: local RTT preserved on both sides',
      staleRisk: 'High / unbounded divergence until partition heals & conflicts merge',
      staleTone: 'failed',
      explanation:
        'Each side keeps answering clients, creating divergent histories that require last-write-wins (risking lost writes), application merge, or CRDTs after recovery.',
    },
  },
  {
    id: 'pa-ec',
    label: 'PA/EC (AP partition, EC normal)',
    examples: 'MongoDB (majority write concern, caveats on failover / secondary reads)',
    short: 'Targets consistent reads/writes normally while degrading availability policies under split.',
    northloomFit: 'Illustrative quadrant from Abadi (2012); verify exact failover and read-concern flags.',
    healthy: {
      branchLabel: 'Else (E) — Normal network',
      availability: 'All nodes serve consistent operations via primary/majority',
      availabilityTone: 'healthy',
      latencyPath: 'Majority write ack + primary/majority read path',
      latencyBand: 'ASSUMPTION: ~1–5 ms intra-region quorum ack',
      staleRisk: 'Low when readConcern="majority" and writeConcern="majority" match',
      staleTone: 'healthy',
      explanation:
        'Pure PA/EC designs are rare in practice. Kleppmann (2015) cautions that real drivers and failover rules often break strict CAP labels when secondary reads or rollbacks are enabled.',
    },
    partitioned: {
      branchLabel: 'Partition (P) — Network split active',
      availability: 'Local reads may stay up while isolated side cannot elect majority',
      availabilityTone: 'degraded',
      latencyPath: 'Unreplicated/local fallback serves stale reads if configured',
      latencyBand: 'Latency stays low only for relaxed local reads',
      staleRisk: 'High if local/secondary reads continue during split',
      staleTone: 'failed',
      explanation:
        'Continuing to serve reads or writes on a partitioned minority introduces stale reads or uncommitted rollbacks once the primary heals.',
    },
  },
];

const CLIENTS: TraceOperation['client'][] = ['Client A', 'Client B', 'Client C', 'Client D'];

const LAB_CSS = `
.sp-clab {
  margin: 1.8rem 0;
  padding: 20px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
}
.sp-clab-head {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--sp-border);
}
.sp-clab-kicker {
  margin: 0 0 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sp-accent);
}
.sp-clab-title {
  margin: 0 0 4px;
  font-size: 1.25rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}
.sp-clab-sub {
  margin: 0;
  font-size: 0.88rem;
  color: var(--sp-ink-secondary);
  max-width: var(--sp-measure);
}
.sp-clab-section {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--sp-border);
}
.sp-clab-section:first-of-type {
  margin-top: 16px;
  padding-top: 0;
  border-top: 0;
}
.sp-clab-sec-title {
  margin: 0 0 6px;
  font-size: 1.02rem;
  line-height: 1.3;
  letter-spacing: -0.01em;
}
.sp-clab-sec-desc {
  margin: 0 0 12px;
  font-size: 0.84rem;
  color: var(--sp-ink-secondary);
  max-width: var(--sp-measure);
}
.sp-clab-fieldset {
  margin: 0;
  padding: 10px 12px 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-clab-legend {
  padding: 0 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-clab-radio-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 6px;
}
@media (max-width: 780px) {
  .sp-clab-radio-grid { grid-template-columns: minmax(0, 1fr); }
}
.sp-clab-opt {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 10px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface);
  cursor: pointer;
  font-size: 0.84rem;
  line-height: 1.4;
}
.sp-clab-opt[data-sp-selected="true"] {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
}
.sp-clab-opt input {
  margin-top: 3px;
  accent-color: var(--sp-accent);
  flex-shrink: 0;
}
.sp-clab-opt-title {
  display: block;
  font-weight: 600;
  color: var(--sp-ink);
}
.sp-clab-opt-desc {
  display: block;
  font-size: 0.76rem;
  color: var(--sp-ink-secondary);
  margin-top: 2px;
}
.sp-clab-scroll {
  overflow-x: auto;
  margin-top: 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
}
.sp-clab-timeline {
  min-width: 620px;
  padding: 12px 14px;
}
.sp-clab-tl-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  font-family: var(--sp-font-mono);
  font-size: 0.74rem;
  color: var(--sp-ink-secondary);
}
.sp-clab-axis {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  align-items: center;
  margin-bottom: 6px;
}
.sp-clab-axis-ticks {
  display: flex;
  justify-content: space-between;
  font-family: var(--sp-font-mono);
  font-size: 0.68rem;
  color: var(--sp-ink-muted);
}
.sp-clab-lane {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  align-items: center;
  min-height: 38px;
  border-top: 1px solid var(--sp-border);
  padding-block: 5px;
}
.sp-clab-lane-label {
  font-family: var(--sp-font-mono);
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--sp-ink-secondary);
}
.sp-clab-lane-track {
  position: relative;
  height: 28px;
  border-radius: 4px;
  background: var(--sp-surface-subtle);
}
.sp-clab-bar {
  position: absolute;
  top: 3px;
  height: 22px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding-inline: 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  border: 1px solid transparent;
}
.sp-clab-bar[data-sp-kind="write"] {
  background: var(--sp-accent-soft);
  border-color: var(--sp-accent);
  color: var(--sp-ink);
}
.sp-clab-bar[data-sp-kind="read"] {
  background: var(--sp-status-fallback-soft);
  border-color: var(--sp-status-fallback);
  color: var(--sp-ink);
}
.sp-clab-table {
  display: table;
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;
  font-size: 0.84rem;
  line-height: 1.45;
  margin: 0;
}
.sp-clab-table caption {
  text-align: left;
  padding: 8px 12px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
  background: var(--sp-surface-subtle);
  border-bottom: 1px solid var(--sp-border);
}
.sp-clab-table th,
.sp-clab-table td {
  padding: 9px 12px;
  border-top: 1px solid var(--sp-border);
  text-align: left;
  vertical-align: top;
}
.sp-clab-table thead th {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--sp-ink-secondary);
  background: var(--sp-surface-subtle);
}
.sp-clab-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  border: 1px solid transparent;
  white-space: nowrap;
}
.sp-clab-badge[data-sp-tone="healthy"] {
  background: var(--sp-status-healthy-soft);
  color: var(--sp-diff-add-ink);
  border-color: var(--sp-status-healthy);
}
.sp-clab-badge[data-sp-tone="failed"] {
  background: var(--sp-status-failed-soft);
  color: var(--sp-diff-rm-ink);
  border-color: var(--sp-status-failed);
}
.sp-clab-badge[data-sp-tone="degraded"] {
  background: var(--sp-status-degraded-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-degraded);
}
.sp-clab-summary {
  margin-top: 12px;
  padding: 11px 14px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  font-size: 0.84rem;
  line-height: 1.5;
  color: var(--sp-ink-secondary);
}
.sp-clab-summary strong {
  color: var(--sp-ink);
}
.sp-clab-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding: 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
}
.sp-clab-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-size: 0.84rem;
  font-weight: 700;
}
.sp-clab-toggle[aria-pressed="true"] {
  background: var(--sp-status-failed-soft);
  border-color: var(--sp-status-failed);
  color: var(--sp-diff-rm-ink);
}
.sp-clab-toggle-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: var(--sp-status-healthy);
}
.sp-clab-toggle[aria-pressed="true"] .sp-clab-toggle-dot {
  background: var(--sp-status-failed);
}
.sp-clab-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
}
@media (max-width: 680px) {
  .sp-clab-metrics { grid-template-columns: minmax(0, 1fr); }
}
.sp-clab-metric {
  padding: 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface);
  min-width: 0;
}
.sp-clab-metric-label {
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-clab-metric-val {
  margin-top: 5px;
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--sp-ink);
  line-height: 1.4;
}
.sp-clab-metric-sub {
  margin-top: 3px;
  font-size: 0.76rem;
  color: var(--sp-ink-secondary);
}
.sp-clab-footnote {
  margin: 14px 0 0;
  font-size: 0.76rem;
  color: var(--sp-ink-muted);
  line-height: 1.5;
}
`;

export default function ConsistencyLab() {
  const headingId = useId();
  const [traceId, setTraceId] = useState<TraceId>('stale-after-return');
  const [profileId, setProfileId] = useState<ProfileId>('pc-ec');
  const [partitioned, setPartitioned] = useState<boolean>(false);

  const trace = useMemo(
    () => TRACES.find((t) => t.id === traceId) ?? TRACES[0]!,
    [traceId],
  );
  const profile = useMemo(
    () => PROFILES.find((p) => p.id === profileId) ?? PROFILES[0]!,
    [profileId],
  );
  const pacelcState = partitioned ? profile.partitioned : profile.healthy;
  const ticks = useMemo(
    () => Array.from({ length: Math.ceil(trace.maxTick) + 1 }, (_, i) => i),
    [trace.maxTick],
  );

  return (
    <section
      className="sp-clab"
      data-sp-consistency-lab
      data-sp-trace={trace.id}
      data-sp-profile={profile.id}
      data-sp-partition={partitioned ? 'true' : 'false'}
      aria-labelledby={headingId}
    >
      <style>{LAB_CSS}</style>

      <div className="sp-clab-head">
        <p className="sp-clab-kicker">Interactive lab</p>
        <h3 id={headingId} className="sp-clab-title">
          Consistency Model &amp; Partition Explorer
        </h3>
        <p className="sp-clab-sub">
          Inspect whether concurrent read/write histories are allowed under five consistency models, then toggle a network partition across PACELC profiles to compare availability, latency path, and stale-read risk. Runs fully offline with zero network calls.
        </p>
      </div>

      {/* Part 1: Operation timeline & model verdicts */}
      <div className="sp-clab-section">
        <h4 className="sp-clab-sec-title">1. Concurrent execution trace checker</h4>
        <p className="sp-clab-sec-desc">
          Select a read/write history to plot invocation-to-completion intervals and evaluate which consistency models allow or forbid it.
        </p>

        <fieldset className="sp-clab-fieldset">
          <legend className="sp-clab-legend">Execution trace</legend>
          <div className="sp-clab-radio-grid">
            {TRACES.map((item) => (
              <label
                key={item.id}
                className="sp-clab-opt"
                data-sp-selected={trace.id === item.id ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name={`${headingId}-trace`}
                  value={item.id}
                  checked={trace.id === item.id}
                  onChange={() => setTraceId(item.id)}
                />
                <span>
                  <span className="sp-clab-opt-title">{item.title}</span>
                  <span className="sp-clab-opt-desc">{item.short}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div
          className="sp-clab-scroll"
          role="region"
          tabIndex={0}
          aria-label={`Operation timeline for ${trace.title}`}
        >
          <div className="sp-clab-timeline">
            <div className="sp-clab-tl-meta">
              <span>Initial state: {trace.initialValue}</span>
              <span>Logical wall-clock ticks: t=0 to t={trace.maxTick}</span>
            </div>
            <div className="sp-clab-axis">
              <span />
              <div className="sp-clab-axis-ticks">
                {ticks.map((tick) => (
                  <span key={tick}>t={tick}</span>
                ))}
              </div>
            </div>
            {CLIENTS.map((client) => {
              const ops = trace.operations.filter((o) => o.client === client);
              if (ops.length === 0) return null;
              return (
                <div key={client} className="sp-clab-lane">
                  <span className="sp-clab-lane-label">{client}</span>
                  <div className="sp-clab-lane-track">
                    {ops.map((op) => {
                      const leftPct = (op.start / trace.maxTick) * 100;
                      const widthPct = Math.max(((op.end - op.start) / trace.maxTick) * 100, 10);
                      return (
                        <div
                          key={op.id}
                          className="sp-clab-bar"
                          data-sp-kind={op.kind}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          title={`${op.label} [t=${op.start}..${op.end}] — ${op.note}`}
                        >
                          {op.label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div
          className="sp-clab-scroll"
          role="region"
          tabIndex={0}
          aria-label={`Consistency model verdicts for ${trace.title}`}
        >
          <table className="sp-clab-table">
            <caption>Allowed or forbidden under each consistency model</caption>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Verdict</th>
                <th scope="col">Formal reason</th>
              </tr>
            </thead>
            <tbody>
              {trace.verdicts.map((v) => (
                <tr key={v.id} data-sp-model-row={v.id}>
                  <td><strong>{v.name}</strong></td>
                  <td>
                    <span
                      className="sp-clab-badge"
                      data-sp-tone={v.allowed ? 'healthy' : 'failed'}
                    >
                      {v.allowed ? 'Allowed' : 'Forbidden'}
                    </span>
                  </td>
                  <td>{v.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="sp-clab-summary" aria-live="polite">
          <strong>Why this trace matters:</strong> {trace.summary}
        </div>
      </div>

      {/* Part 2: Partition & Normal-Latency PACELC selector */}
      <div className="sp-clab-section">
        <h4 className="sp-clab-sec-title">2. Partition &amp; normal-latency PACELC explorer</h4>
        <p className="sp-clab-sec-desc">
          Toggle a network partition on or off and switch between PACELC configurations to inspect which branch applies, where requests pay latency, and how stale-read risk shifts.
        </p>

        <div className="sp-clab-toolbar">
          <div>
            <strong style={{ fontSize: '0.86rem' }}>
              Network state: {partitioned ? 'Partition injected (replicas split)' : 'Healthy (no partition)'}
            </strong>
            <div style={{ fontSize: '0.76rem', color: 'var(--sp-ink-secondary)', marginTop: 2 }}>
              {partitioned
                ? 'CAP branch (P) active — choose Consistency (C) or Availability (A).'
                : 'Normal branch (E) active — choose Latency (L) or Consistency (C).'}
            </div>
          </div>
          <button
            type="button"
            className="sp-clab-toggle"
            aria-pressed={partitioned}
            onClick={() => setPartitioned((prev) => !prev)}
          >
            <span className="sp-clab-toggle-dot" aria-hidden="true" />
            Network Partition: {partitioned ? 'ON' : 'OFF'}
          </button>
        </div>

        <fieldset className="sp-clab-fieldset">
          <legend className="sp-clab-legend">PACELC configuration</legend>
          <div className="sp-clab-radio-grid">
            {PROFILES.map((p) => (
              <label
                key={p.id}
                className="sp-clab-opt"
                data-sp-selected={profile.id === p.id ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name={`${headingId}-profile`}
                  value={p.id}
                  checked={profile.id === p.id}
                  onChange={() => setProfileId(p.id)}
                />
                <span>
                  <span className="sp-clab-opt-title">{p.label}</span>
                  <span className="sp-clab-opt-desc">{p.examples}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="sp-clab-metrics">
          <div className="sp-clab-metric" data-sp-pacelc-metric="branch">
            <div className="sp-clab-metric-label">Active PACELC branch</div>
            <div className="sp-clab-metric-val">{pacelcState.branchLabel}</div>
            <div className="sp-clab-metric-sub">{profile.short}</div>
          </div>

          <div className="sp-clab-metric" data-sp-pacelc-metric="availability">
            <div className="sp-clab-metric-label">Availability</div>
            <div className="sp-clab-metric-val">
              <span className="sp-clab-badge" data-sp-tone={pacelcState.availabilityTone}>
                {pacelcState.availability}
              </span>
            </div>
            <div className="sp-clab-metric-sub">Per Gilbert-Lynch (every non-failing node responds)</div>
          </div>

          <div className="sp-clab-metric" data-sp-pacelc-metric="latency">
            <div className="sp-clab-metric-label">Latency path</div>
            <div className="sp-clab-metric-val">{pacelcState.latencyPath}</div>
            <div className="sp-clab-metric-sub">{pacelcState.latencyBand}</div>
          </div>

          <div className="sp-clab-metric" data-sp-pacelc-metric="stale-risk">
            <div className="sp-clab-metric-label">Stale-read risk</div>
            <div className="sp-clab-metric-val">
              <span className="sp-clab-badge" data-sp-tone={pacelcState.staleTone}>
                {pacelcState.staleRisk}
              </span>
            </div>
            <div className="sp-clab-metric-sub">Northloom fit: {profile.northloomFit}</div>
          </div>
        </div>

        <div className="sp-clab-summary" aria-live="polite">
          <strong>Trade-off:</strong> {pacelcState.explanation}
        </div>
      </div>

      <p className="sp-clab-footnote">
        <strong>ASSUMPTION:</strong> Logical tick intervals and latency bands (~1–5 ms intra-region, 40–150 ms cross-region) are illustrative ranges showing relative coordination cost. Formal history verdicts follow Herlihy &amp; Wing (1990), Lamport (1979), Ahamad et al. (1995), Terry et al. (1994), and Abadi (2012).
      </p>
    </section>
  );
}
