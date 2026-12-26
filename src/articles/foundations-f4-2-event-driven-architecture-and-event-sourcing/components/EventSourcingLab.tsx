import { useId, useMemo, useRef, useState } from 'react';

type EventType =
  | 'OrderPlaced'
  | 'PaymentAuthorized'
  | 'ItemShipped'
  | 'OrderRefunded';

type SchemaMode = 'v1' | 'v2';
type SnapshotInterval = 0 | 3 | 5;

interface BaseEventPayload {
  orderId: string;
  customerRef: string;
  sku: string;
  qty: number;
  amountCents: number;
  /** Ciphertext stands in for envelope-encrypted customer PII keyed by customerRef. */
  encryptedPii?: string;
  /** Present natively on v2 OrderPlaced events; absent on legacy v1 OrderPlaced events. */
  currency?: string;
  salesChannel?: string;
  discountCents?: number;
  note?: string;
}

interface StoredEvent {
  seq: number;
  eventId: string;
  streamId: string;
  type: EventType;
  schemaVersion: 1 | 2;
  occurredAt: string;
  correlationId: string;
  payload: BaseEventPayload;
}

interface NormalizedEvent extends StoredEvent {
  effectiveSchema: 1 | 2;
  upcasted: boolean;
  currency?: string;
  salesChannel?: string;
  discountCents?: number;
}

interface OrderProjection {
  orderId: string;
  customerRef: string;
  customerName: string;
  customerEmail: string;
  shippingCity: string;
  sku: string;
  qty: number;
  status: 'placed' | 'authorized' | 'shipped' | 'refunded';
  grossCents: number;
  refundedCents: number;
  currency: string;
  salesChannel: string;
  discountCents: number;
  lastSeq: number;
  sourceSchema: string;
}

interface ProjectionState {
  orders: Record<string, OrderProjection>;
  inventoryDeltaBySku: Record<string, number>;
  grossRevenueCents: number;
  refundedCents: number;
  piiRedactedCount: number;
}

interface SnapshotEntry {
  seq: number;
  schemaMode: SchemaMode;
  state: ProjectionState;
}

const PII_VAULT_FIXTURE: Record<
  string,
  { name: string; email: string; city: string; keyId: string }
> = {
  cust_42: {
    name: 'Asha Patel',
    email: 'asha.patel@example.invalid',
    city: 'Seattle, WA',
    keyId: 'dek:cust_42:v1',
  },
  cust_87: {
    name: 'Tomas Rivera',
    email: 'tomas.rivera@example.invalid',
    city: 'Austin, TX',
    keyId: 'dek:cust_87:v1',
  },
};

