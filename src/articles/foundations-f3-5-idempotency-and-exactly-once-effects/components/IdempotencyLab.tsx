import { useId, useMemo, useState } from 'react';

type StrategyId = 'none' | 'check-then-insert' | 'atomic-key';
type FaultId =
  | 'drop-after-commit'
  | 'concurrent-dup'
  | 'payload-mismatch'
  | 'timeout-before-external';

type Verdict =
  | 'Safe'
  | 'Duplicate charge'
  | 'Conflict 409'
  | 'Race condition'
  | 'Orphaned state';

type Actor = 'Client' | 'Network' | 'API' | 'DB' | 'Provider';

interface OrderRow {
  id: string;
  amount: string;
  status: string;
}

interface IdemRow {
  key: string;
  state: string;
  fingerprint: string;
  cached: string;
}

interface ChargeRow {
  id: string;
  amount: string;
  providerKey: string;
}

interface SimStep {
  actor: Actor;
  req: 'R1' | 'R2' | 'R1+R2';
  title: string;
  detail: string;
  dbOrders: OrderRow[];
  idemRows: IdemRow[];
  charges: ChargeRow[];
  responses: string[];
}

interface ScenarioTrace {
  verdict: Verdict;
  verdictTone: 'healthy' | 'failed' | 'degraded' | 'fallback';
  verdictSummary: string;
  lesson: string;
  steps: SimStep[];
}

const STRATEGIES: { id: StrategyId; label: string; short: string }[] = [
  {
    id: 'none',
    label: 'No idempotency',
    short: 'Executes DB insert and payment charge on every request.',
  },
  {
    id: 'check-then-insert',
    label: 'Naive check-then-insert',
    short: 'Reads key first, then writes in a separate non-atomic step.',
  },
  {
    id: 'atomic-key',
    label: 'Idempotency key + atomic state + cached response',
    short: 'Unique constraint / SERIALIZABLE lock, SHA-256 fingerprint, recovery point, cached response.',
  },
];

const FAULTS: { id: FaultId; label: string; short: string }[] = [
  {
    id: 'drop-after-commit',
    label: 'Network drop after commit',
    short: 'R1 commits and charges $80.00; response is lost. R2 retries same key & payload.',
  },
  {
    id: 'concurrent-dup',
    label: 'Duplicate concurrent request',
    short: 'R1 and R2 arrive within milliseconds with the same key & $80.00 payload.',
  },
  {
    id: 'payload-mismatch',
    label: 'Same key, modified payload',
    short: 'R1 submits $80.00; R2 reuses the same key with $120.00.',
  },
  {
    id: 'timeout-before-external',
    label: 'Timeout before external call',
    short: 'R1 creates local state, then crashes before reaching the payment provider. R2 retries.',
  },
];

const KEY = 'acct_42:8f3c-19ab';
const HASH_80 = 'sha256:9b4e...a102 ($80.00)';
const HASH_120 = 'sha256:4d1f...c877 ($120.00)';

