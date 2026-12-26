import { useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

type TabId = 'raft-quorum' | 'fencing-trace';
type ClusterSize = 3 | 5 | 7;

interface SimNode {
  id: string;
  index: number;
  partition: 'A' | 'B';
  up: boolean;
  role: 'Leader' | 'Follower' | 'Candidate (no quorum)' | 'Offline';
  canWrite: boolean;
}

interface TraceRow {
  step: number;
  time: string;
  actor: 'Holder A' | 'Lock Service' | 'Holder B' | 'Storage';
  event: string;
  token: string;
  storageValue: string;
  highestToken: string;
  outcome: 'ok' | 'pause' | 'expired' | 'rejected' | 'corrupted';
}

const CLUSTER_SIZES: ClusterSize[] = [3, 5, 7];

const LAB_CSS = `
.sp-con-lab {
  margin: 1.8rem 0;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
  overflow: hidden;
  --sp-con-ok-ink: #047857;
  --sp-con-ok-bg: rgba(16, 185, 129, 0.14);
  --sp-con-ok-border: rgba(4, 120, 87, 0.35);
  --sp-con-warn-ink: #92400E;
  --sp-con-warn-bg: rgba(245, 158, 11, 0.16);
  --sp-con-warn-border: rgba(146, 64, 14, 0.35);
  --sp-con-err-ink: #B91C1C;
  --sp-con-err-bg: rgba(239, 68, 68, 0.13);
  --sp-con-err-border: rgba(185, 28, 28, 0.35);
  --sp-con-info-ink: #1D4ED8;
  --sp-con-info-bg: rgba(37, 99, 235, 0.11);
  --sp-con-info-border: rgba(29, 78, 216, 0.32);
  --sp-con-part-ink: #5B21B6;
  --sp-con-part-bg: rgba(139, 92, 246, 0.12);
  --sp-con-part-border: rgba(91, 33, 182, 0.32);
}
[data-sp-scheme="dark"] .sp-con-lab {
  --sp-con-ok-ink: #34D399;
  --sp-con-ok-bg: rgba(16, 185, 129, 0.18);
  --sp-con-ok-border: rgba(52, 211, 153, 0.4);
  --sp-con-warn-ink: #FCD34D;
  --sp-con-warn-bg: rgba(245, 158, 11, 0.18);
  --sp-con-warn-border: rgba(252, 211, 77, 0.4);
  --sp-con-err-ink: #FCA5A5;
  --sp-con-err-bg: rgba(239, 68, 68, 0.18);
  --sp-con-err-border: rgba(252, 165, 165, 0.4);
  --sp-con-info-ink: #93C5FD;
  --sp-con-info-bg: rgba(96, 165, 250, 0.16);
  --sp-con-info-border: rgba(147, 197, 253, 0.4);
  --sp-con-part-ink: #C4B5FD;
  --sp-con-part-bg: rgba(167, 139, 250, 0.18);
  --sp-con-part-border: rgba(196, 181, 253, 0.4);
}
.sp-con-head {
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
}
.sp-con-kicker {
  margin: 0 0 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--sp-con-info-ink);
}
.sp-con-title {
  margin: 0 0 6px;
  font-size: 1.16rem;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--sp-ink);
}
.sp-con-sub {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--sp-ink-secondary);
  max-width: var(--sp-measure);
}
.sp-con-tablist {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 20px 0;
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-surface);
}
.sp-con-tab {
  padding: 10px 14px;
  margin-bottom: -1px;
  border: 1px solid transparent;
  border-bottom: 2px solid transparent;
  border-radius: var(--sp-radius-sm) var(--sp-radius-sm) 0 0;
  background: transparent;
  color: var(--sp-ink-secondary);
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
}
.sp-con-tab:hover {
  color: var(--sp-ink);
  background: var(--sp-surface-subtle);
}
.sp-con-tab[aria-selected="true"] {
  color: var(--sp-ink);
  border-bottom-color: var(--sp-accent);
  background: var(--sp-surface-subtle);
}
.sp-con-tab:focus-visible,
.sp-con-btn:focus-visible,
.sp-con-node:focus-visible,
.sp-con-input:focus-visible,
.sp-con-check input:focus-visible,
.sp-con-table-wrap:focus-visible {
  outline: none;
  box-shadow: var(--sp-focus-ring);
}
.sp-con-panel {
  padding: 18px 20px 20px;
}
.sp-con-panel[hidden] {
  display: none;
}
.sp-con-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 18px;
  margin-bottom: 16px;
  padding: 12px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-con-ctrl-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.sp-con-ctrl-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--sp-ink-secondary);
}
.sp-con-btn {
  padding: 6px 12px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-family: var(--sp-font-mono);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}
.sp-con-btn:hover {
  border-color: var(--sp-accent);
}
.sp-con-btn[aria-pressed="true"] {
  background: var(--sp-con-info-bg);
  color: var(--sp-con-info-ink);
  border-color: var(--sp-con-info-border);
}
.sp-con-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--sp-ink);
  cursor: pointer;
}
.sp-con-check input {
  width: 16px;
  height: 16px;
  accent-color: var(--sp-accent);
  cursor: pointer;
}
.sp-con-num-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.82rem;
  color: var(--sp-ink-secondary);
}
.sp-con-input {
  width: 64px;
  padding: 4px 8px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-family: var(--sp-font-mono);
  font-size: 0.82rem;
}
.sp-con-input:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.sp-con-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}
@media (max-width: 760px) {
  .sp-con-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 440px) {
  .sp-con-metrics {
    grid-template-columns: minmax(0, 1fr);
  }
}
.sp-con-metric {
  padding: 10px 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
}
.sp-con-metric-label {
  font-size: 0.72rem;
  font-family: var(--sp-font-mono);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sp-ink-secondary);
  margin-bottom: 4px;
}
.sp-con-metric-val {
  font-size: 0.96rem;
  font-weight: 700;
  color: var(--sp-ink);
  line-height: 1.3;
}
.sp-con-metric-val[data-sp-tone="ok"] {
  color: var(--sp-con-ok-ink);
}
.sp-con-metric-val[data-sp-tone="warn"] {
  color: var(--sp-con-warn-ink);
}
.sp-con-metric-val[data-sp-tone="err"] {
  color: var(--sp-con-err-ink);
}
.sp-con-cluster-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
}
.sp-con-cluster-grid[data-sp-split="true"] {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
@media (max-width: 720px) {
  .sp-con-cluster-grid[data-sp-split="true"] {
    grid-template-columns: minmax(0, 1fr);
  }
}
.sp-con-zone {
  padding: 14px;
  border: 1px dashed var(--sp-border-strong);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-con-zone[data-sp-zone-quorum="true"] {
  border-style: solid;
  border-color: var(--sp-con-ok-border);
}
.sp-con-zone[data-sp-zone-quorum="false"] {
  border-color: var(--sp-con-err-border);
}
.sp-con-zone-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.sp-con-zone-title {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--sp-ink);
}
.sp-con-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  border: 1px solid transparent;
}
.sp-con-badge[data-sp-tone="ok"] {
  color: var(--sp-con-ok-ink);
  background: var(--sp-con-ok-bg);
  border-color: var(--sp-con-ok-border);
}
.sp-con-badge[data-sp-tone="warn"] {
  color: var(--sp-con-warn-ink);
  background: var(--sp-con-warn-bg);
  border-color: var(--sp-con-warn-border);
}
.sp-con-badge[data-sp-tone="err"] {
  color: var(--sp-con-err-ink);
  background: var(--sp-con-err-bg);
  border-color: var(--sp-con-err-border);
}
.sp-con-badge[data-sp-tone="info"] {
  color: var(--sp-con-info-ink);
  background: var(--sp-con-info-bg);
  border-color: var(--sp-con-info-border);
}
.sp-con-badge[data-sp-tone="part"] {
  color: var(--sp-con-part-ink);
  background: var(--sp-con-part-bg);
  border-color: var(--sp-con-part-border);
}
.sp-con-nodes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 8px;
}
.sp-con-node {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 10px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  color: var(--sp-ink);
  text-align: left;
  cursor: pointer;
}
.sp-con-node[data-sp-up="false"] {
  opacity: 0.78;
  border-style: dashed;
  border-color: var(--sp-con-err-border);
  background: var(--sp-con-err-bg);
}
.sp-con-node[data-sp-role="Leader"] {
  border-color: var(--sp-con-ok-border);
  background: var(--sp-con-ok-bg);
}
.sp-con-node-id {
  font-family: var(--sp-font-mono);
  font-size: 0.86rem;
  font-weight: 700;
}
.sp-con-node-role {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--sp-ink-secondary);
}
.sp-con-node[data-sp-role="Leader"] .sp-con-node-role {
  color: var(--sp-con-ok-ink);
}
.sp-con-node[data-sp-up="false"] .sp-con-node-role {
  color: var(--sp-con-err-ink);
}
.sp-con-node-state {
  font-family: var(--sp-font-mono);
  font-size: 0.68rem;
  color: var(--sp-ink-secondary);
}
.sp-con-banner {
  margin-top: 14px;
  padding: 11px 14px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  font-size: 0.88rem;
  line-height: 1.48;
}
.sp-con-banner[data-sp-tone="ok"] {
  background: var(--sp-con-ok-bg);
  border-color: var(--sp-con-ok-border);
  color: var(--sp-ink);
}
.sp-con-banner[data-sp-tone="warn"] {
  background: var(--sp-con-warn-bg);
  border-color: var(--sp-con-warn-border);
  color: var(--sp-ink);
}
.sp-con-banner[data-sp-tone="err"] {
  background: var(--sp-con-err-bg);
  border-color: var(--sp-con-err-border);
  color: var(--sp-ink);
}
.sp-con-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
}
.sp-con-table {
  width: 100%;
  min-width: 620px;
  border-collapse: collapse;
  font-size: 0.83rem;
}
.sp-con-table th,
.sp-con-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--sp-border);
  text-align: left;
  vertical-align: top;
}
.sp-con-table th {
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sp-ink-secondary);
  background: var(--sp-surface-subtle);
}
.sp-con-table tr:last-child td {
  border-bottom: none;
}
.sp-con-table tr[data-sp-row-active="true"] {
  background: var(--sp-con-info-bg);
}
.sp-con-table tr[data-sp-row-outcome="rejected"] {
  background: var(--sp-con-ok-bg);
}
.sp-con-table tr[data-sp-row-outcome="corrupted"] {
  background: var(--sp-con-err-bg);
}
.sp-con-table code {
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
}
.sp-con-caption {
  margin: 10px 0 0;
  font-size: 0.78rem;
  line-height: 1.45;
  color: var(--sp-ink-secondary);
}
.sp-con-live {
  margin: 0;
  padding: 8px 20px 12px;
  border-top: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.75rem;
  color: var(--sp-ink-secondary);
}
`;

function buildNodes(size: ClusterSize, downSet: Set<string>, partitioned: boolean): {
  nodes: SimNode[];
  majority: number;
  maxFaults: number;
  partAUp: number;
  partATotal: number;
  partBUp: number;
  partBTotal: number;
  partAHasQuorum: boolean;
  partBHasQuorum: boolean;
  totalUp: number;
  quorumState: 'healthy' | 'split-majority' | 'halted';
} {
  const majority = Math.floor(size / 2) + 1;
  const maxFaults = Math.floor((size - 1) / 2);
  const splitIndex = Math.ceil(size / 2); // Partition A gets majority size if all up

  const base = Array.from({ length: size }, (_, i) => {
    const id = `N${i + 1}`;
    const partition: 'A' | 'B' = i < splitIndex ? 'A' : 'B';
    return { id, index: i, partition, up: !downSet.has(id) };
  });

  const totalUp = base.filter((n) => n.up).length;
  const partANodes = base.filter((n) => n.partition === 'A');
  const partBNodes = base.filter((n) => n.partition === 'B');
  const partAUp = partANodes.filter((n) => n.up).length;
  const partBUp = partBNodes.filter((n) => n.up).length;

  const partAHasQuorum = partitioned ? partAUp >= majority : totalUp >= majority;
  const partBHasQuorum = partitioned ? partBUp >= majority : totalUp >= majority;

  let leaderId: string | null = null;
  if (!partitioned && totalUp >= majority) {
    leaderId = base.find((n) => n.up)?.id ?? null;
  } else if (partitioned && partAUp >= majority) {
    leaderId = partANodes.find((n) => n.up)?.id ?? null;
  } else if (partitioned && partBUp >= majority) {
    leaderId = partBNodes.find((n) => n.up)?.id ?? null;
  }

  const nodes: SimNode[] = base.map((n) => {
    if (!n.up) {
      return { ...n, role: 'Offline', canWrite: false };
    }
    const zoneQuorum = !partitioned
      ? totalUp >= majority
      : n.partition === 'A'
        ? partAUp >= majority
        : partBUp >= majority;

    if (!zoneQuorum) {
      return { ...n, role: 'Candidate (no quorum)', canWrite: false };
    }
    if (n.id === leaderId) {
      return { ...n, role: 'Leader', canWrite: true };
    }
    return { ...n, role: 'Follower', canWrite: true };
  });

  let quorumState: 'healthy' | 'split-majority' | 'halted' = 'halted';
  if (!partitioned) {
    quorumState = totalUp >= majority ? 'healthy' : 'halted';
  } else if (partAHasQuorum || partBHasQuorum) {
    quorumState = 'split-majority';
  }

  return {
    nodes,
    majority,
    maxFaults,
    partAUp,
    partATotal: partANodes.length,
    partBUp,
    partBTotal: partBNodes.length,
    partAHasQuorum,
    partBHasQuorum,
    totalUp,
    quorumState,
  };
}

function buildFencingTrace(
  gcPause: boolean,
  fencingEnabled: boolean,
  ttlSec: number,
  pauseSec: number,
): {
  rows: TraceRow[];
  verdict: 'safe-within-lease' | 'rejected-safe' | 'corrupted';
  verdictLabel: string;
  storedValue: string;
  highestToken: string;
  holderAStatus: string;
  summary: string;
} {
  const expiresAt = ttlSec;
  const effectivePause = gcPause ? pauseSec : 0;
  const leaseExpired = effectivePause >= expiresAt;

  if (!leaseExpired) {
    const writeTime = 2 + effectivePause;
    const rows: TraceRow[] = [
      {
        step: 1,
        time: 'T+0 s',
        actor: 'Holder A',
        event: `Requests lease on sku-42 (TTL ${ttlSec} s).`,
        token: '33',
        storageValue: 'stock=10',
        highestToken: '32',
        outcome: 'ok',
      },
      {
        step: 2,
        time: 'T+1 s',
        actor: 'Lock Service',
        event: `Grants lease to Holder A until T+${expiresAt} s.`,
        token: '33',
        storageValue: 'stock=10',
        highestToken: '32',
        outcome: 'ok',
      },
    ];
    if (gcPause) {
      rows.push({
        step: 3,
        time: `T+2..${writeTime} s`,
        actor: 'Holder A',
        event: `Stop-the-world GC pause for ${pauseSec} s (still < ${ttlSec} s TTL).`,
        token: '33',
        storageValue: 'stock=10',
        highestToken: '32',
        outcome: 'pause',
      });
    }
    rows.push({
      step: rows.length + 1,
      time: `T+${writeTime + 1} s`,
      actor: 'Storage',
      event: fencingEnabled
        ? 'Accepts Holder A write (33 >= 32); records highest token 33.'
        : 'Accepts Holder A write before lease expiry (fencing check off).',
      token: '33',
      storageValue: 'A: stock=9',
      highestToken: fencingEnabled ? '33' : 'unchecked',
      outcome: 'ok',
    });
    return {
      rows,
      verdict: 'safe-within-lease',
      verdictLabel: 'Safe (within lease)',
      storedValue: 'A: stock=9',
      highestToken: fencingEnabled ? '33' : 'unchecked',
      holderAStatus: 'Committed before expiry',
      summary: gcPause
        ? `Holder A paused ${pauseSec} s, which stayed inside the ${ttlSec} s lease. No second holder acquired the lock, though disabling fencing still leaves no guard if a pause ever exceeds the TTL.`
        : `Without a GC pause, Holder A completed its write at T+3 s—well before lease expiry at T+${expiresAt} s.`,
    };
  }

  const resumeTime = 2 + pauseSec;
  const rows: TraceRow[] = [
    {
      step: 1,
      time: 'T+0 s',
      actor: 'Holder A',
      event: `Acquires lease on sku-42 (TTL ${ttlSec} s) with monotonic token 33.`,
      token: '33',
      storageValue: 'stock=10',
      highestToken: '32',
      outcome: 'ok',
    },
    {
      step: 2,
      time: `T+2..${resumeTime} s`,
      actor: 'Holder A',
      event: `Stop-the-world GC pause for ${pauseSec} s (exceeds ${ttlSec} s lease TTL).`,
      token: '33',
      storageValue: 'stock=10',
      highestToken: '32',
      outcome: 'pause',
    },
    {
      step: 3,
      time: `T+${expiresAt} s`,
      actor: 'Lock Service',
      event: 'Lease expires while Holder A is paused; lock becomes free.',
      token: '—',
      storageValue: 'stock=10',
      highestToken: '32',
      outcome: 'expired',
    },
    {
      step: 4,
      time: `T+${expiresAt + 1} s`,
      actor: 'Holder B',
      event: 'Acquires lease on sku-42 with new monotonic token 34.',
      token: '34',
      storageValue: 'stock=10',
      highestToken: '32',
      outcome: 'ok',
    },
    {
      step: 5,
      time: `T+${expiresAt + 2} s`,
      actor: 'Storage',
      event: fencingEnabled
        ? 'Accepts Holder B write (34 >= 32); raises highest token to 34.'
        : 'Accepts Holder B write; does not track fencing tokens.',
      token: '34',
      storageValue: 'B: stock=9 (order-202)',
      highestToken: fencingEnabled ? '34' : 'unchecked',
      outcome: 'ok',
    },
    {
      step: 6,
      time: `T+${resumeTime} s`,
      actor: 'Holder A',
      event: 'Resumes from GC pause unaware its lease expired; sends stale write.',
      token: '33',
      storageValue: 'B: stock=9 (order-202)',
      highestToken: fencingEnabled ? '34' : 'unchecked',
      outcome: 'pause',
    },
    {
      step: 7,
      time: `T+${resumeTime + 1} s`,
      actor: 'Storage',
      event: fencingEnabled
        ? 'Rejects stale write (token 33 < highest 34). Holder B state preserved.'
        : 'Blindly overwrites Holder B state with stale Holder A write.',
      token: '33',
      storageValue: fencingEnabled ? 'B: stock=9 (order-202)' : 'A: stock=9 (order-101) — OVERWRITTEN',
      highestToken: fencingEnabled ? '34' : 'unchecked',
      outcome: fencingEnabled ? 'rejected' : 'corrupted',
    },
  ];

  return {
    rows,
    verdict: fencingEnabled ? 'rejected-safe' : 'corrupted',
    verdictLabel: fencingEnabled ? 'Rejected (safe)' : 'Data corrupted',
    storedValue: fencingEnabled ? 'B: stock=9 (order-202)' : 'A: stock=9 (order-101) — OVERWRITTEN',
    highestToken: fencingEnabled ? '34' : 'unchecked',
    holderAStatus: fencingEnabled ? 'Zombie write blocked (33 < 34)' : 'Zombie write overwrote B',
    summary: fencingEnabled
      ? `Holder A resumed after ${pauseSec} s with stale token 33. Because storage persisted highest token 34 atomically with Holder B's write, token 33 was rejected and order-202 stayed intact.`
      : `Holder A resumed after ${pauseSec} s and overwrote Holder B's committed write because storage did not verify a monotonic fencing token. Both clients believed they owned the lock.`,
  };
}

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export default function ConsensusLab() {
  const uid = useId();
  const raftTabRef = useRef<HTMLButtonElement>(null);
  const fencingTabRef = useRef<HTMLButtonElement>(null);

  const [activeTab, setActiveTab] = useState<TabId>('raft-quorum');
  const [clusterSize, setClusterSize] = useState<ClusterSize>(5);
  const [downNodes, setDownNodes] = useState<Set<string>>(() => new Set());
  const [partitioned, setPartitioned] = useState<boolean>(false);

  const [gcPause, setGcPause] = useState<boolean>(true);
  const [fencingEnabled, setFencingEnabled] = useState<boolean>(true);
  const [ttlDraft, setTtlDraft] = useState<string>('10');
  const [pauseDraft, setPauseDraft] = useState<string>('15');
  const [liveMsg, setLiveMsg] = useState<string>(
    'Raft quorum simulator ready: 5 nodes, majority 3 required, all nodes online.',
  );

  const ttlSec = clampInt(ttlDraft, 5, 60, 10);
  const pauseSec = clampInt(pauseDraft, 1, 60, 15);

  const raftState = useMemo(
    () => buildNodes(clusterSize, downNodes, partitioned),
    [clusterSize, downNodes, partitioned],
  );

  const trace = useMemo(
    () => buildFencingTrace(gcPause, fencingEnabled, ttlSec, pauseSec),
    [gcPause, fencingEnabled, ttlSec, pauseSec],
  );

  const switchTab = (next: TabId, moveFocus = false) => {
    setActiveTab(next);
    if (moveFocus) {
      if (next === 'raft-quorum') raftTabRef.current?.focus();
      else fencingTabRef.current?.focus();
    }
    setLiveMsg(
      next === 'raft-quorum'
        ? `Raft Quorum Simulator: ${raftState.totalUp} of ${clusterSize} up, majority ${raftState.majority} required.`
        : `Lock Lease & Fencing Trace: ${trace.verdictLabel}.`,
    );
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next: TabId = activeTab === 'raft-quorum' ? 'fencing-trace' : 'raft-quorum';
      switchTab(next, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      switchTab('raft-quorum', true);
    } else if (e.key === 'End') {
      e.preventDefault();
      switchTab('fencing-trace', true);
    }
  };

  const selectClusterSize = (next: ClusterSize) => {
    setClusterSize(next);
    setDownNodes(new Set());
    const maj = Math.floor(next / 2) + 1;
    setLiveMsg(`Cluster resized to ${next} nodes. Majority required: ${maj}.`);
  };

  const toggleNode = (id: string) => {
    setDownNodes((prev) => {
      const next = new Set(prev);
      const goingDown = !next.has(id);
      if (goingDown) next.add(id);
      else next.delete(id);
      const after = buildNodes(clusterSize, next, partitioned);
      setLiveMsg(
        `${id} marked ${goingDown ? 'down' : 'up'}. ${after.totalUp} of ${clusterSize} online; ${
          after.quorumState === 'halted'
            ? 'no quorum, writes rejected.'
            : partitioned
              ? `Partition A ${after.partAUp}/${after.partATotal}, Partition B ${after.partBUp}/${after.partBTotal}.`
              : 'quorum intact, leader active.'
        }`,
      );
      return next;
    });
  };

  const togglePartition = () => {
    setPartitioned((prev) => {
      const next = !prev;
      const after = buildNodes(clusterSize, downNodes, next);
      setLiveMsg(
        next
          ? `Network partition enabled: Partition A has ${after.partAUp}/${after.partATotal} up, Partition B has ${after.partBUp}/${after.partBTotal} up (majority ${after.majority}).`
          : `Network partition healed: ${after.totalUp} of ${clusterSize} nodes connected.`,
      );
      return next;
    });
  };

  const resetRaft = () => {
    setClusterSize(5);
    setDownNodes(new Set());
    setPartitioned(false);
    setLiveMsg('Reset Raft cluster to 5 online nodes, no partition.');
  };

  const leaderEligibilityText = raftState.partAHasQuorum || raftState.partBHasQuorum
    ? 'Can elect leader'
    : 'No quorum — blocked';

  const writeStatusText = !partitioned
    ? raftState.totalUp >= raftState.majority
      ? 'Writes accepted'
      : 'Cluster halted'
    : raftState.partAHasQuorum || raftState.partBHasQuorum
      ? 'Minority writes rejected'
      : 'Cluster halted';

  const writeTone: 'ok' | 'warn' | 'err' = !partitioned
    ? raftState.totalUp >= raftState.majority
      ? 'ok'
      : 'err'
    : raftState.partAHasQuorum || raftState.partBHasQuorum
      ? 'warn'
      : 'err';

  const tabRaftId = `${uid}-tab-raft`;
  const tabFenceId = `${uid}-tab-fence`;
  const panelRaftId = `${uid}-panel-raft`;
  const panelFenceId = `${uid}-panel-fence`;
  const ttlId = `${uid}-ttl`;
  const pauseId = `${uid}-pause`;

  return (
    <section
      className="sp-con-lab"
      aria-labelledby={`${uid}-heading`}
      data-sp-consensus-lab=""
      data-sp-active-tab={activeTab}
      data-sp-cluster-size={String(clusterSize)}
      data-sp-partition={partitioned ? 'on' : 'off'}
      data-sp-quorum-state={raftState.quorumState}
      data-sp-gc-pause={gcPause ? 'on' : 'off'}
      data-sp-fencing={fencingEnabled ? 'on' : 'off'}
      data-sp-lock-verdict={trace.verdict}
    >
      <style>{LAB_CSS}</style>

      <header className="sp-con-head">
        <p className="sp-con-kicker">Interactive lab · Offline simulation</p>
        <h3 id={`${uid}-heading`} className="sp-con-title">
          Quorum, Split-Brain &amp; Fencing Token Simulator
        </h3>
        <p className="sp-con-sub">
          Inspect how Raft quorum intersection prevents split-brain during outages and partitions,
          then trace what happens when a paused lock holder resumes after lease expiry with and
          without storage-enforced fencing tokens.
        </p>
      </header>

      <div
        className="sp-con-tablist"
        role="tablist"
        aria-label="Consensus and locking simulations"
        onKeyDown={handleTabKeyDown}
      >
        <button
          ref={raftTabRef}
          id={tabRaftId}
          type="button"
          role="tab"
          className="sp-con-tab"
          aria-selected={activeTab === 'raft-quorum'}
          aria-controls={panelRaftId}
          tabIndex={activeTab === 'raft-quorum' ? 0 : -1}
          onClick={() => switchTab('raft-quorum')}
        >
          Raft Quorum Simulator
        </button>
        <button
          ref={fencingTabRef}
          id={tabFenceId}
          type="button"
          role="tab"
          className="sp-con-tab"
          aria-selected={activeTab === 'fencing-trace'}
          aria-controls={panelFenceId}
          tabIndex={activeTab === 'fencing-trace' ? 0 : -1}
          onClick={() => switchTab('fencing-trace')}
        >
          Lock Lease &amp; Fencing Token Trace
        </button>
      </div>

      {/* Tab 1: Raft Quorum Simulator */}
      <div
        id={panelRaftId}
        role="tabpanel"
        aria-labelledby={tabRaftId}
        className="sp-con-panel"
        hidden={activeTab !== 'raft-quorum'}
      >
        <div className="sp-con-controls">
          <div className="sp-con-ctrl-group" role="group" aria-label="Cluster size">
            <span className="sp-con-ctrl-label">Cluster size (N):</span>
            {CLUSTER_SIZES.map((n) => (
              <button
                key={n}
                type="button"
                className="sp-con-btn"
                aria-pressed={clusterSize === n}
                onClick={() => selectClusterSize(n)}
              >
                N = {n}
              </button>
            ))}
          </div>

          <label className="sp-con-check">
            <input
              type="checkbox"
              checked={partitioned}
              onChange={togglePartition}
            />
            Network partition split
          </label>

          <button type="button" className="sp-con-btn" onClick={resetRaft}>
            Reset cluster
          </button>
        </div>

        <div className="sp-con-metrics">
          <div className="sp-con-metric">
            <div className="sp-con-metric-label">Majority required</div>
            <div className="sp-con-metric-val" data-sp-metric="quorum-required">
              {raftState.majority} of {clusterSize}
            </div>
          </div>
          <div className="sp-con-metric">
            <div className="sp-con-metric-label">Fault tolerance (f)</div>
            <div className="sp-con-metric-val" data-sp-metric="fault-tolerance">
              {raftState.maxFaults} {raftState.maxFaults === 1 ? 'crash' : 'crashes'}
            </div>
          </div>
          <div className="sp-con-metric">
            <div className="sp-con-metric-label">Leader election</div>
            <div
              className="sp-con-metric-val"
              data-sp-metric="leader-eligibility"
              data-sp-tone={raftState.partAHasQuorum || raftState.partBHasQuorum ? 'ok' : 'err'}
            >
              {leaderEligibilityText}
            </div>
          </div>
          <div className="sp-con-metric">
            <div className="sp-con-metric-label">Write path</div>
            <div
              className="sp-con-metric-val"
              data-sp-metric="write-status"
              data-sp-tone={writeTone}
            >
              {writeStatusText}
            </div>
          </div>
        </div>

        {!partitioned ? (
          <div
            className="sp-con-zone"
            data-sp-zone-quorum={raftState.totalUp >= raftState.majority ? 'true' : 'false'}
          >
            <div className="sp-con-zone-head">
              <h4 className="sp-con-zone-title">
                Connected cluster ({raftState.totalUp} / {clusterSize} online)
              </h4>
              <span
                className="sp-con-badge"
                data-sp-tone={raftState.totalUp >= raftState.majority ? 'ok' : 'err'}
              >
                {raftState.totalUp >= raftState.majority ? 'Quorum intact' : 'No quorum'}
              </span>
            </div>
            <div className="sp-con-nodes">
              {raftState.nodes.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  className="sp-con-node"
                  data-sp-node={node.id}
                  data-sp-up={node.up ? 'true' : 'false'}
                  data-sp-role={node.role}
                  aria-pressed={!node.up}
                  aria-label={`${node.id}: ${node.up ? 'online' : 'offline'}, ${node.role}. Toggle outage.`}
                  onClick={() => toggleNode(node.id)}
                >
                  <span className="sp-con-node-id">{node.id}</span>
                  <span className="sp-con-node-role">{node.role}</span>
                  <span className="sp-con-node-state">{node.up ? 'Up (click to stop)' : 'Down (click to start)'}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="sp-con-cluster-grid" data-sp-split="true">
            {(['A', 'B'] as const).map((part) => {
              const partNodes = raftState.nodes.filter((n) => n.partition === part);
              const upCount = part === 'A' ? raftState.partAUp : raftState.partBUp;
              const hasQuorum = part === 'A' ? raftState.partAHasQuorum : raftState.partBHasQuorum;
              return (
                <div
                  key={part}
                  className="sp-con-zone"
                  data-sp-partition-zone={part}
                  data-sp-zone-quorum={hasQuorum ? 'true' : 'false'}
                >
                  <div className="sp-con-zone-head">
                    <h4 className="sp-con-zone-title">
                      Partition {part} ({upCount} / {partNodes.length} up)
                    </h4>
                    <span
                      className="sp-con-badge"
                      data-sp-tone={hasQuorum ? 'ok' : 'err'}
                    >
                      {hasQuorum ? 'Majority — writes accepted' : 'Minority — writes rejected'}
                    </span>
                  </div>
                  <div className="sp-con-nodes">
                    {partNodes.map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        className="sp-con-node"
                        data-sp-node={node.id}
                        data-sp-up={node.up ? 'true' : 'false'}
                        data-sp-role={node.role}
                        aria-pressed={!node.up}
                        aria-label={`Partition ${part} ${node.id}: ${node.up ? 'online' : 'offline'}, ${node.role}. Toggle outage.`}
                        onClick={() => toggleNode(node.id)}
                      >
                        <span className="sp-con-node-id">{node.id}</span>
                        <span className="sp-con-node-role">{node.role}</span>
                        <span className="sp-con-node-state">{node.up ? 'Up (click to stop)' : 'Down (click to start)'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div
          className="sp-con-banner"
          data-sp-tone={writeTone}
        >
          {!partitioned ? (
            raftState.totalUp >= raftState.majority ? (
              <>
                <strong>Quorum satisfied ({raftState.totalUp} &ge; {raftState.majority}).</strong>{' '}
                A single leader replicates writes to at least {raftState.majority} nodes. Losing up to{' '}
                {raftState.totalUp - raftState.majority} more{' '}
                {raftState.totalUp - raftState.majority === 1 ? 'node' : 'nodes'} keeps consensus available.
              </>
            ) : (
              <>
                <strong>No quorum ({raftState.totalUp} &lt; {raftState.majority}).</strong>{' '}
                Safety holds: remaining nodes refuse to elect a leader or commit writes because they
                cannot prove they see the latest committed entry.
              </>
            )
          ) : raftState.partAHasQuorum ? (
            <>
              <strong>Split-brain prevented.</strong> Partition A holds {raftState.partAUp} online
              nodes (&ge; {raftState.majority}) and keeps serving writes. Partition B holds{' '}
              {raftState.partBUp} (&lt; {raftState.majority}) and rejects all writes until healed.
            </>
          ) : raftState.partBHasQuorum ? (
            <>
              <strong>Split-brain prevented.</strong> Partition B holds {raftState.partBUp} online
              nodes (&ge; {raftState.majority}); Partition A lost quorum ({raftState.partAUp}) and
              rejects writes.
            </>
          ) : (
            <>
              <strong>Cluster halted on both sides.</strong> Neither Partition A ({raftState.partAUp})
              nor Partition B ({raftState.partBUp}) reaches majority ({raftState.majority}). Raft
              chooses safety over availability (CP) until nodes recover or the partition heals.
            </>
          )}
        </div>
        <p className="sp-con-caption">
          Model: <code>majority = floor(N / 2) + 1</code>. Partition split divides nodes into{' '}
          <code>ceil(N / 2)</code> (Partition A) and <code>floor(N / 2)</code> (Partition B). Click any
          node button to simulate a crash or recovery.
        </p>
      </div>

      {/* Tab 2: Lock Lease & Fencing Token Trace */}
      <div
        id={panelFenceId}
        role="tabpanel"
        aria-labelledby={tabFenceId}
        className="sp-con-panel"
        hidden={activeTab !== 'fencing-trace'}
      >
        <div className="sp-con-controls">
          <label className="sp-con-check">
            <input
              type="checkbox"
              checked={gcPause}
              onChange={(e) => {
                const next = e.target.checked;
                setGcPause(next);
                const preview = buildFencingTrace(next, fencingEnabled, ttlSec, pauseSec);
                setLiveMsg(`GC pause ${next ? 'enabled' : 'disabled'}. Verdict: ${preview.verdictLabel}.`);
              }}
            />
            GC pause on Lock Holder A
          </label>

          <label className="sp-con-check">
            <input
              type="checkbox"
              checked={fencingEnabled}
              onChange={(e) => {
                const next = e.target.checked;
                setFencingEnabled(next);
                const preview = buildFencingTrace(gcPause, next, ttlSec, pauseSec);
                setLiveMsg(
                  `Storage fencing check ${next ? 'enabled' : 'disabled'}. Verdict: ${preview.verdictLabel}.`,
                );
              }}
            />
            Storage checks fencing token
          </label>

          <div className="sp-con-num-field">
            <label htmlFor={ttlId}>Lease TTL (s)</label>
            <input
              id={ttlId}
              className="sp-con-input"
              type="text"
              inputMode="numeric"
              value={ttlDraft}
              aria-label="Lease TTL in seconds"
              onChange={(e) => setTtlDraft(e.target.value)}
              onBlur={() => setTtlDraft(String(clampInt(ttlDraft, 5, 60, 10)))}
            />
          </div>

          <div className="sp-con-num-field">
            <label htmlFor={pauseId}>Pause (s)</label>
            <input
              id={pauseId}
              className="sp-con-input"
              type="text"
              inputMode="numeric"
              value={pauseDraft}
              disabled={!gcPause}
              aria-label="GC pause duration in seconds"
              onChange={(e) => setPauseDraft(e.target.value)}
              onBlur={() => setPauseDraft(String(clampInt(pauseDraft, 1, 60, 15)))}
            />
          </div>
        </div>

        <div className="sp-con-metrics">
          <div className="sp-con-metric">
            <div className="sp-con-metric-label">Outcome verdict</div>
            <div
              className="sp-con-metric-val"
              data-sp-metric="fencing-verdict"
              data-sp-tone={trace.verdict === 'corrupted' ? 'err' : 'ok'}
            >
              {trace.verdictLabel}
            </div>
          </div>
          <div className="sp-con-metric">
            <div className="sp-con-metric-label">Final stored value</div>
            <div
              className="sp-con-metric-val"
              data-sp-metric="stored-value"
              data-sp-tone={trace.verdict === 'corrupted' ? 'err' : 'ok'}
            >
              {trace.storedValue}
            </div>
          </div>
          <div className="sp-con-metric">
            <div className="sp-con-metric-label">Highest token seen</div>
            <div className="sp-con-metric-val" data-sp-metric="highest-token">
              {trace.highestToken}
            </div>
          </div>
          <div className="sp-con-metric">
            <div className="sp-con-metric-label">Holder A status</div>
            <div className="sp-con-metric-val" data-sp-metric="holder-a-status">
              {trace.holderAStatus}
            </div>
          </div>
        </div>

        <div
          className="sp-con-table-wrap"
          role="region"
          tabIndex={0}
          aria-label="Lock lease and fencing token execution trace"
        >
          <table className="sp-con-table">
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Time</th>
                <th scope="col">Actor</th>
                <th scope="col">Event</th>
                <th scope="col">Token</th>
                <th scope="col">Storage state</th>
              </tr>
            </thead>
            <tbody>
              {trace.rows.map((row) => (
                <tr key={row.step} data-sp-row-outcome={row.outcome}>
                  <td>{row.step}</td>
                  <td><code>{row.time}</code></td>
                  <td><strong>{row.actor}</strong></td>
                  <td>{row.event}</td>
                  <td><code>{row.token}</code></td>
                  <td><code>{row.storageValue}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          className="sp-con-banner"
          data-sp-tone={trace.verdict === 'corrupted' ? 'err' : 'ok'}
        >
          <strong>{trace.verdictLabel}.</strong> {trace.summary}
        </div>
        <p className="sp-con-caption">
          Adapted from Kleppmann (2016): tokens <code>33</code> and <code>34</code> come from the
          consensus-backed lock service (ZooKeeper <code>czxid</code>, etcd revision, or Consul{' '}
          <code>LockIndex</code>). Random Redlock strings lack order and cannot satisfy the{' '}
          <code>token &lt; highest</code> check. Valid inputs clamp to TTL <code>5–60 s</code> and
          pause <code>1–60 s</code> on blur.
        </p>
      </div>

      <p className="sp-con-live" aria-live="polite" data-sp-live-status="">
        {liveMsg}
      </p>
    </section>
  );
}