const SEED_EVENTS: StoredEvent[] = [
  {
    seq: 1,
    eventId: 'evt_0001',
    streamId: 'order-1001',
    type: 'OrderPlaced',
    schemaVersion: 1,
    occurredAt: '2026-12-22T09:00:00Z',
    correlationId: 'cor_1001',
    payload: {
      orderId: 'ord_1001',
      customerRef: 'cust_42',
      sku: 'NL-BOOT-09',
      qty: 1,
      amountCents: 14000,
      encryptedPii: 'enc:9f2c71a4...c801',
    },
  },
  {
    seq: 2,
    eventId: 'evt_0002',
    streamId: 'order-1001',
    type: 'PaymentAuthorized',
    schemaVersion: 1,
    occurredAt: '2026-12-22T09:00:04Z',
    correlationId: 'cor_1001',
    payload: {
      orderId: 'ord_1001',
      customerRef: 'cust_42',
      sku: 'NL-BOOT-09',
      qty: 1,
      amountCents: 14000,
      note: 'auth_8821',
    },
  },
  {
    seq: 3,
    eventId: 'evt_0003',
    streamId: 'order-1002',
    type: 'OrderPlaced',
    schemaVersion: 1,
    occurredAt: '2026-12-22T09:01:12Z',
    correlationId: 'cor_1002',
    payload: {
      orderId: 'ord_1002',
      customerRef: 'cust_87',
      sku: 'NL-PACK-22',
      qty: 2,
      amountCents: 18000,
      encryptedPii: 'enc:4b8e110d...32aa',
    },
  },
  {
    seq: 4,
    eventId: 'evt_0004',
    streamId: 'order-1001',
    type: 'ItemShipped',
    schemaVersion: 1,
    occurredAt: '2026-12-22T09:04:30Z',
    correlationId: 'cor_1001',
    payload: {
      orderId: 'ord_1001',
      customerRef: 'cust_42',
      sku: 'NL-BOOT-09',
      qty: 1,
      amountCents: 0,
      note: 'trk_SEA_441',
    },
  },
  {
    seq: 5,
    eventId: 'evt_0005',
    streamId: 'order-1002',
    type: 'PaymentAuthorized',
    schemaVersion: 1,
    occurredAt: '2026-12-22T09:05:18Z',
    correlationId: 'cor_1002',
    payload: {
      orderId: 'ord_1002',
      customerRef: 'cust_87',
      sku: 'NL-PACK-22',
      qty: 2,
      amountCents: 18000,
      note: 'auth_8894',
    },
  },
  {
    seq: 6,
    eventId: 'evt_0006',
    streamId: 'order-1003',
    type: 'OrderPlaced',
    schemaVersion: 2,
    occurredAt: '2026-12-22T09:06:45Z',
    correlationId: 'cor_1003',
    payload: {
      orderId: 'ord_1003',
      customerRef: 'cust_42',
      sku: 'NL-COAT-04',
      qty: 1,
      amountCents: 22000,
      encryptedPii: 'enc:d15c08fa...7e90',
      currency: 'USD',
      salesChannel: 'mobile-ios',
      discountCents: 2000,
    },
  },
  {
    seq: 7,
    eventId: 'evt_0007',
    streamId: 'order-1002',
    type: 'ItemShipped',
    schemaVersion: 1,
    occurredAt: '2026-12-22T09:09:02Z',
    correlationId: 'cor_1002',
    payload: {
      orderId: 'ord_1002',
      customerRef: 'cust_87',
      sku: 'NL-PACK-22',
      qty: 2,
      amountCents: 0,
      note: 'trk_AUS_119',
    },
  },
  {
    seq: 8,
    eventId: 'evt_0008',
    streamId: 'order-1001',
    type: 'OrderRefunded',
    schemaVersion: 1,
    occurredAt: '2026-12-22T09:12:40Z',
    correlationId: 'cor_1001',
    payload: {
      orderId: 'ord_1001',
      customerRef: 'cust_42',
      sku: 'NL-BOOT-09',
      qty: 1,
      amountCents: 14000,
      note: 'size_exchange',
    },
  },
];

function emptyProjection(): ProjectionState {
  return {
    orders: {},
    inventoryDeltaBySku: {},
    grossRevenueCents: 0,
    refundedCents: 0,
    piiRedactedCount: 0,
  };
}

function cloneState(state: ProjectionState): ProjectionState {
  const orders: Record<string, OrderProjection> = {};
  for (const [k, v] of Object.entries(state.orders)) {
    orders[k] = { ...v };
  }
  return {
    orders,
    inventoryDeltaBySku: { ...state.inventoryDeltaBySku },
    grossRevenueCents: state.grossRevenueCents,
    refundedCents: state.refundedCents,
    piiRedactedCount: state.piiRedactedCount,
  };
}

function upcastEvent(ev: StoredEvent, schemaMode: SchemaMode): NormalizedEvent {
  if (schemaMode === 'v1' || ev.type !== 'OrderPlaced') {
    return {
      ...ev,
      effectiveSchema: ev.schemaVersion,
      upcasted: false,
      currency: ev.payload.currency,
      salesChannel: ev.payload.salesChannel,
      discountCents: ev.payload.discountCents,
    };
  }
  if (ev.schemaVersion === 1) {
    return {
      ...ev,
      effectiveSchema: 2,
      upcasted: true,
      currency: 'USD',
      salesChannel: 'web (upcast default)',
      discountCents: 0,
    };
  }
  return {
    ...ev,
    effectiveSchema: 2,
    upcasted: false,
    currency: ev.payload.currency ?? 'USD',
    salesChannel: ev.payload.salesChannel ?? 'web (upcast default)',
    discountCents: ev.payload.discountCents ?? 0,
  };
}

function resolvePii(customerRef: string, shreddedCust42: boolean) {
  if (customerRef === 'cust_42' && shreddedCust42) {
    return {
      name: '[redacted: key shredded]',
      email: '[redacted: key shredded]',
      city: '[redacted: key shredded]',
      redacted: true,
    };
  }
  const entry = PII_VAULT_FIXTURE[customerRef];
  if (!entry) {
    return { name: customerRef, email: '[unknown]', city: '[unknown]', redacted: false };
  }
  return { name: entry.name, email: entry.email, city: entry.city, redacted: false };
}