function buildScenario(strategy: StrategyId, fault: FaultId): ScenarioTrace {
  if (strategy === 'none' && fault === 'drop-after-commit') {
    return {
      verdict: 'Duplicate charge',
      verdictTone: 'failed',
      verdictSummary: '2 DB orders and 2 external charges ($160.00 billed for an $80.00 cart).',
      lesson: 'Without a key or unique constraint, the server cannot tell a retry apart from a new purchase.',
      steps: [
        {
          actor: 'Client',
          req: 'R1',
          title: 'Client submits POST /v1/checkouts ($80.00)',
          detail: 'No Idempotency-Key header is sent. Payload contains cart items totaling $80.00.',
          dbOrders: [],
          idemRows: [],
          charges: [],
          responses: ['R1: in flight'],
        },
        {
          actor: 'DB',
          req: 'R1',
          title: 'API inserts ord_101 (paid) after charging provider',
          detail: 'Provider executes ch_1 ($80.00) with no provider key; local DB commits ord_101.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: 201 sent'],
        },
        {
          actor: 'Network',
          req: 'R1',
          title: 'Response packet dropped in transit',
          detail: 'Client socket times out. From the client side, this is indistinguishable from R1 never arriving.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: timeout (dropped)'],
        },
        {
          actor: 'Client',
          req: 'R2',
          title: 'Client retries POST /v1/checkouts ($80.00)',
          detail: 'Automatic retry fires after backoff with the same request body.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: timeout (dropped)', 'R2: in flight'],
        },
        {
          actor: 'Provider',
          req: 'R2',
          title: 'Second order and second $80.00 charge execute',
          detail: 'Provider charges ch_2 ($80.00); DB inserts ord_102. Total customer charge is $160.00.',
          dbOrders: [
            { id: 'ord_101', amount: '$80.00', status: 'paid' },
            { id: 'ord_102', amount: '$80.00', status: 'paid' },
          ],
          idemRows: [],
          charges: [
            { id: 'ch_1', amount: '$80.00', providerKey: 'none' },
            { id: 'ch_2', amount: '$80.00', providerKey: 'none' },
          ],
          responses: ['R1: timeout (dropped)', 'R2: 201 Created (ord_102)'],
        },
      ],
    };
  }

  if (strategy === 'none' && fault === 'concurrent-dup') {
    return {
      verdict: 'Duplicate charge',
      verdictTone: 'failed',
      verdictSummary: '2 DB orders and 2 external charges ($160.00 billed).',
      lesson: 'A double-tap or aggressive retry hedge fires two identical POST requests before either completes.',
      steps: [
        {
          actor: 'Client',
          req: 'R1+R2',
          title: 'R1 and R2 arrive concurrently (2 ms apart)',
          detail: 'Two API workers handle the same $80.00 checkout with no shared key or lock.',
          dbOrders: [],
          idemRows: [],
          charges: [],
          responses: ['R1: in flight', 'R2: in flight'],
        },
        {
          actor: 'Provider',
          req: 'R1+R2',
          title: 'Both workers call the payment provider',
          detail: 'ch_1 ($80.00) and ch_2 ($80.00) are both authorized independently.',
          dbOrders: [],
          idemRows: [],
          charges: [
            { id: 'ch_1', amount: '$80.00', providerKey: 'none' },
            { id: 'ch_2', amount: '$80.00', providerKey: 'none' },
          ],
          responses: ['R1: in flight', 'R2: in flight'],
        },
        {
          actor: 'DB',
          req: 'R1+R2',
          title: 'Both workers commit separate order rows',
          detail: 'ord_101 and ord_102 are inserted with unique auto-increment IDs; no constraint blocks either write.',
          dbOrders: [
            { id: 'ord_101', amount: '$80.00', status: 'paid' },
            { id: 'ord_102', amount: '$80.00', status: 'paid' },
          ],
          idemRows: [],
          charges: [
            { id: 'ch_1', amount: '$80.00', providerKey: 'none' },
            { id: 'ch_2', amount: '$80.00', providerKey: 'none' },
          ],
          responses: ['R1: 201 Created (ord_101)', 'R2: 201 Created (ord_102)'],
        },
      ],
    };
  }

  if (strategy === 'none' && fault === 'payload-mismatch') {
    return {
      verdict: 'Duplicate charge',
      verdictTone: 'failed',
      verdictSummary: '2 DB orders ($80.00 + $120.00) and 2 charges ($200.00 total).',
      lesson: 'With no idempotency layer, both payloads are treated as unrelated orders even if the client reused a key.',
      steps: [
        {
          actor: 'Client',
          req: 'R1',
          title: 'R1 submits $80.00 checkout (key ignored)',
          detail: `Header ${KEY} is ignored by the server.`,
          dbOrders: [],
          idemRows: [],
          charges: [],
          responses: ['R1: in flight'],
        },
        {
          actor: 'DB',
          req: 'R1',
          title: 'R1 creates ord_101 and charges ch_1 ($80.00)',
          detail: 'No request fingerprint is stored.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: 201 Created ($80.00)'],
        },
        {
          actor: 'Client',
          req: 'R2',
          title: 'R2 reuses same key with modified $120.00 payload',
          detail: 'Client bug mutates cart total on retry without minting a new key.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: 201 Created ($80.00)', 'R2: in flight'],
        },
        {
          actor: 'Provider',
          req: 'R2',
          title: 'R2 creates ord_102 and charges ch_2 ($120.00)',
          detail: 'Total billed is $200.00 across two orders.',
          dbOrders: [
            { id: 'ord_101', amount: '$80.00', status: 'paid' },
            { id: 'ord_102', amount: '$120.00', status: 'paid' },
          ],
          idemRows: [],
          charges: [
            { id: 'ch_1', amount: '$80.00', providerKey: 'none' },
            { id: 'ch_2', amount: '$120.00', providerKey: 'none' },
          ],
          responses: ['R1: 201 Created ($80.00)', 'R2: 201 Created ($120.00)'],
        },
      ],
    };
  }

  if (strategy === 'none' && fault === 'timeout-before-external') {
    return {
      verdict: 'Orphaned state',
      verdictTone: 'degraded',
      verdictSummary: '1 external charge ($80.00), but 2 DB order rows (ord_101 orphaned in pending).',
      lesson: 'No duplicate charge occurred only because R1 died before calling the provider; local state still drifted with an orphan order.',
      steps: [
        {
          actor: 'DB',
          req: 'R1',
          title: 'R1 inserts ord_101 in status=pending',
          detail: 'No idempotency row or recovery_point cursor is recorded.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
          idemRows: [],
          charges: [],
          responses: ['R1: in flight'],
        },
        {
          actor: 'API',
          req: 'R1',
          title: 'R1 process crashes before calling provider',
          detail: 'ord_101 remains stuck in pending with no completer tracking it.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
          idemRows: [],
          charges: [],
          responses: ['R1: 500 / connection reset'],
        },
        {
          actor: 'DB',
          req: 'R2',
          title: 'R2 inserts a brand-new ord_102 (pending)',
          detail: 'Server has no linkage between R2 and ord_101.',
          dbOrders: [
            { id: 'ord_101', amount: '$80.00', status: 'pending' },
            { id: 'ord_102', amount: '$80.00', status: 'pending' },
          ],
          idemRows: [],
          charges: [],
          responses: ['R1: 500 / connection reset', 'R2: in flight'],
        },
        {
          actor: 'Provider',
          req: 'R2',
          title: 'R2 charges ch_1 ($80.00) and marks ord_102 paid',
          detail: 'Financial effect is 1 charge ($80.00), but ord_101 still holds inventory or pollutes analytics.',
          dbOrders: [
            { id: 'ord_101', amount: '$80.00', status: 'pending (orphan)' },
            { id: 'ord_102', amount: '$80.00', status: 'paid' },
          ],
          idemRows: [],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: 500 / connection reset', 'R2: 201 Created (ord_102)'],
        },
      ],
    };
  }

  if (strategy === 'check-then-insert' && fault === 'drop-after-commit') {
    return {
      verdict: 'Safe',
      verdictTone: 'healthy',
      verdictSummary: '1 DB order and 1 external charge ($80.00). Sequential retry looks safe.',
      lesson: 'This is why naive check-then-insert survives happy-path unit tests: when R2 arrives after R1 finishes, the SELECT/GET sees the completed row.',
      steps: [
        {
          actor: 'API',
          req: 'R1',
          title: 'SELECT / redis.get returns miss',
          detail: `No entry found for ${KEY}. Worker proceeds without acquiring an atomic lock.`,
          dbOrders: [],
          idemRows: [],
          charges: [],
          responses: ['R1: in flight'],
        },
        {
          actor: 'DB',
          req: 'R1',
          title: 'R1 charges ch_1 ($80.00), inserts ord_101, writes key row',
          detail: 'Completed key stores cached 201 response after the fact.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'completed', fingerprint: 'none', cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: 201 sent'],
        },
        {
          actor: 'Network',
          req: 'R1',
          title: 'Response dropped before reaching client',
          detail: 'Client retries sequentially after backoff.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'completed', fingerprint: 'none', cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: timeout (dropped)'],
        },
        {
          actor: 'API',
          req: 'R2',
          title: 'R2 reads existing key and returns cached 201',
          detail: 'Sequential timing hides the TOCTOU race and absence of payload hashing.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'completed', fingerprint: 'none', cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: timeout (dropped)', 'R2: 201 (replayed)'],
        },
      ],
    };
  }

  if (strategy === 'check-then-insert' && fault === 'concurrent-dup') {
    return {
      verdict: 'Race condition',
      verdictTone: 'failed',
      verdictSummary: 'TOCTOU race: both requests pass the read check → 2 DB orders and 2 charges ($160.00).',
      lesson: 'Separate SELECT/GET and INSERT/SET calls create a check-then-act window. Concurrent requests both observe "not found" and execute.',
      steps: [
        {
          actor: 'API',
          req: 'R1',
          title: 'R1 executes SELECT / redis.get → miss',
          detail: `No row exists yet for ${KEY}.`,
          dbOrders: [],
          idemRows: [],
          charges: [],
          responses: ['R1: passed check'],
        },
        {
          actor: 'API',
          req: 'R2',
          title: 'R2 executes SELECT / redis.get → miss (TOCTOU)',
          detail: `R1 has not written yet, so R2 also sees no row for ${KEY}.`,
          dbOrders: [],
          idemRows: [],
          charges: [],
          responses: ['R1: passed check', 'R2: passed check'],
        },
        {
          actor: 'DB',
          req: 'R1+R2',
          title: 'Both workers overwrite processing state without checking winner',
          detail: 'A naive SET/INSERT without unique-constraint failure handling lets both enter the charge path.',
          dbOrders: [],
          idemRows: [{ key: KEY, state: 'processing (overwritten)', fingerprint: 'none', cached: '—' }],
          charges: [],
          responses: ['R1: charging', 'R2: charging'],
        },
        {
          actor: 'Provider',
          req: 'R1+R2',
          title: 'Both workers charge the provider and insert orders',
          detail: 'ch_1 ($80.00) and ch_2 ($80.00) both succeed. Customer billed $160.00.',
          dbOrders: [
            { id: 'ord_101', amount: '$80.00', status: 'paid' },
            { id: 'ord_102', amount: '$80.00', status: 'paid' },
          ],
          idemRows: [{ key: KEY, state: 'completed (last write wins)', fingerprint: 'none', cached: '201 ord_102' }],
          charges: [
            { id: 'ch_1', amount: '$80.00', providerKey: 'none' },
            { id: 'ch_2', amount: '$80.00', providerKey: 'none' },
          ],
          responses: ['R1: 201 Created (ord_101)', 'R2: 201 Created (ord_102)'],
        },
      ],
    };
  }

  if (strategy === 'check-then-insert' && fault === 'payload-mismatch') {
    return {
      verdict: 'Race condition',
      verdictTone: 'degraded',
      verdictSummary: 'No fingerprint check: R2 requested $120.00 but silently received R1’s $80.00 receipt.',
      lesson: 'Caching responses by key alone without comparing a canonical request hash hides client bugs and causes silent state divergence.',
      steps: [
        {
          actor: 'DB',
          req: 'R1',
          title: 'R1 commits ord_101 ($80.00) and stores key row',
          detail: 'No SHA-256 fingerprint of request method, path, or body is recorded.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'completed', fingerprint: 'missing', cached: '201 ($80.00)' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: 201 Created ($80.00)'],
        },
        {
          actor: 'Client',
          req: 'R2',
          title: 'R2 reuses same key with $120.00 payload',
          detail: 'Client believes it is placing or retrying a $120.00 charge.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'completed', fingerprint: 'missing', cached: '201 ($80.00)' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: 201 Created ($80.00)', 'R2: in flight'],
        },
        {
          actor: 'API',
          req: 'R2',
          title: 'Server skips payload validation and replays $80.00 response',
          detail: 'Client marks the $120.00 order fulfilled while only $80.00 was charged.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'completed', fingerprint: 'missing', cached: '201 ($80.00)' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'none' }],
          responses: ['R1: 201 Created ($80.00)', 'R2: 201 ($80.00) — MISMATCH IGNORED'],
        },
      ],
    };
  }

  if (strategy === 'check-then-insert' && fault === 'timeout-before-external') {
    return {
      verdict: 'Race condition',
      verdictTone: 'degraded',
      verdictSummary: 'Key stuck in processing: 1 pending order, 0 charges, retries blocked until TTL expires.',
      lesson: 'A processing marker without a recovery point and lease sweeper turns a transient crash into a hard outage for that key until expiry.',
      steps: [
        {
          actor: 'DB',
          req: 'R1',
          title: 'R1 writes processing marker and ord_101 (pending)',
          detail: 'No recovery_point cursor, no lease owner, and no deterministic provider key.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
          idemRows: [{ key: KEY, state: 'processing', fingerprint: 'none', cached: '—' }],
          charges: [],
          responses: ['R1: in flight'],
        },
        {
          actor: 'API',
          req: 'R1',
          title: 'R1 crashes before reaching the payment provider',
          detail: 'Marker remains stuck in processing; no completer job exists to resume it.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
          idemRows: [{ key: KEY, state: 'processing (stuck)', fingerprint: 'none', cached: '—' }],
          charges: [],
          responses: ['R1: connection reset'],
        },
        {
          actor: 'API',
          req: 'R2',
          title: 'R2 sees processing and fails without resuming',
          detail: 'Every retry is blocked until the lock TTL lapses—at which point recovery still has to reconcile ord_101.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
          idemRows: [{ key: KEY, state: 'processing (stuck)', fingerprint: 'none', cached: '—' }],
          charges: [],
          responses: ['R1: connection reset', 'R2: 409 (blocked until TTL)'],
        },
      ],
    };
  }

  if (strategy === 'atomic-key' && fault === 'drop-after-commit') {
    return {
      verdict: 'Safe',
      verdictTone: 'healthy',
      verdictSummary: '1 DB order, 1 external charge ($80.00), and exact replay with Idempotent-Replayed: true.',
      lesson: 'Persisting response_code and response_body in the final atomic phase converts a lost response into a fast, zero-side-effect cache hit.',
      steps: [
        {
          actor: 'DB',
          req: 'R1',
          title: 'Phase 1 (SERIALIZABLE): upsert idempotency key & lock',
          detail: `Inserts (${KEY}) with recovery_point='started', locked_at=now(), and request fingerprint.`,
          dbOrders: [],
          idemRows: [{ key: KEY, state: 'locked (started)', fingerprint: HASH_80, cached: '—' }],
          charges: [],
          responses: ['R1: locked'],
        },
        {
          actor: 'DB',
          req: 'R1',
          title: 'Phase 2 (SERIALIZABLE): create ord_101, advance recovery_point',
          detail: 'Commits ord_101 (pending) and sets recovery_point=\'order_created\' BEFORE calling the provider.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
          idemRows: [{ key: KEY, state: 'locked (order_created)', fingerprint: HASH_80, cached: '—' }],
          charges: [],
          responses: ['R1: in flight'],
        },
        {
          actor: 'Provider',
          req: 'R1',
          title: 'Foreign call with derived key nl-pay-101',
          detail: 'Provider executes ch_1 ($80.00) and stores its own idempotency record for that derived key.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
          idemRows: [{ key: KEY, state: 'locked (order_created)', fingerprint: HASH_80, cached: '—' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: ['R1: in flight'],
        },
        {
          actor: 'DB',
          req: 'R1',
          title: 'Phase 3 (SERIALIZABLE): mark paid, cache 201, unlock',
          detail: 'Sets recovery_point=\'finished\', locked_at=NULL, response_code=201, response_body={ord_101}.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: ['R1: 201 sent'],
        },
        {
          actor: 'Network',
          req: 'R1',
          title: 'Response dropped in transit',
          detail: 'Client times out and retries with the exact same Idempotency-Key and body.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: ['R1: timeout (dropped)'],
        },
        {
          actor: 'API',
          req: 'R2',
          title: 'R2 matches fingerprint, replays cached 201',
          detail: 'Returns stored response with header Idempotent-Replayed: true. Zero DB writes, zero provider calls.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: ['R1: timeout (dropped)', 'R2: 201 (Idempotent-Replayed: true)'],
        },
      ],
    };
  }

  if (strategy === 'atomic-key' && fault === 'concurrent-dup') {
    return {
      verdict: 'Safe',
      verdictTone: 'healthy',
      verdictSummary: '1 DB order and 1 external charge ($80.00). R2 receives 409 in-flight, then cached 201 on retry.',
      lesson: 'UNIQUE (account_id, idempotency_key) under SERIALIZABLE guarantees exactly one winner; the loser never touches the payment provider.',
      steps: [
        {
          actor: 'Client',
          req: 'R1+R2',
          title: 'R1 and R2 arrive within 2 ms with identical key & payload',
          detail: 'Both hit Phase 1 inside SERIALIZABLE transactions.',
          dbOrders: [],
          idemRows: [],
          charges: [],
          responses: ['R1: in flight', 'R2: in flight'],
        },
        {
          actor: 'DB',
          req: 'R1+R2',
          title: 'R1 wins unique insert; R2 hits SQLSTATE 40001 / 23505 unique conflict',
          detail: 'API maps the conflict to HTTP 409 Conflict with Retry-After hint. R2 backs off.',
          dbOrders: [],
          idemRows: [{ key: KEY, state: 'locked (started)', fingerprint: HASH_80, cached: '—' }],
          charges: [],
          responses: ['R1: lock acquired', 'R2: 409 Conflict (in flight)'],
        },
        {
          actor: 'Provider',
          req: 'R1',
          title: 'R1 commits ord_101, charges provider once, finishes',
          detail: 'Executes ch_1 ($80.00) with derived key nl-pay-101 and caches 201.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: ['R1: 201 Created (ord_101)', 'R2: 409 Conflict (in flight)'],
        },
        {
          actor: 'API',
          req: 'R2',
          title: 'R2 retries after jittered backoff and receives cached 201',
          detail: 'R2 reads finished row, confirms SHA-256 match, returns 201 with Idempotent-Replayed: true.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: [
            'R1: 201 Created (ord_101)',
            'R2: 409 Conflict (in flight)',
            'R2 retry: 201 (Idempotent-Replayed: true)',
          ],
        },
      ],
    };
  }

  if (strategy === 'atomic-key' && fault === 'payload-mismatch') {
    return {
      verdict: 'Conflict 409',
      verdictTone: 'fallback',
      verdictSummary: '1 DB order ($80.00), 1 external charge ($80.00). Modified payload rejected with 409.',
      lesson: 'Comparing a canonical SHA-256 hash of (method, path, body) turns key-reuse bugs into loud, immediate client errors.',
      steps: [
        {
          actor: 'DB',
          req: 'R1',
          title: 'R1 completes and stores SHA-256 fingerprint for $80.00',
          detail: `ord_101 ($80.00) paid; idempotency row stores ${HASH_80}.`,
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: ['R1: 201 Created ($80.00)'],
        },
        {
          actor: 'Client',
          req: 'R2',
          title: 'R2 reuses same key with modified $120.00 body',
          detail: `Server computes ${HASH_120} and compares against stored ${HASH_80}.`,
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: ['R1: 201 Created ($80.00)', 'R2: fingerprint check'],
        },
        {
          actor: 'API',
          req: 'R2',
          title: 'Fingerprint mismatch → HTTP 409 Conflict (idempotency_error)',
          detail: 'Server refuses to replay the $80.00 receipt or charge $120.00. Client must mint a new key.',
          dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
          idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
          charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
          responses: ['R1: 201 Created ($80.00)', 'R2: 409 Conflict (idempotency_error)'],
        },
      ],
    };
  }

  return {
    verdict: 'Safe',
    verdictTone: 'healthy',
    verdictSummary: '1 DB order and 1 external charge ($80.00). R2 resumes cleanly from recovery_point.',
    lesson: 'Forward-only recovery points plus a deterministic downstream provider key let a retry or background completer finish without duplicating work.',
    steps: [
      {
        actor: 'DB',
        req: 'R1',
        title: 'Phase 1 + 2 commit ord_101 and recovery_point=\'order_created\'',
        detail: 'Local order row and cursor are durable BEFORE any external network call.',
        dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
        idemRows: [{ key: KEY, state: 'locked (order_created)', fingerprint: HASH_80, cached: '—' }],
        charges: [],
        responses: ['R1: in flight'],
      },
      {
        actor: 'API',
        req: 'R1',
        title: 'R1 fails before reaching the payment provider',
        detail: 'A graceful exception releases locked_at immediately; a hard process crash is recovered after grace-window lease expiry by the background completer or a retry.',
        dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
        idemRows: [{ key: KEY, state: 'unlocked (order_created)', fingerprint: HASH_80, cached: '—' }],
        charges: [],
        responses: ['R1: 503 (lock released)'],
      },
      {
        actor: 'DB',
        req: 'R2',
        title: 'R2 acquires lock and jumps to recovery_point=\'order_created\'',
        detail: 'Skips order creation entirely—no duplicate ord_102 row is inserted.',
        dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
        idemRows: [{ key: KEY, state: 'locked (order_created)', fingerprint: HASH_80, cached: '—' }],
        charges: [],
        responses: ['R1: 503 (lock released)', 'R2: resumed at order_created'],
      },
      {
        actor: 'Provider',
        req: 'R2',
        title: 'R2 calls provider with derived key nl-pay-101',
        detail: 'Even if R1 had secretly reached the provider before dying, the derived key prevents a double charge.',
        dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'pending' }],
        idemRows: [{ key: KEY, state: 'locked (order_created)', fingerprint: HASH_80, cached: '—' }],
        charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
        responses: ['R1: 503 (lock released)', 'R2: charging'],
      },
      {
        actor: 'DB',
        req: 'R2',
        title: 'Phase 3 marks ord_101 paid, caches 201, sets finished',
        detail: 'Converged cleanly: 1 order, 1 charge, 0 orphan rows.',
        dbOrders: [{ id: 'ord_101', amount: '$80.00', status: 'paid' }],
        idemRows: [{ key: KEY, state: 'finished', fingerprint: HASH_80, cached: '201 ord_101' }],
        charges: [{ id: 'ch_1', amount: '$80.00', providerKey: 'nl-pay-101' }],
        responses: ['R1: 503 (lock released)', 'R2: 201 Created (ord_101)'],
      },
    ],
  };
}

const LAB_CSS = `
.sp-idem-lab {
  margin: 1.8rem 0;
  padding: 20px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  box-shadow: var(--sp-shadow-sm);
}
.sp-idem-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--sp-border);
}
.sp-idem-kicker {
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sp-accent);
  margin: 0 0 4px;
}
.sp-idem-title {
  margin: 0 0 4px;
  font-size: 1.25rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}
.sp-idem-sub {
  margin: 0;
  font-size: 0.88rem;
  color: var(--sp-ink-secondary);
  max-width: 68ch;
}
.sp-idem-controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin-top: 16px;
}
@media (max-width: 820px) {
  .sp-idem-controls { grid-template-columns: minmax(0, 1fr); }
}
.sp-idem-fieldset {
  margin: 0;
  padding: 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-idem-legend {
  padding: 0 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-idem-options {
  display: grid;
  gap: 8px;
  margin-top: 6px;
}
.sp-idem-opt {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 10px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface);
  cursor: pointer;
  font-size: 0.85rem;
  line-height: 1.4;
}
.sp-idem-opt[data-sp-selected="true"] {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
}
.sp-idem-opt input {
  margin-top: 3px;
  accent-color: var(--sp-accent);
  flex-shrink: 0;
}
.sp-idem-opt-title {
  display: block;
  font-weight: 600;
  color: var(--sp-ink);
}
.sp-idem-opt-desc {
  display: block;
  font-size: 0.78rem;
  color: var(--sp-ink-secondary);
  margin-top: 2px;
}
.sp-idem-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 16px;
  padding: 10px 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
}
.sp-idem-btn-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.sp-idem-btn {
  padding: 6px 12px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font-size: 0.82rem;
  font-weight: 600;
}
.sp-idem-btn:hover:not(:disabled) {
  border-color: var(--sp-accent);
}
.sp-idem-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.sp-idem-btn-primary {
  background: var(--sp-accent);
  border-color: var(--sp-accent);
  color: var(--sp-bg);
}
.sp-idem-btn-primary:hover:not(:disabled) {
  background: var(--sp-accent-hover);
  border-color: var(--sp-accent-hover);
}
.sp-idem-progress {
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
  color: var(--sp-ink-secondary);
}
.sp-idem-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-top: 16px;
}
@media (max-width: 760px) {
  .sp-idem-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 440px) {
  .sp-idem-metrics { grid-template-columns: minmax(0, 1fr); }
}
.sp-idem-metric {
  padding: 12px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  min-width: 0;
}
.sp-idem-metric-label {
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-muted);
}
.sp-idem-metric-value {
  margin-top: 4px;
  font-family: var(--sp-font-mono);
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--sp-ink);
  overflow-wrap: anywhere;
}
.sp-idem-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  font-family: var(--sp-font-mono);
  font-size: 0.78rem;
  font-weight: 700;
  border: 1px solid transparent;
}
.sp-idem-badge[data-sp-tone="healthy"] {
  background: var(--sp-status-healthy-soft);
  color: var(--sp-diff-add-ink);
  border-color: var(--sp-status-healthy);
}
.sp-idem-badge[data-sp-tone="failed"] {
  background: var(--sp-status-failed-soft);
  color: var(--sp-diff-rm-ink);
  border-color: var(--sp-status-failed);
}
.sp-idem-badge[data-sp-tone="degraded"] {
  background: var(--sp-status-degraded-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-degraded);
}
.sp-idem-badge[data-sp-tone="fallback"] {
  background: var(--sp-status-fallback-soft);
  color: var(--sp-ink);
  border-color: var(--sp-status-fallback);
}
.sp-idem-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 16px;
  margin-top: 16px;
}
@media (max-width: 860px) {
  .sp-idem-grid { grid-template-columns: minmax(0, 1fr); }
}
.sp-idem-panel {
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
  overflow: hidden;
  min-width: 0;
}
.sp-idem-panel-head {
  padding: 9px 12px;
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-secondary);
}
.sp-idem-steps {
  list-style: none;
  margin: 0;
  padding: 8px;
  display: grid;
  gap: 6px;
}
.sp-idem-step-btn {
  width: 100%;
  text-align: left;
  padding: 9px 10px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface);
  color: var(--sp-ink);
  display: grid;
  gap: 3px;
}
.sp-idem-step-btn[data-sp-active="true"] {
  border-color: var(--sp-accent);
  background: var(--sp-accent-soft);
}
.sp-idem-step-btn[data-sp-done="false"] {
  opacity: 0.62;
}
.sp-idem-step-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  color: var(--sp-ink-muted);
}
.sp-idem-chip {
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface-subtle);
  color: var(--sp-ink-secondary);
}
.sp-idem-step-title {
  font-size: 0.85rem;
  font-weight: 600;
}
.sp-idem-step-detail {
  font-size: 0.79rem;
  color: var(--sp-ink-secondary);
  line-height: 1.45;
}
.sp-idem-state-body {
  padding: 12px;
  display: grid;
  gap: 12px;
}
.sp-idem-state-block h4 {
  margin: 0 0 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-muted);
}
.sp-idem-mini-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 5px;
  font-family: var(--sp-font-mono);
  font-size: 0.75rem;
}
.sp-idem-mini-item {
  padding: 6px 8px;
  border-radius: var(--sp-radius-sm);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  overflow-wrap: anywhere;
}
.sp-idem-empty {
  font-size: 0.78rem;
  color: var(--sp-ink-muted);
  margin: 0;
}
.sp-idem-verdict-box {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: var(--sp-radius-md);
  border: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  font-size: 0.85rem;
  line-height: 1.5;
}
.sp-idem-verdict-box p {
  margin: 4px 0 0;
  color: var(--sp-ink-secondary);
}
.sp-idem-assumptions {
  margin: 12px 0 0;
  font-size: 0.76rem;
  color: var(--sp-ink-muted);
  line-height: 1.5;
}
`;