function applyEvent(
  prev: ProjectionState,
  raw: StoredEvent,
  schemaMode: SchemaMode,
  shreddedCust42: boolean,
): ProjectionState {
  const ev = upcastEvent(raw, schemaMode);
  const next = cloneState(prev);
  const { orderId, customerRef, sku, qty, amountCents } = ev.payload;

  if (ev.type === 'OrderPlaced') {
    const pii = resolvePii(customerRef, shreddedCust42);
    const currencyLabel =
      schemaMode === 'v2' ? (ev.currency ?? 'USD') : (ev.payload.currency ?? '—');
    const channelLabel =
      schemaMode === 'v2'
        ? (ev.salesChannel ?? 'web (upcast default)')
        : (ev.payload.salesChannel ?? 'missing (v1 raw)');
    const discountValue =
      schemaMode === 'v2' ? (ev.discountCents ?? 0) : (ev.payload.discountCents ?? 0);

    next.orders[orderId] = {
      orderId,
      customerRef,
      customerName: pii.name,
      customerEmail: pii.email,
      shippingCity: pii.city,
      sku,
      qty,
      status: 'placed',
      grossCents: amountCents,
      refundedCents: 0,
      currency: currencyLabel,
      salesChannel: channelLabel,
      discountCents: discountValue,
      lastSeq: ev.seq,
      sourceSchema: ev.upcasted ? 'v1→v2' : `v${ev.schemaVersion}`,
    };
    next.grossRevenueCents += amountCents;
    next.inventoryDeltaBySku[sku] = (next.inventoryDeltaBySku[sku] ?? 0) - qty;
    if (pii.redacted) {
      next.piiRedactedCount += 1;
    }
    return next;
  }

  const existing = next.orders[orderId];
  if (!existing) {
    return next;
  }
  existing.lastSeq = ev.seq;

  if (ev.type === 'PaymentAuthorized') {
    existing.status = 'authorized';
  } else if (ev.type === 'ItemShipped') {
    existing.status = 'shipped';
  } else if (ev.type === 'OrderRefunded') {
    existing.status = 'refunded';
    existing.refundedCents += amountCents;
    next.refundedCents += amountCents;
    next.inventoryDeltaBySku[sku] = (next.inventoryDeltaBySku[sku] ?? 0) + qty;
  }

  return next;
}

function formatMoney(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

const LAB_CSS = `
.sp-es-lab {
  margin: 1.8rem 0;
  padding: 20px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
}
.sp-es-head {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--sp-border);
}
.sp-es-kicker {
  margin: 0 0 4px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sp-accent);
}
.sp-es-title {
  margin: 0 0 6px;
  font-size: 1.25rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}
.sp-es-sub {
  margin: 0;
  font-size: 0.88rem;
  color: var(--sp-ink-secondary);
  max-width: 68ch;
  line-height: 1.5;
}
.sp-es-controls {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
}
@media (max-width: 860px) {
  .sp-es-controls { grid-template-columns: minmax(0, 1fr); }
}
.sp-es-card {
  margin: 0;
  padding: 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-es-card-label {
  display: block;
  margin: 0 0 8px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-es-seg {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sp-es-btn {
  padding: 6px 11px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-size: 0.8rem;
  font-weight: 600;
}
.sp-es-btn:hover:not(:disabled) {
  border-color: var(--sp-accent);
}
.sp-es-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.sp-es-btn[aria-pressed="true"] {
  background: var(--sp-accent);
  border-color: var(--sp-accent);
  color: var(--sp-bg);
}
.sp-es-btn-danger[aria-pressed="true"] {
  background: var(--sp-status-failed-soft);
  border-color: var(--sp-status-failed);
  color: var(--sp-diff-rm-ink);
}
.sp-es-card-note {
  margin: 8px 0 0;
  font-size: 0.77rem;
  line-height: 1.45;
  color: var(--sp-ink-secondary);
}
.sp-es-append-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-es-btn-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sp-es-slider-box {
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
}
.sp-es-slider-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}
.sp-es-slider-head label {
  font-family: var(--sp-font-mono);
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink);
}
.sp-es-slider-readout {
  font-family: var(--sp-font-mono);
  font-size: 0.8rem;
  color: var(--sp-ink-secondary);
}
.sp-es-range {
  width: 100%;
  accent-color: var(--sp-accent);
}
.sp-es-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}
@media (max-width: 780px) {
  .sp-es-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 440px) {
  .sp-es-metrics { grid-template-columns: minmax(0, 1fr); }
}
.sp-es-metric {
  padding: 11px 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-es-metric-label {
  font-family: var(--sp-font-mono);
  font-size: 0.69rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-es-metric-value {
  margin-top: 3px;
  font-family: var(--sp-font-mono);
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--sp-ink);
  overflow-wrap: anywhere;
}
.sp-es-metric-sub {
  margin-top: 2px;
  font-size: 0.74rem;
  color: var(--sp-ink-secondary);
}
.sp-es-status {
  margin-top: 12px;
  padding: 8px 12px;
  border-left: 3px solid var(--sp-accent);
  border-radius: 4px;
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
  color: var(--sp-ink);
}
.sp-es-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 14px;
  margin-top: 14px;
}
@media (max-width: 900px) {
  .sp-es-grid { grid-template-columns: minmax(0, 1fr); }
}
.sp-es-panel {
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
  overflow: hidden;
  min-width: 0;
}
.sp-es-panel-head {
  padding: 9px 12px;
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-es-scroll {
  overflow-x: auto;
  max-width: 100%;
}
.sp-es-scroll:focus-visible {
  outline: none;
  box-shadow: var(--sp-focus-ring);
}
.sp-es-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.79rem;
  line-height: 1.4;
}
.sp-es-table th,
.sp-es-table td {
  padding: 7px 10px;
  border-top: 1px solid var(--sp-border);
  text-align: left;
  vertical-align: top;
}
.sp-es-table thead th {
  border-top: none;
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.69rem;
  font-weight: 700;
  color: var(--sp-ink-secondary);
  white-space: nowrap;
}
.sp-es-row-dim {
  opacity: 0.45;
}
.sp-es-row-snap td {
  background: var(--sp-accent-soft);
}
.sp-es-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-family: var(--sp-font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  border: 1px solid transparent;
  white-space: nowrap;
}
.sp-es-badge-healthy {
  background: var(--sp-status-healthy-soft);
  color: var(--sp-diff-add-ink);
  border-color: var(--sp-status-healthy);
}
.sp-es-badge-failed {
  background: var(--sp-status-failed-soft);
  color: var(--sp-diff-rm-ink);
  border-color: var(--sp-status-failed);
}
.sp-es-badge-degraded {
  background: var(--sp-status-degraded-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-degraded);
}
.sp-es-badge-accent {
  background: var(--sp-accent-soft);
  color: var(--sp-ink);
  border-color: var(--sp-accent);
}
.sp-es-badge-neutral {
  background: var(--sp-surface-subtle);
  color: var(--sp-ink-secondary);
  border-color: var(--sp-border-strong);
}
.sp-es-inv {
  padding: 10px 12px;
  border-top: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-family: var(--sp-font-mono);
  font-size: 0.75rem;
}
.sp-es-empty {
  margin: 0;
  padding: 14px 12px;
  font-size: 0.82rem;
  color: var(--sp-ink-secondary);
}
.sp-es-assumptions {
  margin: 12px 0 0;
  font-size: 0.76rem;
  line-height: 1.5;
  color: var(--sp-ink-secondary);
}
`;

export default function EventSourcingLab() {
  const headingId = useId();
  const sliderId = useId();
  const nextOrderSeqRef = useRef<number>(1004);
  const statusRef = useRef<string>(
    'Loaded 8 immutable events. Replaying full stream (events 1–8) with no snapshot.',
  );

  const [events, setEvents] = useState<StoredEvent[]>(SEED_EVENTS);
  const [cursor, setCursor] = useState<number>(SEED_EVENTS.length);
  const [schemaMode, setSchemaMode] = useState<SchemaMode>('v1');
  const [snapshotEvery, setSnapshotEvery] = useState<SnapshotInterval>(0);
  const [shreddedCust42, setShreddedCust42] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>(statusRef.current);

  function announce(msg: string) {
    statusRef.current = msg;
    setStatusMessage(msg);
  }

  const replayResult = useMemo(() => {
    const visibleEvents = events.slice(0, cursor);
    const snapshots: SnapshotEntry[] = [];

    if (snapshotEvery > 0) {
      let running = emptyProjection();
      for (let i = 0; i < events.length; i += 1) {
        const ev = events[i]!;
        running = applyEvent(running, ev, schemaMode, shreddedCust42);
        if (ev.seq % snapshotEvery === 0) {
          snapshots.push({
            seq: ev.seq,
            schemaMode,
            state: cloneState(running),
          });
        }
      }
    }

    const usableSnapshot =
      snapshotEvery > 0
        ? [...snapshots].reverse().find((s) => s.seq <= cursor) ?? null
        : null;

    const startSeq = usableSnapshot ? usableSnapshot.seq : 0;
    const baseState = usableSnapshot ? cloneState(usableSnapshot.state) : emptyProjection();
    const tailEvents = visibleEvents.slice(startSeq);

    let state = baseState;
    for (const ev of tailEvents) {
      state = applyEvent(state, ev, schemaMode, shreddedCust42);
    }

    const upcastedCount = visibleEvents.filter(
      (ev) => schemaMode === 'v2' && ev.type === 'OrderPlaced' && ev.schemaVersion === 1,
    ).length;

    return {
      state,
      snapshotSeq: usableSnapshot?.seq ?? null,
      eventsSkipped: startSeq,
      eventsReplayed: tailEvents.length,
      upcastedCount,
    };
  }, [events, cursor, schemaMode, snapshotEvery, shreddedCust42]);

  function latestOrderFor(filter?: (o: OrderProjection) => boolean): OrderProjection | null {
    const fullOrders: Record<string, { orderId: string; customerRef: string; sku: string; qty: number; amountCents: number; status: OrderProjection['status'] }> = {};
    for (const ev of events) {
      if (ev.type === 'OrderPlaced') {
        fullOrders[ev.payload.orderId] = {
          orderId: ev.payload.orderId,
          customerRef: ev.payload.customerRef,
          sku: ev.payload.sku,
          qty: ev.payload.qty,
          amountCents: ev.payload.amountCents,
          status: 'placed',
        };
      } else {
        const o = fullOrders[ev.payload.orderId];
        if (!o) continue;
        if (ev.type === 'PaymentAuthorized') o.status = 'authorized';
        if (ev.type === 'ItemShipped') o.status = 'shipped';
        if (ev.type === 'OrderRefunded') o.status = 'refunded';
      }
    }
    const list = Object.values(fullOrders).reverse();
    for (const item of list) {
      const candidate: OrderProjection = {
        orderId: item.orderId,
        customerRef: item.customerRef,
        customerName: '',
        customerEmail: '',
        shippingCity: '',
        sku: item.sku,
        qty: item.qty,
        status: item.status,
        grossCents: item.amountCents,
        refundedCents: 0,
        currency: 'USD',
        salesChannel: 'web',
        discountCents: 0,
        lastSeq: events.length,
        sourceSchema: 'v2',
      };
      if (!filter || filter(candidate)) return candidate;
    }
    return null;
  }

  function appendEvent(kind: EventType) {
    const nextSeq = events.length + 1;
    const eventId = `evt_${String(nextSeq).padStart(4, '0')}`;
    const minute = String(13 + nextSeq).padStart(2, '0');
    const occurredAt = `2026-12-22T09:${minute}:00Z`;
    let newEvent: StoredEvent;

    if (kind === 'OrderPlaced') {
      const ordNum = nextOrderSeqRef.current;
      nextOrderSeqRef.current += 1;
      const orderId = `ord_${ordNum}`;
      const customerRef = ordNum % 2 === 0 ? 'cust_42' : 'cust_87';
      const sku = ordNum % 2 === 0 ? 'NL-BOOT-09' : 'NL-PACK-22';
      const amountCents = ordNum % 2 === 0 ? 14000 : 9500;
      newEvent = {
        seq: nextSeq,
        eventId,
        streamId: `order-${ordNum}`,
        type: 'OrderPlaced',
        schemaVersion: 2,
        occurredAt,
        correlationId: `cor_${ordNum}`,
        payload: {
          orderId,
          customerRef,
          sku,
          qty: 1,
          amountCents,
          encryptedPii:
            customerRef === 'cust_42' ? 'enc:9f2c71a4...new9' : 'enc:4b8e110d...new2',
          currency: 'USD',
          salesChannel: 'web',
          discountCents: 0,
        },
      };
    } else if (kind === 'PaymentAuthorized') {
      const target = latestOrderFor((o) => o.status === 'placed');
      if (!target) {
        announce('Append OrderPlaced first: no placed order awaits payment authorization.');
        return;
      }
      newEvent = {
        seq: nextSeq,
        eventId,
        streamId: target.orderId.replace('ord_', 'order-'),
        type: 'PaymentAuthorized',
        schemaVersion: 1,
        occurredAt,
        correlationId: target.orderId.replace('ord_', 'cor_'),
        payload: {
          orderId: target.orderId,
          customerRef: target.customerRef,
          sku: target.sku,
          qty: target.qty,
          amountCents: target.grossCents,
          note: `auth_${nextSeq}01`,
        },
      };
    } else if (kind === 'ItemShipped') {
      const target = latestOrderFor((o) => o.status === 'authorized');
      if (!target) {
        announce('Append PaymentAuthorized first: no authorized order is ready to ship.');
        return;
      }
      newEvent = {
        seq: nextSeq,
        eventId,
        streamId: target.orderId.replace('ord_', 'order-'),
        type: 'ItemShipped',
        schemaVersion: 1,
        occurredAt,
        correlationId: target.orderId.replace('ord_', 'cor_'),
        payload: {
          orderId: target.orderId,
          customerRef: target.customerRef,
          sku: target.sku,
          qty: target.qty,
          amountCents: 0,
          note: `trk_${nextSeq}09`,
        },
      };
    } else {
      const target = latestOrderFor((o) => o.status !== 'refunded');
      if (!target) {
        announce('All orders are already refunded; append OrderPlaced to start another stream.');
        return;
      }
      newEvent = {
        seq: nextSeq,
        eventId,
        streamId: target.orderId.replace('ord_', 'order-'),
        type: 'OrderRefunded',
        schemaVersion: 1,
        occurredAt,
        correlationId: target.orderId.replace('ord_', 'cor_'),
        payload: {
          orderId: target.orderId,
          customerRef: target.customerRef,
          sku: target.sku,
          qty: target.qty,
          amountCents: target.grossCents,
          note: 'customer_return',
        },
      };
    }

    const updated = [...events, newEvent];
    setEvents(updated);
    setCursor(updated.length);
    announce(
      `Appended #${newEvent.seq} ${newEvent.type} for ${newEvent.payload.orderId} (${updated.length} total events).`,
    );
  }

  function handleReset() {
    nextOrderSeqRef.current = 1004;
    setEvents(SEED_EVENTS);
    setCursor(SEED_EVENTS.length);
    setSchemaMode('v1');
    setSnapshotEvery(0);
    setShreddedCust42(false);
    announce('Reset to 8 seed events, v1 raw schema, snapshots off, cust_42 key active.');
  }

  const orderRows = Object.values(replayResult.state.orders).sort((a, b) =>
    a.orderId.localeCompare(b.orderId),
  );
  const invEntries = Object.entries(replayResult.state.inventoryDeltaBySku).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const netRevenueCents =
    replayResult.state.grossRevenueCents - replayResult.state.refundedCents;

  return (
    <section
      className="sp-es-lab"
      data-sp-event-sourcing-lab
      data-sp-event-count={events.length}
      data-sp-replay-cursor={cursor}
      data-sp-schema-version={schemaMode}
      data-sp-snapshot-every={snapshotEvery}
      data-sp-events-skipped={replayResult.eventsSkipped}
      data-sp-events-replayed={replayResult.eventsReplayed}
      data-sp-pii-shredded={shreddedCust42 ? 'true' : 'false'}
      aria-labelledby={headingId}
    >
      <style>{LAB_CSS}</style>

      <div className="sp-es-head">
        <p className="sp-es-kicker">Interactive lab</p>
        <h3 id={headingId} className="sp-es-title">
          Event Log, Replay &amp; Projection Explorer
        </h3>
        <p className="sp-es-sub">
          Append Northloom order and inventory events, scrub time travel to any stream position,
          compare raw v1 payloads with v2 upcasting, tune snapshot intervals, and shred the
          per-subject PII key for <code>cust_42</code> to see the immutable log remain intact while
          the read projection redacts personal fields.
        </p>
      </div>

      <div className="sp-es-controls">
        <div className="sp-es-card">
          <span className="sp-es-card-label">Schema reader mode</span>
          <div className="sp-es-seg" role="group" aria-label="Schema version mode">
            <button
              type="button"
              className="sp-es-btn"
              aria-pressed={schemaMode === 'v1'}
              onClick={() => {
                setSchemaMode('v1');
                announce('Schema reader set to v1 raw: legacy OrderPlaced fields remain absent.');
              }}
            >
              v1 raw
            </button>
            <button
              type="button"
              className="sp-es-btn"
              aria-pressed={schemaMode === 'v2'}
              onClick={() => {
                setSchemaMode('v2');
                announce(
                  'Schema reader set to v2 upcaster: legacy v1 OrderPlaced events gain defaults on read.',
                );
              }}
            >
              v2 upcaster
            </button>
          </div>
          <p className="sp-es-card-note">
            Stored v1 rows never mutate. Upcasting fills <code>currency</code>,{' '}
            <code>salesChannel</code>, and <code>discountCents</code> at replay time.
          </p>
        </div>

        <div className="sp-es-card">
          <span className="sp-es-card-label">Snapshot interval</span>
          <div className="sp-es-seg" role="group" aria-label="Snapshot every N events">
            {([0, 3, 5] as SnapshotInterval[]).map((n) => (
              <button
                key={n}
                type="button"
                className="sp-es-btn"
                aria-pressed={snapshotEvery === n}
                onClick={() => {
                  setSnapshotEvery(n);
                  announce(
                    n === 0
                      ? 'Snapshots disabled: replaying from event #1.'
                      : `Snapshots enabled every ${n} events.`,
                  );
                }}
              >
                {n === 0 ? 'Off' : `Every ${n}`}
              </button>
            ))}
          </div>
          <p className="sp-es-card-note">
            Snapshots store materialized state at <code>seq % N === 0</code>; changing schema mode
            discards old snapshots and rebuilds from the log.
          </p>
        </div>

        <div className="sp-es-card">
          <span className="sp-es-card-label">GDPR Art. 17 key store</span>
          <div className="sp-es-seg" role="group" aria-label="Crypto-shred customer PII key">
            <button
              type="button"
              className="sp-es-btn sp-es-btn-danger"
              aria-pressed={shreddedCust42}
              onClick={() => {
                const next = !shreddedCust42;
                setShreddedCust42(next);
                announce(
                  next
                    ? 'Shredded dek:cust_42:v1. Log ciphertext remains intact; projection redacts cust_42 PII.'
                    : 'Restored dek:cust_42:v1 in demo key store for comparison.',
                );
              }}
            >
              {shreddedCust42 ? 'cust_42 key: Shredded' : 'Crypto-shred cust_42 key'}
            </button>
          </div>
          <p className="sp-es-card-note">
            Deleting the key makes <code>enc:...</code> ciphertext unreadable on replay. Any key
            copy surviving in backups or KMS soft-delete defeats erasure.
          </p>
        </div>
      </div>

      <div className="sp-es-append-bar">
        <div className="sp-es-btn-group" role="group" aria-label="Append Northloom events">
          <button type="button" className="sp-es-btn" onClick={() => appendEvent('OrderPlaced')}>
            + OrderPlaced
          </button>
          <button
            type="button"
            className="sp-es-btn"
            onClick={() => appendEvent('PaymentAuthorized')}
          >
            + PaymentAuthorized
          </button>
          <button type="button" className="sp-es-btn" onClick={() => appendEvent('ItemShipped')}>
            + ItemShipped
          </button>
          <button type="button" className="sp-es-btn" onClick={() => appendEvent('OrderRefunded')}>
            + OrderRefunded
          </button>
        </div>
        <button type="button" className="sp-es-btn" onClick={handleReset}>
          Reset log
        </button>
      </div>

      <div className="sp-es-slider-box">
        <div className="sp-es-slider-head">
          <label htmlFor={sliderId}>Audit time-travel: replay up to event #{cursor}</label>
          <span className="sp-es-slider-readout" data-sp-cursor-readout>
            Event {cursor} of {events.length}
          </span>
        </div>
        <input
          id={sliderId}
          type="range"
          className="sp-es-range"
          min={0}
          max={events.length}
          step={1}
          value={cursor}
          onChange={(e) => {
            const next = Number(e.target.value);
            setCursor(next);
            announce(`Time-travel cursor moved to event #${next} of ${events.length}.`);
          }}
        />
      </div>

      <div className="sp-es-metrics">
        <div className="sp-es-metric" data-sp-metric="skipped">
          <div className="sp-es-metric-label">Events skipped</div>
          <div className="sp-es-metric-value">{replayResult.eventsSkipped}</div>
          <div className="sp-es-metric-sub">
            {replayResult.snapshotSeq
              ? `Snapshot @ #${replayResult.snapshotSeq}`
              : 'No snapshot used'}
          </div>
        </div>
        <div className="sp-es-metric" data-sp-metric="replayed">
          <div className="sp-es-metric-label">Events replayed</div>
          <div className="sp-es-metric-value">{replayResult.eventsReplayed}</div>
          <div className="sp-es-metric-sub">
            {schemaMode === 'v2'
              ? `${replayResult.upcastedCount} v1→v2 upcast`
              : 'Raw stored shapes'}
          </div>
        </div>
        <div className="sp-es-metric" data-sp-metric="net-revenue">
          <div className="sp-es-metric-label">Net revenue</div>
          <div className="sp-es-metric-value">{formatMoney(netRevenueCents)}</div>
          <div className="sp-es-metric-sub">
            Refunded: {formatMoney(replayResult.state.refundedCents)}
          </div>
        </div>
        <div className="sp-es-metric" data-sp-metric="pii-status">
          <div className="sp-es-metric-label">PII projection status</div>
          <div className="sp-es-metric-value">
            <span
              className={`sp-es-badge ${
                shreddedCust42 ? 'sp-es-badge-failed' : 'sp-es-badge-healthy'
              }`}
            >
              {shreddedCust42 ? 'Redacted' : 'Readable'}
            </span>
          </div>
          <div className="sp-es-metric-sub">
            {shreddedCust42
              ? `${replayResult.state.piiRedactedCount} order(s) masked`
              : 'All subject keys active'}
          </div>
        </div>
      </div>

      <p className="sp-es-status" role="status" aria-live="polite" data-sp-live-status>
        {statusMessage}
      </p>

      <div className="sp-es-grid">
        <div className="sp-es-panel">
          <div className="sp-es-panel-head">
            <span>Immutable event log</span>
            <span>{events.length} rows stored</span>
          </div>
          <div
            className="sp-es-scroll"
            tabIndex={0}
            role="region"
            aria-label="Immutable event log table"
          >
            <table className="sp-es-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Event</th>
                  <th scope="col">Schema</th>
                  <th scope="col">Payload / PII</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => {
                  const inWindow = ev.seq <= cursor;
                  const isSnapshotPoint = snapshotEvery > 0 && ev.seq % snapshotEvery === 0;
                  const isUpcasted =
                    schemaMode === 'v2' && ev.type === 'OrderPlaced' && ev.schemaVersion === 1;
                  return (
                    <tr
                      key={ev.eventId}
                      className={`${inWindow ? '' : 'sp-es-row-dim'} ${
                        isSnapshotPoint && inWindow ? 'sp-es-row-snap' : ''
                      }`}
                    >
                      <td>
                        <code>#{ev.seq}</code>
                        {isSnapshotPoint ? (
                          <div>
                            <span className="sp-es-badge sp-es-badge-accent">snap</span>
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <strong>{ev.type}</strong>
                        <div>
                          <code>{ev.payload.orderId}</code> · {ev.payload.sku}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`sp-es-badge ${
                            isUpcasted ? 'sp-es-badge-degraded' : 'sp-es-badge-neutral'
                          }`}
                        >
                          {isUpcasted ? 'v1→v2' : `v${ev.schemaVersion}`}
                        </span>
                      </td>
                      <td>
                        {ev.payload.encryptedPii ? (
                          <div>
                            <code>{ev.payload.encryptedPii}</code>
                          </div>
                        ) : null}
                        <span>
                          {ev.payload.amountCents > 0
                            ? formatMoney(ev.payload.amountCents)
                            : `qty ${ev.payload.qty}`}
                          {ev.payload.note ? ` · ${ev.payload.note}` : ''}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sp-es-panel">
          <div className="sp-es-panel-head">
            <span>Rebuilt read projection (@ #{cursor})</span>
            <span>{orderRows.length} orders</span>
          </div>
          {orderRows.length === 0 ? (
            <p className="sp-es-empty">
              Cursor is at #0 (initial empty state). Slide right to replay events.
            </p>
          ) : (
            <div
              className="sp-es-scroll"
              tabIndex={0}
              role="region"
              aria-label="Rebuilt order projection table"
            >
              <table className="sp-es-table" data-sp-projection-table>
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                    <th scope="col">Customer (PII)</th>
                    <th scope="col">Status</th>
                    <th scope="col">Schema fields</th>
                  </tr>
                </thead>
                <tbody>
                  {orderRows.map((row) => (
                    <tr key={row.orderId}>
                      <td>
                        <code>{row.orderId}</code>
                        <div>{formatMoney(row.grossCents)}</div>
                      </td>
                      <td>
                        <div>{row.customerName}</div>
                        <code>{row.customerEmail}</code>
                        <div>{row.shippingCity}</div>
                      </td>
                      <td>
                        <span
                          className={`sp-es-badge ${
                            row.status === 'refunded'
                              ? 'sp-es-badge-degraded'
                              : row.status === 'shipped'
                                ? 'sp-es-badge-healthy'
                                : 'sp-es-badge-accent'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td>
                        <div>
                          <span className="sp-es-badge sp-es-badge-neutral">
                            {row.sourceSchema}
                          </span>
                        </div>
                        <div>
                          <code>{row.currency}</code> · {row.salesChannel}
                        </div>
                        {schemaMode === 'v2' ? (
                          <div>disc {formatMoney(row.discountCents)}</div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="sp-es-inv" data-sp-inventory-ledger>
            <strong>Inventory ledger delta:</strong>
            {invEntries.length === 0 ? (
              <span>none</span>
            ) : (
              invEntries.map(([sku, delta]) => (
                <code key={sku}>
                  {sku}: {delta > 0 ? `+${delta}` : delta}
                </code>
              ))
            )}
          </div>
        </div>
      </div>

      <p className="sp-es-assumptions">
        <strong>ASSUMPTION:</strong> Offline deterministic simulation using fictional Northloom
        order/inventory events and placeholder ciphertext strings. In production, per-subject
        encryption uses an envelope KMS/DEK service, and snapshots persist with a{' '}
        <code>schemaVersion</code> guard so stale snapshots discard automatically on upcaster
        changes.
      </p>
    </section>
  );
}