export default function IdempotencyLab() {
  const headingId = useId();
  const [strategy, setStrategy] = useState<StrategyId>('atomic-key');
  const [fault, setFault] = useState<FaultId>('drop-after-commit');
  const [stepIndex, setStepIndex] = useState<number>(0);

  const trace = useMemo(() => buildScenario(strategy, fault), [strategy, fault]);
  const safeIndex = Math.min(stepIndex, trace.steps.length - 1);
  const current = trace.steps[safeIndex]!;
  const isComplete = safeIndex === trace.steps.length - 1;

  function selectStrategy(next: StrategyId) {
    setStrategy(next);
    setStepIndex(0);
  }

  function selectFault(next: FaultId) {
    setFault(next);
    setStepIndex(0);
  }

  return (
    <section
      className="sp-idem-lab"
      data-sp-idempotency-lab
      data-sp-strategy={strategy}
      data-sp-fault={fault}
      data-sp-verdict={isComplete ? trace.verdict : 'in-progress'}
      aria-labelledby={headingId}
    >
      <style>{LAB_CSS}</style>

      <div className="sp-idem-head">
        <div>
          <p className="sp-idem-kicker">Interactive lab</p>
          <h3 id={headingId} className="sp-idem-title">
            Retry &amp; Side-Effect Simulator
          </h3>
          <p className="sp-idem-sub">
            Pick a server-side strategy, inject a network or client fault, and step through the deterministic trace to inspect DB rows, payment-provider charges, HTTP responses, and the safety verdict.
          </p>
        </div>
      </div>

      <div className="sp-idem-controls">
        <fieldset className="sp-idem-fieldset">
          <legend className="sp-idem-legend">Strategy</legend>
          <div className="sp-idem-options">
            {STRATEGIES.map((opt) => (
              <label
                key={opt.id}
                className="sp-idem-opt"
                data-sp-selected={strategy === opt.id ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name={`${headingId}-strategy`}
                  value={opt.id}
                  checked={strategy === opt.id}
                  onChange={() => selectStrategy(opt.id)}
                />
                <span>
                  <span className="sp-idem-opt-title">{opt.label}</span>
                  <span className="sp-idem-opt-desc">{opt.short}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="sp-idem-fieldset">
          <legend className="sp-idem-legend">Injected fault</legend>
          <div className="sp-idem-options">
            {FAULTS.map((opt) => (
              <label
                key={opt.id}
                className="sp-idem-opt"
                data-sp-selected={fault === opt.id ? 'true' : 'false'}
              >
                <input
                  type="radio"
                  name={`${headingId}-fault`}
                  value={opt.id}
                  checked={fault === opt.id}
                  onChange={() => selectFault(opt.id)}
                />
                <span>
                  <span className="sp-idem-opt-title">{opt.label}</span>
                  <span className="sp-idem-opt-desc">{opt.short}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="sp-idem-toolbar" role="group" aria-label="Simulation step controls">
        <div className="sp-idem-btn-group">
          <button
            type="button"
            className="sp-idem-btn"
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            disabled={safeIndex === 0}
          >
            Previous step
          </button>
          <button
            type="button"
            className="sp-idem-btn sp-idem-btn-primary"
            onClick={() => setStepIndex((i) => Math.min(trace.steps.length - 1, i + 1))}
            disabled={isComplete}
          >
            Next step
          </button>
          <button
            type="button"
            className="sp-idem-btn"
            onClick={() => setStepIndex(trace.steps.length - 1)}
            disabled={isComplete}
          >
            Run all
          </button>
          <button
            type="button"
            className="sp-idem-btn"
            onClick={() => setStepIndex(0)}
            disabled={safeIndex === 0}
          >
            Reset
          </button>
        </div>
        <span className="sp-idem-progress" data-sp-step-status role="status" aria-live="polite">
          Step {safeIndex + 1} of {trace.steps.length}
        </span>
      </div>

      <div className="sp-idem-metrics" aria-live="polite">
        <div className="sp-idem-metric" data-sp-metric="db-rows">
          <div className="sp-idem-metric-label">DB order rows</div>
          <div className="sp-idem-metric-value">{current.dbOrders.length}</div>
        </div>
        <div className="sp-idem-metric" data-sp-metric="external-charges">
          <div className="sp-idem-metric-label">External charges</div>
          <div className="sp-idem-metric-value">{current.charges.length}</div>
        </div>
        <div className="sp-idem-metric" data-sp-metric="responses">
          <div className="sp-idem-metric-label">Responses tracked</div>
          <div className="sp-idem-metric-value">{current.responses.length}</div>
        </div>
        <div className="sp-idem-metric" data-sp-metric="verdict">
          <div className="sp-idem-metric-label">Safety verdict</div>
          <div className="sp-idem-metric-value">
            <span
              className="sp-idem-badge"
              data-sp-tone={isComplete ? trace.verdictTone : 'degraded'}
            >
              {isComplete ? trace.verdict : 'In progress'}
            </span>
          </div>
        </div>
      </div>

      <div className="sp-idem-grid">
        <div className="sp-idem-panel">
          <div className="sp-idem-panel-head">Execution trace</div>
          <ol className="sp-idem-steps">
            {trace.steps.map((step, idx) => (
              <li key={`${strategy}-${fault}-${idx}`}>
                <button
                  type="button"
                  className="sp-idem-step-btn"
                  data-sp-active={idx === safeIndex ? 'true' : 'false'}
                  data-sp-done={idx <= safeIndex ? 'true' : 'false'}
                  aria-current={idx === safeIndex ? 'step' : undefined}
                  onClick={() => setStepIndex(idx)}
                >
                  <span className="sp-idem-step-meta">
                    <span className="sp-idem-chip">{idx + 1}</span>
                    <span className="sp-idem-chip">{step.req}</span>
                    <span className="sp-idem-chip">{step.actor}</span>
                  </span>
                  <span className="sp-idem-step-title">{step.title}</span>
                  <span className="sp-idem-step-detail">{step.detail}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className="sp-idem-panel">
          <div className="sp-idem-panel-head">Observed state at step {safeIndex + 1}</div>
          <div className="sp-idem-state-body">
            <div className="sp-idem-state-block">
              <h4>orders table</h4>
              {current.dbOrders.length === 0 ? (
                <p className="sp-idem-empty">No order rows created.</p>
              ) : (
                <ul className="sp-idem-mini-list">
                  {current.dbOrders.map((row) => (
                    <li key={row.id} className="sp-idem-mini-item">
                      {row.id} · {row.amount} · status={row.status}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="sp-idem-state-block">
              <h4>idempotency_keys table</h4>
              {current.idemRows.length === 0 ? (
                <p className="sp-idem-empty">No idempotency rows recorded.</p>
              ) : (
                <ul className="sp-idem-mini-list">
                  {current.idemRows.map((row) => (
                    <li key={`${row.key}-${row.state}`} className="sp-idem-mini-item">
                      {row.key} · {row.state} · fp={row.fingerprint} · cached={row.cached}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="sp-idem-state-block">
              <h4>Payment provider charges</h4>
              {current.charges.length === 0 ? (
                <p className="sp-idem-empty">No external charges fired.</p>
              ) : (
                <ul className="sp-idem-mini-list">
                  {current.charges.map((ch) => (
                    <li key={ch.id} className="sp-idem-mini-item">
                      {ch.id} · {ch.amount} · key={ch.providerKey}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="sp-idem-state-block">
              <h4>HTTP responses</h4>
              <ul className="sp-idem-mini-list">
                {current.responses.map((res, idx) => (
                  <li key={`${idx}-${res}`} className="sp-idem-mini-item">
                    {res}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="sp-idem-verdict-box" aria-live="polite">
        <strong>
          {isComplete ? `Outcome (${trace.verdict}): ` : `Final outcome preview (${trace.verdict}): `}
          {trace.verdictSummary}
        </strong>
        <p>{trace.lesson}</p>
      </div>

      <p className="sp-idem-assumptions">
        <strong>ASSUMPTION:</strong> Deterministic, offline model illustrating a single checkout operation ($80.00 cart, modified payload $120.00, fictional account <code>acct_42</code>). Derived provider key format (<code>nl-pay-101</code>, keyed on <code>idempotency_keys.id</code>) and HTTP timing reflect the atomic-phase pattern described below; no live network requests are made.
      </p>
    </section>
  );
}
