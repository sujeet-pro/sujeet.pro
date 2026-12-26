import { useId, useMemo, useState, type CSSProperties } from 'react';

type ScenarioId =
  | 'dirty-read'
  | 'non-repeatable-read'
  | 'lost-update'
  | 'phantom-read'
  | 'write-skew-doctors'
  | 'write-skew-giftcard';

type LevelId =
  | 'read-uncommitted'
  | 'read-committed'
  | 'repeatable-read'
  | 'serializable'
  | 'rc-for-update';

type EngineVariant = 'ansi-innodb' | 'postgresql';

type OutcomeKind = 'anomaly' | 'prevented' | 'aborted';

type StepActor = 'T1' | 'T2' | 'DB';

type StepTag =
  | 'NORMAL'
  | 'DIRTY'
  | 'STALE'
  | 'CHANGED'
  | 'PHANTOM'
  | 'BLOCKED'
  | 'RESUMED'
  | 'SI_READ'
  | 'ABORT_40001'
  | 'ROLLED_BACK'
  | 'LOCK_HELD'
  | 'INVARIANT_OK'
  | 'INVARIANT_BROKEN';

interface SimStep {
  actor: StepActor;
  sql: string;
  result: string;
  dbState: string;
  tag?: StepTag;
}

interface SimTrace {
  outcome: OutcomeKind;
  headline: string;
  finalDb: string;
  invariantStatus: string;
  explanation: string;
  engineNote: string;
  steps: SimStep[];
}

interface ScenarioMeta {
  id: ScenarioId;
  label: string;
  invariant: string;
  initialState: string;
  code: string;
  shortDesc: string;
}

interface LevelMeta {
  id: LevelId;
  label: string;
  shortLabel: string;
  ansiNote: string;
  pgNote: string;
  innodbNote: string;
  otherNote: string;
}

const SCENARIOS: ScenarioMeta[] = [
  {
    id: 'dirty-read',
    label: 'Dirty Read',
    code: 'A1 / P1 / G1a',
    invariant: 'Readers never observe uncommitted writes from an aborted transaction.',
    initialState: 'accounts(id=1, balance=100)',
    shortDesc: 'T1 updates balance to 500 without committing; T2 reads it; T1 rolls back.',
  },
  {
    id: 'non-repeatable-read',
    label: 'Non-Repeatable Read',
    code: 'A2 / P2',
    invariant: 'Two reads of the same row inside T1 return identical values.',
    initialState: 'products(sku=JK-1, price=100)',
    shortDesc: 'T1 reads price twice while T2 updates price to 120 and commits in between.',
  },
  {
    id: 'lost-update',
    label: 'Lost Update',
    code: 'P4',
    invariant: 'Two decrements of 1 from stock=10 leave stock=8, not 9.',
    initialState: 'inventory(sku=JK-1, stock=10)',
    shortDesc: 'T1 and T2 both read stock=10 in app memory and write back 9.',
  },
  {
    id: 'phantom-read',
    label: 'Phantom Read',
    code: 'A3 / P3',
    invariant: 'Re-executing a range query inside T1 sees the same set of matching rows.',
    initialState: 'orders: 1 row with amount=150 (count=1)',
    shortDesc: 'T1 counts orders > 100 twice while T2 inserts amount=200 and commits.',
  },
  {
    id: 'write-skew-doctors',
    label: 'Write Skew (Doctors)',
    code: 'A5B / G2',
    invariant: 'At least 1 doctor remains on call for tonight.',
    initialState: 'on_call(shift=tonight): {Alice, Bob} (count=2)',
    shortDesc: 'Alice and Bob both see count=2, then delete disjoint rows.',
  },
  {
    id: 'write-skew-giftcard',
    label: 'Write Skew (Gift Card)',
    code: 'A5B / G2',
    invariant: 'SUM(holds) ≤ gift_card.balance (100).',
    initialState: 'gift_card(id=42, balance=100); holds=[]',
    shortDesc: 'Two concurrent $80 redemptions read total holds=0 and insert disjoint hold rows.',
  },
];

const LEVELS: LevelMeta[] = [
  {
    id: 'read-uncommitted',
    label: 'Read Uncommitted',
    shortLabel: 'RU',
    ansiNote: 'ANSI SQL-92: permits A1 (dirty read), A2 (non-repeatable), A3 (phantom).',
    pgNote: 'PostgreSQL maps READ UNCOMMITTED directly to READ COMMITTED—dirty reads never happen.',
    innodbNote: 'MySQL InnoDB executes nonlocking reads as dirty reads (sees uncommitted data).',
    otherNote: 'SQL Server permits dirty reads (equivalent to NOLOCK). Oracle does not implement RU.',
  },
  {
    id: 'read-committed',
    label: 'Read Committed',
    shortLabel: 'RC',
    ansiNote: 'ANSI SQL-92: forbids A1; permits A2, A3. Silent on P4 and A5B.',
    pgNote: 'PostgreSQL default. Fresh MVCC snapshot per statement; never dirty-reads.',
    innodbNote: 'MySQL InnoDB takes a fresh MVCC snapshot per plain SELECT; gap locks off for most reads.',
    otherNote: 'Default in SQL Server (locking unless RCSI is enabled) and Oracle (MVCC undo).',
  },
  {
    id: 'repeatable-read',
    label: 'Repeatable Read / SI',
    shortLabel: 'RR / SI',
    ansiNote: 'ANSI SQL-92: forbids A1, A2; permits A3. Berenson (1995) shows SI blocks P0–P4, A5A, but allows A5B.',
    pgNote: 'PostgreSQL RR = Snapshot Isolation: blocks phantoms, throws 40001 on concurrent update, allows write skew.',
    innodbNote: 'MySQL InnoDB default. Snapshot for plain SELECT (write skew possible!); next-key locks for locking reads.',
    otherNote: 'Oracle SERIALIZABLE and SQL Server SNAPSHOT both behave as SI—allowing write skew.',
  },
  {
    id: 'serializable',
    label: 'Serializable / SSI',
    shortLabel: 'SER / SSI',
    ansiNote: 'ANSI SQL-92: forbids A1, A2, A3; execution equivalent to some serial ordering.',
    pgNote: 'PostgreSQL SSI tracks non-blocking SIReadLock predicate locks and aborts rw-cycles with SQLSTATE 40001.',
    innodbNote: 'MySQL InnoDB uses strict 2PL (plain SELECTs acquire shared locks when autocommit=0), blocking writers.',
    otherNote: 'SQL Server uses key-range 2PL locks. Oracle SERIALIZABLE is SI (NOT true serializability!).',
  },
  {
    id: 'rc-for-update',
    label: 'Read Committed + FOR UPDATE',
    shortLabel: 'RC + Lock',
    ansiNote: 'Explicit pessimistic row lock layered over statement-level snapshots.',
    pgNote: 'Blocks competing writers on locked existing rows; re-evaluates predicate after wait (no gap locks on INSERT!).',
    innodbNote: 'Next-key/gap locks only engage fully for ranges under RR; under RC, record locks cover matched rows only.',
    otherNote: 'Effective for lost updates & write skew when every writer locks a shared existing anchor row.',
  },
];

function buildTrace(scenario: ScenarioId, level: LevelId, ruEngine: EngineVariant): SimTrace {
  // 1. DIRTY READ
  if (scenario === 'dirty-read') {
    if (level === 'read-uncommitted' && ruEngine === 'ansi-innodb') {
      return {
        outcome: 'anomaly',
        headline: 'Anomaly occurred: Dirty Read (A1 / P1 / G1a)',
        finalDb: 'balance = 100 (T1 rolled back)',
        invariantStatus: 'BROKEN — T2 acted on 500, a value that never existed.',
        explanation:
          'Under ANSI SQL-92 Read Uncommitted (or MySQL InnoDB / SQL Server RU), T2 skips snapshot visibility and reads T1’s uncommitted heap/page modification. When T1 rolls back, T2 holds phantom financial state.',
        engineNote: 'Toggle to PostgreSQL above to see why PG never produces this anomaly even if you request READ UNCOMMITTED.',
        steps: [
          { actor: 'T1', sql: 'BEGIN; UPDATE accounts SET balance = 500 WHERE id = 1;', result: '1 row updated (uncommitted)', dbState: 'committed=100, uncommitted=500', tag: 'NORMAL' },
          { actor: 'T2', sql: 'BEGIN; SELECT balance FROM accounts WHERE id = 1;', result: 'returns 500 (UNCOMMITTED!)', dbState: 'committed=100, uncommitted=500', tag: 'DIRTY' },
          { actor: 'T1', sql: 'ROLLBACK;', result: 'aborted; write discarded', dbState: 'balance=100', tag: 'ROLLED_BACK' },
          { actor: 'T2', sql: 'COMMIT; -- approves $400 payout based on 500', result: 'committed with stale decision', dbState: 'balance=100 (T2 saw 500)', tag: 'INVARIANT_BROKEN' },
        ],
      };
    }

    const isPgRu = level === 'read-uncommitted' && ruEngine === 'postgresql';
    return {
      outcome: 'prevented',
      headline: isPgRu
        ? 'Prevented: PostgreSQL upgrades RU to Read Committed'
        : 'Prevented: MVCC / locking hides uncommitted writes',
      finalDb: 'balance = 100',
      invariantStatus: 'SAFE — T2 reads committed balance = 100.',
      explanation: isPgRu
        ? 'PostgreSQL implements only three internal isolation levels. Requesting READ UNCOMMITTED silently executes as READ COMMITTED, so T2 reads the last committed tuple (100) via MVCC.'
        : 'T2 only observes versions committed before its snapshot (or waits on T1’s exclusive row lock under locking engines / FOR UPDATE). When T1 rolls back, T2 never sees 500.',
      engineNote: isPgRu
        ? 'Switch the RU engine model to "ANSI SQL-92 / MySQL InnoDB" to observe a true dirty read.'
        : level === 'rc-for-update'
          ? 'With FOR UPDATE, T2 actually blocks until T1 rolls back, then acquires the lock and reads 100.'
          : 'MVCC engines (PostgreSQL, InnoDB RC/RR, Oracle) serve committed version 100 with zero reader blocking.',
      steps: level === 'rc-for-update'
        ? [
            { actor: 'T1', sql: 'BEGIN; UPDATE accounts SET balance = 500 WHERE id = 1;', result: 'row lock held (uncommitted)', dbState: 'committed=100, lock=T1', tag: 'LOCK_HELD' },
            { actor: 'T2', sql: 'BEGIN; SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;', result: 'WAITING for T1 row lock', dbState: 'committed=100, lock=T1 (T2 waits)', tag: 'BLOCKED' },
            { actor: 'T1', sql: 'ROLLBACK;', result: 'aborted; row lock released', dbState: 'balance=100, lock=none', tag: 'ROLLED_BACK' },
            { actor: 'T2', sql: '-- lock granted; returns committed value', result: 'returns 100', dbState: 'balance=100', tag: 'INVARIANT_OK' },
          ]
        : [
            { actor: 'T1', sql: 'BEGIN; UPDATE accounts SET balance = 500 WHERE id = 1;', result: '1 row updated (uncommitted)', dbState: 'committed=100, uncommitted=500', tag: 'NORMAL' },
            { actor: 'T2', sql: 'BEGIN; SELECT balance FROM accounts WHERE id = 1;', result: 'returns 100 (committed snapshot)', dbState: 'committed=100, uncommitted=500', tag: 'INVARIANT_OK' },
            { actor: 'T1', sql: 'ROLLBACK;', result: 'aborted; write discarded', dbState: 'balance=100', tag: 'ROLLED_BACK' },
            { actor: 'T2', sql: 'COMMIT;', result: 'acted on valid committed value 100', dbState: 'balance=100', tag: 'INVARIANT_OK' },
          ],
    };
  }

  // 2. NON-REPEATABLE READ
  if (scenario === 'non-repeatable-read') {
    if (level === 'read-uncommitted' || level === 'read-committed') {
      return {
        outcome: 'anomaly',
        headline: 'Anomaly occurred: Non-Repeatable Read (A2 / P2)',
        finalDb: 'price = 120',
        invariantStatus: 'BROKEN — T1 observed price=100 then price=120 inside one transaction.',
        explanation:
          level === 'read-uncommitted' && ruEngine === 'postgresql'
            ? 'Because PostgreSQL maps READ UNCOMMITTED to READ COMMITTED, each statement takes a fresh snapshot. T2 commits between T1’s two SELECTs, so T1 sees two different prices.'
            : 'Under Read Uncommitted and Read Committed, each SELECT acquires a fresh snapshot (or releases its shared read lock immediately). T2’s commit becomes visible mid-transaction in T1.',
        engineNote: 'Use Repeatable Read (SI) or higher when a multi-query report or invoice calculation needs a consistent point-in-time view.',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT price FROM products WHERE sku = \'JK-1\';', result: 'returns 100', dbState: 'price=100', tag: 'NORMAL' },
          { actor: 'T2', sql: 'BEGIN; UPDATE products SET price = 120 WHERE sku = \'JK-1\'; COMMIT;', result: 'committed price=120', dbState: 'price=120', tag: 'NORMAL' },
          { actor: 'T1', sql: 'SELECT price FROM products WHERE sku = \'JK-1\';', result: 'returns 120 (CHANGED!)', dbState: 'price=120', tag: 'CHANGED' },
          { actor: 'T1', sql: 'COMMIT; -- line item shows 100, summary shows 120', result: 'inconsistent intra-tx view', dbState: 'price=120', tag: 'INVARIANT_BROKEN' },
        ],
      };
    }

    if (level === 'rc-for-update') {
      return {
        outcome: 'prevented',
        headline: 'Prevented by row lock: T2 blocks until T1 commits',
        finalDb: 'price = 120 (applied after T1 finishes)',
        invariantStatus: 'SAFE — T1 reads 100 both times.',
        explanation:
          'Although Read Committed normally takes a fresh snapshot per statement, T1’s initial SELECT ... FOR UPDATE acquires an exclusive row lock. T2 blocks until T1 commits, so T1 sees 100 on both reads.',
        engineNote: 'Tradeoff: FOR UPDATE causes a disk write in PostgreSQL and blocks writers for the duration of T1. For pure reads, Repeatable Read avoids blocking.',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT price FROM products WHERE sku = \'JK-1\' FOR UPDATE;', result: 'returns 100 (row locked)', dbState: 'price=100, lock=T1', tag: 'LOCK_HELD' },
          { actor: 'T2', sql: 'BEGIN; UPDATE products SET price = 120 WHERE sku = \'JK-1\';', result: 'WAITING for T1 row lock', dbState: 'price=100, lock=T1 (T2 waits)', tag: 'BLOCKED' },
          { actor: 'T1', sql: 'SELECT price FROM products WHERE sku = \'JK-1\'; COMMIT;', result: 'returns 100; lock released', dbState: 'price=100, lock=none', tag: 'INVARIANT_OK' },
          { actor: 'T2', sql: '-- lock granted; updates and commits', result: 'committed price=120', dbState: 'price=120', tag: 'INVARIANT_OK' },
        ],
      };
    }

    return {
      outcome: 'prevented',
      headline: 'Prevented: Transaction-start snapshot keeps reads stable',
      finalDb: 'price = 120',
      invariantStatus: 'SAFE — T1 reads 100 both times without blocking T2.',
      explanation:
        'Repeatable Read (SI) and Serializable (SSI) fix T1’s snapshot at its first data-reading statement. T2 commits price=120 concurrently, yet T1 keeps seeing version 100 for its entire lifetime.',
      engineNote:
        level === 'serializable'
          ? 'PostgreSQL SSI adds non-blocking SIReadLock tracking; since T1 is read-only and never commits a conflicting write after T2, both commit cleanly. MySQL InnoDB SERIALIZABLE would instead hold a shared lock and block T2.'
          : 'Works cleanly in PostgreSQL RR, MySQL InnoDB RR, SQL Server Snapshot, and Oracle Serializable.',
      steps: [
        { actor: 'T1', sql: 'BEGIN; SELECT price FROM products WHERE sku = \'JK-1\';', result: 'returns 100 (snapshot pinned)', dbState: 'price=100', tag: 'SI_READ' },
        { actor: 'T2', sql: 'BEGIN; UPDATE products SET price = 120 WHERE sku = \'JK-1\'; COMMIT;', result: 'committed new version 120', dbState: 'v1=100 (T1), v2=120 (live)', tag: 'NORMAL' },
        { actor: 'T1', sql: 'SELECT price FROM products WHERE sku = \'JK-1\';', result: 'returns 100 (same snapshot)', dbState: 'v1=100 (T1), v2=120 (live)', tag: 'INVARIANT_OK' },
        { actor: 'T1', sql: 'COMMIT;', result: 'consistent view preserved', dbState: 'price=120', tag: 'INVARIANT_OK' },
      ],
    };
  }

  // 3. LOST UPDATE
  if (scenario === 'lost-update') {
    if (level === 'read-uncommitted' || level === 'read-committed') {
      return {
        outcome: 'anomaly',
        headline: 'Anomaly occurred: Lost Update (P4)',
        finalDb: 'stock = 9 (should be 8!)',
        invariantStatus: 'BROKEN — one decrement of 1 vanished silently.',
        explanation:
          'This is a classic read-modify-write race in application code. Both transactions read stock=10 under Read Committed (no row lock), compute 9 in memory, and write 9. T2 overwrites T1’s decrement after T1 commits.',
        engineNote:
          'PostgreSQL does NOT prevent app-level read-modify-write lost updates at Read Committed. Prefer atomic UPDATE inventory SET stock = stock - 1 WHERE sku = $1 AND stock >= 1 when possible, or use FOR UPDATE / RR / SSI.',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT stock FROM inventory WHERE sku = \'JK-1\';', result: 'returns 10 (app computes 9)', dbState: 'stock=10', tag: 'NORMAL' },
          { actor: 'T2', sql: 'BEGIN; SELECT stock FROM inventory WHERE sku = \'JK-1\';', result: 'returns 10 (app computes 9)', dbState: 'stock=10', tag: 'STALE' },
          { actor: 'T1', sql: 'UPDATE inventory SET stock = 9 WHERE sku = \'JK-1\'; COMMIT;', result: 'committed stock=9', dbState: 'stock=9', tag: 'NORMAL' },
          { actor: 'T2', sql: 'UPDATE inventory SET stock = 9 WHERE sku = \'JK-1\'; COMMIT;', result: 'OVERWRITES T1! stock stays 9', dbState: 'stock=9 (expected 8)', tag: 'INVARIANT_BROKEN' },
        ],
      };
    }

    if (level === 'rc-for-update') {
      return {
        outcome: 'prevented',
        headline: 'Prevented by row lock: updates serialize cleanly',
        finalDb: 'stock = 8',
        invariantStatus: 'SAFE — T2 reads 9 after T1 commits and writes 8.',
        explanation:
          'SELECT ... FOR UPDATE acquires a row-level exclusive lock on the inventory row. T2 waits until T1 commits, then reads the updated committed value (9) and writes 8.',
        engineNote: 'Note: for single-row counters, a single atomic conditional UPDATE is even simpler and avoids the extra read round trip.',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT stock FROM inventory WHERE sku = \'JK-1\' FOR UPDATE;', result: 'returns 10 (row locked)', dbState: 'stock=10, lock=T1', tag: 'LOCK_HELD' },
          { actor: 'T2', sql: 'BEGIN; SELECT stock FROM inventory WHERE sku = \'JK-1\' FOR UPDATE;', result: 'WAITING for T1 row lock', dbState: 'stock=10, lock=T1 (T2 waits)', tag: 'BLOCKED' },
          { actor: 'T1', sql: 'UPDATE inventory SET stock = 9 WHERE sku = \'JK-1\'; COMMIT;', result: 'committed stock=9; lock released', dbState: 'stock=9, lock=none', tag: 'INVARIANT_OK' },
          { actor: 'T2', sql: '-- resumes; reads 9 -> writes 8; COMMIT;', result: 'committed stock=8', dbState: 'stock=8', tag: 'INVARIANT_OK' },
        ],
      };
    }

    if (level === 'repeatable-read') {
      return {
        outcome: 'aborted',
        headline: 'Aborted (SQLSTATE 40001): First-committer-wins blocks lost update',
        finalDb: 'stock = 9 (T2 aborted and must retry → 8)',
        invariantStatus: 'SAFE — database prevented silent overwrite.',
        explanation:
          'Snapshot Isolation enforces the First-Committer-Wins rule on the same row. T1 committed a newer version after T2’s snapshot began, so T2’s UPDATE fails with "ERROR: could not serialize access due to concurrent update" (SQLSTATE 40001).',
        engineNote:
          'Important InnoDB caveat: MySQL InnoDB Repeatable Read does NOT use PostgreSQL-style first-committer-wins for plain SELECT + blind UPDATE! It applies the latest committed row version unless you use locking reads (FOR UPDATE) or atomic SET stock = stock - 1.',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT stock FROM inventory WHERE sku = \'JK-1\';', result: 'returns 10', dbState: 'stock=10', tag: 'SI_READ' },
          { actor: 'T2', sql: 'BEGIN; SELECT stock FROM inventory WHERE sku = \'JK-1\';', result: 'returns 10 (snapshot pinned)', dbState: 'stock=10', tag: 'SI_READ' },
          { actor: 'T1', sql: 'UPDATE inventory SET stock = 9 WHERE sku = \'JK-1\'; COMMIT;', result: 'committed stock=9', dbState: 'stock=9', tag: 'NORMAL' },
          { actor: 'T2', sql: 'UPDATE inventory SET stock = 9 WHERE sku = \'JK-1\';', result: 'ERROR 40001: concurrent update', dbState: 'stock=9 (T2 rolled back)', tag: 'ABORT_40001' },
        ],
      };
    }

    return {
      outcome: 'aborted',
      headline: 'Aborted (SQLSTATE 40001): SSI catches concurrent write cycle',
      finalDb: 'stock = 9 (T2 aborted and must retry → 8)',
      invariantStatus: 'SAFE — no lost update committed.',
      explanation:
        'Under PostgreSQL Serializable (SSI), T1 commits a write to a row read by T2’s snapshot. When T2 attempts to update the same row, the engine immediately aborts T2 with SQLSTATE 40001 so the application restarts T2 from BEGIN and sees stock=9.',
      engineNote: 'Always wrap SSI transactions in a bounded retry loop with exponential backoff and jitter.',
      steps: [
        { actor: 'T1', sql: 'BEGIN; SELECT stock FROM inventory WHERE sku = \'JK-1\';', result: 'returns 10 (SIReadLock)', dbState: 'stock=10', tag: 'SI_READ' },
        { actor: 'T2', sql: 'BEGIN; SELECT stock FROM inventory WHERE sku = \'JK-1\';', result: 'returns 10 (SIReadLock)', dbState: 'stock=10', tag: 'SI_READ' },
        { actor: 'T1', sql: 'UPDATE inventory SET stock = 9 WHERE sku = \'JK-1\'; COMMIT;', result: 'committed stock=9', dbState: 'stock=9', tag: 'NORMAL' },
        { actor: 'T2', sql: 'UPDATE inventory SET stock = 9 WHERE sku = \'JK-1\';', result: 'ERROR 40001: could not serialize access', dbState: 'stock=9 (T2 rolled back)', tag: 'ABORT_40001' },
      ],
    };
  }

  // 4. PHANTOM READ
  if (scenario === 'phantom-read') {
    if (level === 'read-uncommitted' || level === 'read-committed') {
      return {
        outcome: 'anomaly',
        headline: 'Anomaly occurred: Phantom Read (A3 / P3)',
        finalDb: 'orders with amount > 100: [150, 200] (count=2)',
        invariantStatus: 'BROKEN — T1 saw count=1, then count=2 for the identical WHERE predicate.',
        explanation:
          'Each SELECT in Read Uncommitted / Read Committed gets a fresh snapshot. When T2 inserts a brand-new row matching amount > 100 and commits, T1’s second range query sees the phantom row.',
        engineNote: 'Note: PostgreSQL RR (unlike ANSI SQL-92’s minimum requirement) blocks phantom reads automatically via transaction-level snapshots.',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT COUNT(*) FROM orders WHERE amount > 100;', result: 'returns 1 ({150})', dbState: 'orders=[150]', tag: 'NORMAL' },
          { actor: 'T2', sql: 'BEGIN; INSERT INTO orders(amount) VALUES (200); COMMIT;', result: 'committed new row 200', dbState: 'orders=[150, 200]', tag: 'NORMAL' },
          { actor: 'T1', sql: 'SELECT COUNT(*) FROM orders WHERE amount > 100;', result: 'returns 2 (PHANTOM 200!)', dbState: 'orders=[150, 200]', tag: 'PHANTOM' },
          { actor: 'T1', sql: 'COMMIT;', result: 'count shifted mid-transaction', dbState: 'orders=[150, 200]', tag: 'INVARIANT_BROKEN' },
        ],
      };
    }

    if (level === 'rc-for-update') {
      return {
        outcome: 'anomaly',
        headline: 'Anomaly occurred: FOR UPDATE does not take gap locks in PostgreSQL RC',
        finalDb: 'orders with amount > 100: [150, 200] (count=2)',
        invariantStatus: 'BROKEN — row locks only cover the existing row (150), not the future INSERT (200).',
        explanation:
          'PostgreSQL does not implement gap/next-key locks. SELECT * FROM orders WHERE amount > 100 FOR UPDATE locks row 150, leaving the empty range open for T2 to insert 200 under Read Committed. Re-running the query in T1 returns 2 rows.',
        engineNote:
          'Engine contrast: MySQL InnoDB at REPEATABLE READ DOES acquire next-key/gap locks on FOR UPDATE range scans, blocking T2’s INSERT until T1 commits. In PostgreSQL, use Repeatable Read (snapshot) or Serializable (SSI).',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT id FROM orders WHERE amount > 100 FOR UPDATE;', result: 'locks row 150 only (count=1)', dbState: 'orders=[150 (lock:T1)]', tag: 'LOCK_HELD' },
          { actor: 'T2', sql: 'BEGIN; INSERT INTO orders(amount) VALUES (200); COMMIT;', result: 'SUCCEEDS (no gap lock!)', dbState: 'orders=[150 (lock:T1), 200]', tag: 'NORMAL' },
          { actor: 'T1', sql: 'SELECT COUNT(*) FROM orders WHERE amount > 100;', result: 'returns 2 (PHANTOM 200!)', dbState: 'orders=[150, 200]', tag: 'PHANTOM' },
          { actor: 'T1', sql: 'COMMIT;', result: 'FOR UPDATE did not block INSERT', dbState: 'orders=[150, 200]', tag: 'INVARIANT_BROKEN' },
        ],
      };
    }

    return {
      outcome: 'prevented',
      headline:
        level === 'repeatable-read'
          ? 'Prevented (exceeds ANSI SQL-92): SI snapshot hides T2’s insert'
          : 'Prevented: Serializable snapshot & predicate tracking',
      finalDb: 'orders with amount > 100: [150, 200]',
      invariantStatus: 'SAFE — T1 sees count=1 consistently on both queries.',
      explanation:
        'ANSI SQL-92 only requires Serializable to prevent phantoms, allowing them at Repeatable Read. Real-world engines go further: PostgreSQL RR hides T2’s new row via its transaction-start MVCC snapshot; MySQL InnoDB RR hides it for plain SELECTs (snapshot) and blocks conflicting INSERTs for locking reads (next-key locks).',
      engineNote:
        level === 'serializable'
          ? 'If T1 also inserted a row derived from COUNT(*), PostgreSQL SSI would check for rw-antidependency cycles with T2 and abort one transaction with SQLSTATE 40001.'
          : 'Watch out: hiding phantoms via snapshot does NOT prevent write skew if T1 writes based on that count while T2 writes concurrently.',
      steps: [
        { actor: 'T1', sql: 'BEGIN; SELECT COUNT(*) FROM orders WHERE amount > 100;', result: 'returns 1 (snapshot pinned)', dbState: 'orders=[150]', tag: 'SI_READ' },
        { actor: 'T2', sql: 'BEGIN; INSERT INTO orders(amount) VALUES (200); COMMIT;', result: 'committed row 200 (newer xid)', dbState: 'orders=[150, 200 (hidden from T1)]', tag: 'NORMAL' },
        { actor: 'T1', sql: 'SELECT COUNT(*) FROM orders WHERE amount > 100;', result: 'returns 1 (no phantom)', dbState: 'orders=[150, 200 (hidden from T1)]', tag: 'INVARIANT_OK' },
        { actor: 'T1', sql: 'COMMIT;', result: 'consistent range count', dbState: 'orders=[150, 200]', tag: 'INVARIANT_OK' },
      ],
    };
  }

  // 5. WRITE SKEW — DOCTORS ON CALL
  if (scenario === 'write-skew-doctors') {
    if (level === 'read-uncommitted' || level === 'read-committed' || level === 'repeatable-read') {
      const isSi = level === 'repeatable-read';
      return {
        outcome: 'anomaly',
        headline: isSi
          ? 'Anomaly occurred: Write Skew under Snapshot Isolation (A5B / G2)'
          : 'Anomaly occurred: Write Skew (A5B / G2)',
        finalDb: 'on_call(shift=tonight): {} (0 doctors!)',
        invariantStatus: 'BROKEN — invariant required ≥ 1 doctor; both Alice and Bob left.',
        explanation: isSi
          ? 'Each transaction sees count=2 in its snapshot and deletes a DIFFERENT row (Alice vs Bob). Because their write sets are disjoint, First-Committer-Wins sees NO write-write conflict—so Snapshot Isolation commits BOTH and violates the invariant (Fekete et al., 2005).'
          : 'Both transactions read count=2 before either commits its DELETE. Because they touch disjoint rows, neither blocks the other and both commit.',
        engineNote:
          'Affects PostgreSQL Repeatable Read, MySQL InnoDB Repeatable Read (plain SELECT), SQL Server Snapshot, AND Oracle SERIALIZABLE! Switch to Serializable / SSI or Read Committed + FOR UPDATE to stop it.',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT COUNT(*) FROM on_call WHERE shift = \'tonight\';', result: 'returns 2 (Alice, Bob)', dbState: 'on_call={Alice, Bob}', tag: 'SI_READ' },
          { actor: 'T2', sql: 'BEGIN; SELECT COUNT(*) FROM on_call WHERE shift = \'tonight\';', result: 'returns 2 (Alice, Bob)', dbState: 'on_call={Alice, Bob}', tag: 'SI_READ' },
          { actor: 'T1', sql: 'DELETE FROM on_call WHERE doctor = \'Alice\'; COMMIT;', result: 'committed (disjoint row)', dbState: 'on_call={Bob}', tag: 'NORMAL' },
          { actor: 'T2', sql: 'DELETE FROM on_call WHERE doctor = \'Bob\'; COMMIT;', result: 'committed! 0 doctors left', dbState: 'on_call={} (VIOLATION!)', tag: 'INVARIANT_BROKEN' },
        ],
      };
    }

    if (level === 'serializable') {
      return {
        outcome: 'aborted',
        headline: 'Aborted (SQLSTATE 40001): SSI detects rw-antidependency cycle',
        finalDb: 'on_call(shift=tonight): {Bob} (1 doctor remains)',
        invariantStatus: 'SAFE — T2 aborted before committing; retry sees count=1 and refuses leave.',
        explanation:
          'PostgreSQL SSI records predicate locks (SIReadLock) for both COUNT(*) scans. T1’s DELETE creates an rw-antidependency T2 → T1; T2’s DELETE completes the cycle T1 → T2. When T2 tries to commit, PostgreSQL detects the dangerous structure and aborts T2 with SQLSTATE 40001.',
        engineNote:
          'Error message: "ERROR: could not serialize access due to read/write dependencies among transactions". MySQL InnoDB and SQL Server SERIALIZABLE prevent this earlier by blocking with shared/range locks (potentially raising a deadlock error instead).',
        steps: [
          { actor: 'T1', sql: 'BEGIN; SELECT COUNT(*) FROM on_call WHERE shift = \'tonight\';', result: 'returns 2 (SIReadLock acquired)', dbState: 'on_call={Alice, Bob}', tag: 'SI_READ' },
          { actor: 'T2', sql: 'BEGIN; SELECT COUNT(*) FROM on_call WHERE shift = \'tonight\';', result: 'returns 2 (SIReadLock acquired)', dbState: 'on_call={Alice, Bob}', tag: 'SI_READ' },
          { actor: 'T1', sql: 'DELETE FROM on_call WHERE doctor = \'Alice\'; COMMIT;', result: 'committed (rw edge T2→T1)', dbState: 'on_call={Bob}', tag: 'NORMAL' },
          { actor: 'T2', sql: 'DELETE FROM on_call WHERE doctor = \'Bob\'; COMMIT;', result: 'ERROR 40001: rw cycle T1⇄T2', dbState: 'on_call={Bob} (T2 rolled back)', tag: 'ABORT_40001' },
        ],
      };
    }

    return {
      outcome: 'prevented',
      headline: 'Prevented by row lock: FOR UPDATE serializes both checks',
      finalDb: 'on_call(shift=tonight): {Bob} (1 doctor remains)',
      invariantStatus: 'SAFE — T2 sees count=1 after T1 releases lock and refuses leave.',
      explanation:
        'Both transactions run SELECT doctor FROM on_call WHERE shift = \'tonight\' FOR UPDATE (locking ALL existing matching rows, not COUNT(*) which PostgreSQL rejects with FOR UPDATE). T2 waits until T1 commits, then sees only {Bob} (count=1) and aborts its own leave request.',
      engineNote:
        'Remember: PostgreSQL forbids SELECT COUNT(*) ... FOR UPDATE directly—lock the rows (SELECT doctor ... FOR UPDATE) and count them in the app/subquery. If rows might be inserted instead of deleted, lock a parent shifts anchor row instead.',
      steps: [
        { actor: 'T1', sql: 'BEGIN; SELECT doctor FROM on_call WHERE shift = \'tonight\' FOR UPDATE;', result: 'locks {Alice, Bob} (count=2)', dbState: 'on_call={Alice*, Bob*}', tag: 'LOCK_HELD' },
        { actor: 'T2', sql: 'BEGIN; SELECT doctor FROM on_call WHERE shift = \'tonight\' FOR UPDATE;', result: 'WAITING for row locks', dbState: 'on_call={Alice*, Bob*} (T2 waits)', tag: 'BLOCKED' },
        { actor: 'T1', sql: 'DELETE FROM on_call WHERE doctor = \'Alice\'; COMMIT;', result: 'committed; locks released', dbState: 'on_call={Bob}', tag: 'INVARIANT_OK' },
        { actor: 'T2', sql: '-- resumes; sees {Bob} (count=1 < 2)', result: 'app aborts; Bob stays on call', dbState: 'on_call={Bob}', tag: 'INVARIANT_OK' },
      ],
    };
  }

  // 6. WRITE SKEW — GIFT CARD DOUBLE SPEND
  if (level === 'read-uncommitted' || level === 'read-committed' || level === 'repeatable-read') {
    const isSi = level === 'repeatable-read';
    return {
      outcome: 'anomaly',
      headline: isSi
        ? 'Anomaly occurred: Gift-card double-spend under SI (A5B / G2)'
        : 'Anomaly occurred: Gift-card double-spend (Write Skew)',
      finalDb: 'balance=100; holds=[$80 (order A), $80 (order B)] → $160 reserved!',
      invariantStatus: 'BROKEN — $60 overdrawn across two disjoint hold INSERTs.',
      explanation: isSi
        ? 'T1 and T2 both read SUM(holds)=0 against balance=100. T1 inserts hold row A ($80); T2 inserts hold row B ($80). Because INSERTs create two brand-new, non-overlapping rows, Snapshot Isolation sees zero write-write conflict and commits BOTH.'
        : 'Under Read Uncommitted / Read Committed, both transactions check remaining balance before either hold INSERT commits, allowing $160 of holds on a $100 card.',
      engineNote:
        'A plain CHECK constraint on gift_cards.balance cannot catch this because holds lives in a separate table! Fix with SSI (40001), SELECT balance FROM gift_cards WHERE id = 42 FOR UPDATE (anchor row lock), or maintaining a denormalized reserved column with atomic conditional UPDATE.',
      steps: [
        { actor: 'T1', sql: 'BEGIN; SELECT COALESCE(SUM(amt),0) FROM holds WHERE card_id=42;', result: 'returns 0 (100 left ≥ 80)', dbState: 'bal=100, holds=[]', tag: 'SI_READ' },
        { actor: 'T2', sql: 'BEGIN; SELECT COALESCE(SUM(amt),0) FROM holds WHERE card_id=42;', result: 'returns 0 (100 left ≥ 80)', dbState: 'bal=100, holds=[]', tag: 'SI_READ' },
        { actor: 'T1', sql: 'INSERT INTO holds(card_id, order_id, amt) VALUES (42, \'A\', 80); COMMIT;', result: 'committed hold A ($80)', dbState: 'bal=100, holds=[A:80]', tag: 'NORMAL' },
        { actor: 'T2', sql: 'INSERT INTO holds(card_id, order_id, amt) VALUES (42, \'B\', 80); COMMIT;', result: 'committed hold B ($80)! Total=$160', dbState: 'bal=100, holds=[A:80, B:80] (OVERDRAWN!)', tag: 'INVARIANT_BROKEN' },
      ],
    };
  }

  if (level === 'serializable') {
    return {
      outcome: 'aborted',
      headline: 'Aborted (SQLSTATE 40001): SSI blocks disjoint-INSERT double-spend',
      finalDb: 'balance=100; holds=[$80 (order A)] → $20 remaining',
      invariantStatus: 'SAFE — T2 aborted with 40001; retry sees holds=$80 and declines order B.',
      explanation:
        'Both transactions hold SIReadLocks on the card_id=42 index range (or table if seq scan). Each INSERT intersects the other transaction’s predicate read set, creating a mutual rw-antidependency cycle. PostgreSQL aborts T2 on commit with SQLSTATE 40001.',
      engineNote:
        'Make sure holds(card_id) is indexed so PostgreSQL uses fine-grained predicate locks rather than escalating to a relation-level SIReadLock across all gift cards.',
      steps: [
        { actor: 'T1', sql: 'BEGIN; SELECT COALESCE(SUM(amt),0) FROM holds WHERE card_id=42;', result: 'returns 0 (index SIReadLock)', dbState: 'bal=100, holds=[]', tag: 'SI_READ' },
        { actor: 'T2', sql: 'BEGIN; SELECT COALESCE(SUM(amt),0) FROM holds WHERE card_id=42;', result: 'returns 0 (index SIReadLock)', dbState: 'bal=100, holds=[]', tag: 'SI_READ' },
        { actor: 'T1', sql: 'INSERT INTO holds(card_id, order_id, amt) VALUES (42, \'A\', 80); COMMIT;', result: 'committed hold A (rw T2→T1)', dbState: 'bal=100, holds=[A:80]', tag: 'NORMAL' },
        { actor: 'T2', sql: 'INSERT INTO holds(card_id, order_id, amt) VALUES (42, \'B\', 80); COMMIT;', result: 'ERROR 40001: rw cycle T1⇄T2', dbState: 'bal=100, holds=[A:80] (T2 rolled back)', tag: 'ABORT_40001' },
      ],
    };
  }

  return {
    outcome: 'prevented',
    headline: 'Prevented by parent anchor lock: FOR UPDATE on gift_cards row',
    finalDb: 'balance=100; holds=[$80 (order A)] → $20 remaining',
    invariantStatus: 'SAFE — T2 waits on card #42, then sees holds=$80 and declines order B.',
    explanation:
      'Because holds starts empty, locking holds rows alone would fail! Instead, both checkouts materialize the conflict on an existing parent row: SELECT balance FROM gift_cards WHERE id = 42 FOR UPDATE (Fekete et al., 2005). T2 blocks until T1 commits hold A, then reads SUM(holds)=80 and cleanly rejects $80.',
    engineNote:
      'In production, Northloom can skip the holds SUM entirely with an atomic conditional UPDATE on gift_cards: UPDATE gift_cards SET reserved = reserved + 80 WHERE id = 42 AND balance - reserved >= 80.',
    steps: [
      { actor: 'T1', sql: 'BEGIN; SELECT balance FROM gift_cards WHERE id=42 FOR UPDATE; SELECT SUM(amt)...', result: 'locks card #42; holds=0', dbState: 'card#42*, holds=[]', tag: 'LOCK_HELD' },
      { actor: 'T2', sql: 'BEGIN; SELECT balance FROM gift_cards WHERE id=42 FOR UPDATE;', result: 'WAITING for lock on card #42', dbState: 'card#42*, holds=[] (T2 waits)', tag: 'BLOCKED' },
      { actor: 'T1', sql: 'INSERT INTO holds(card_id, order_id, amt) VALUES (42, \'A\', 80); COMMIT;', result: 'committed hold A; lock released', dbState: 'card#42, holds=[A:80]', tag: 'INVARIANT_OK' },
      { actor: 'T2', sql: '-- resumes; reads SUM(holds)=80 (20 left < 80)', result: 'declines order B cleanly', dbState: 'card#42, holds=[A:80]', tag: 'INVARIANT_OK' },
    ],
  };
}

function tagStyle(tag?: StepTag): CSSProperties {
  const base: CSSProperties = {
    display: 'inline-block',
    fontFamily: 'var(--sp-font-mono)',
    fontSize: '0.66rem',
    fontWeight: 700,
    padding: '2px 6px',
    borderRadius: '4px',
    letterSpacing: '0.03em',
    whiteSpace: 'nowrap',
  };
  switch (tag) {
    case 'DIRTY':
    case 'CHANGED':
    case 'PHANTOM':
    case 'INVARIANT_BROKEN':
      return { ...base, background: 'var(--sp-status-failed-soft)', color: 'var(--sp-diff-rm-ink)', border: '1px solid var(--sp-status-failed)' };
    case 'ABORT_40001':
    case 'BLOCKED':
    case 'STALE':
      return { ...base, background: 'var(--sp-status-degraded-soft)', color: 'var(--sp-ink)', border: '1px solid var(--sp-status-degraded)' };
    case 'INVARIANT_OK':
      return { ...base, background: 'var(--sp-status-healthy-soft)', color: 'var(--sp-diff-add-ink)', border: '1px solid var(--sp-status-healthy)' };
    case 'LOCK_HELD':
    case 'SI_READ':
    case 'ROLLED_BACK':
    case 'RESUMED':
      return { ...base, background: 'var(--sp-accent-soft)', color: 'var(--sp-accent)', border: '1px solid var(--sp-accent-border)' };
    default:
      return { ...base, background: 'var(--sp-surface-subtle)', color: 'var(--sp-ink-secondary)', border: '1px solid var(--sp-border)' };
  }
}

function outcomeColors(outcome: OutcomeKind): { bg: string; border: string; label: string; badge: string } {
  if (outcome === 'anomaly') {
    return {
      bg: 'var(--sp-status-failed-soft)',
      border: 'var(--sp-status-failed)',
      label: 'ANOMALY OCCURRED',
      badge: 'var(--sp-diff-rm-ink)',
    };
  }
  if (outcome === 'aborted') {
    return {
      bg: 'var(--sp-status-degraded-soft)',
      border: 'var(--sp-status-degraded)',
      label: 'ABORTED (40001 · RETRY)',
      badge: 'var(--sp-ink)',
    };
  }
  return {
    bg: 'var(--sp-status-healthy-soft)',
    border: 'var(--sp-status-healthy)',
    label: 'PREVENTED',
    badge: 'var(--sp-diff-add-ink)',
  };
}

const containerStyle: CSSProperties = {
  background: 'var(--sp-surface)',
  border: '1px solid var(--sp-border)',
  borderRadius: 'var(--sp-radius-md)',
  padding: '18px',
  margin: '20px 0',
  boxShadow: 'var(--sp-shadow-sm)',
};

const btnBase: CSSProperties = {
  padding: '6px 12px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border-strong)',
  background: 'var(--sp-surface-subtle)',
  color: 'var(--sp-ink)',
  fontSize: '0.82rem',
  fontWeight: 600,
  cursor: 'pointer',
};

export default function IsolationLab() {
  const uid = useId();
  const titleId = `${uid}-title`;
  const levelRadioName = `${uid}-level`;
  const [scenarioId, setScenarioId] = useState<ScenarioId>('write-skew-doctors');
  const [levelId, setLevelId] = useState<LevelId>('repeatable-read');
  const [ruEngine, setRuEngine] = useState<EngineVariant>('ansi-innodb');
  const [stepIndex, setStepIndex] = useState<number>(4);

  const scenario = useMemo(() => SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[4], [scenarioId]);
  const level = useMemo(() => LEVELS.find((l) => l.id === levelId) ?? LEVELS[2], [levelId]);
  const trace = useMemo(() => buildTrace(scenarioId, levelId, ruEngine), [scenarioId, levelId, ruEngine]);

  const totalSteps = trace.steps.length;
  const clampedStep = Math.min(Math.max(stepIndex, 1), totalSteps);
  const allRevealed = clampedStep === totalSteps;
  const colors = outcomeColors(trace.outcome);

  function selectScenario(next: ScenarioId) {
    setScenarioId(next);
    setStepIndex(4);
  }

  function selectLevel(next: LevelId) {
    setLevelId(next);
    setStepIndex(4);
  }

  return (
    <section
      className="sp-lab sp-isolation-lab"
      data-sp-isolation-lab
      data-sp-scenario={scenarioId}
      data-sp-level={levelId}
      data-sp-outcome={trace.outcome}
      data-sp-step={clampedStep}
      aria-labelledby={titleId}
      style={containerStyle}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', marginBottom: '8px' }}>
        <h3 id={titleId} style={{ margin: 0, fontSize: '1.15rem', color: 'var(--sp-ink)' }}>
          Anomaly &amp; Isolation Level Simulator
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
          Offline schedule model · Deterministic
        </span>
      </div>

      <p style={{ margin: '0 0 14px', fontSize: '0.9rem', color: 'var(--sp-ink-secondary)', lineHeight: 1.5 }}>
        Pick an anomaly scenario and an isolation or locking strategy, then step through the interleaved{' '}
        <code className="sp-mono">T1</code> / <code className="sp-mono">T2</code> schedule. Default loads{' '}
        <strong>Write Skew (Doctors)</strong> under <strong>Repeatable Read / SI</strong> so you can inspect the silent invariant violation immediately.
      </p>

      {/* Scenario picker */}
      <div style={{ marginBottom: '12px' }}>
        <div
          style={{
            fontFamily: 'var(--sp-font-mono)',
            fontSize: '0.7rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: 'var(--sp-ink-muted)',
            marginBottom: '6px',
          }}
        >
          1. Anomaly scenario
        </div>
        <div
          role="group"
          aria-label="Anomaly scenarios"
          className="sp-isolation-scenarios"
          style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}
        >
          {SCENARIOS.map((s) => {
            const active = s.id === scenarioId;
            return (
              <button
                key={s.id}
                type="button"
                data-sp-scenario-btn={s.id}
                aria-pressed={active}
                onClick={() => selectScenario(s.id)}
                style={{
                  padding: '6px 11px',
                  borderRadius: '999px',
                  border: active ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border-strong)',
                  background: active ? 'var(--sp-accent)' : 'var(--sp-surface-subtle)',
                  color: active ? 'var(--sp-bg)' : 'var(--sp-ink)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Isolation / locking picker */}
      <fieldset
        className="sp-isolation-levels"
        style={{
          border: '1px solid var(--sp-border)',
          borderRadius: 'var(--sp-radius-sm)',
          padding: '10px 12px',
          margin: '0 0 12px',
          minWidth: 0,
        }}
      >
        <legend
          style={{
            fontFamily: 'var(--sp-font-mono)',
            fontSize: '0.7rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: 'var(--sp-ink-muted)',
            padding: '0 4px',
          }}
        >
          2. Isolation level / locking strategy
        </legend>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: '6px',
          }}
        >
          {LEVELS.map((l) => {
            const checked = l.id === levelId;
            return (
              <label
                key={l.id}
                className="sp-isolation-level-option"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '6px 8px',
                  borderRadius: 'var(--sp-radius-sm)',
                  border: checked ? '1px solid var(--sp-accent-border)' : '1px solid transparent',
                  background: checked ? 'var(--sp-accent-soft)' : 'transparent',
                  cursor: 'pointer',
                  fontSize: '0.82rem',
                  fontWeight: checked ? 600 : 500,
                  color: 'var(--sp-ink)',
                }}
              >
                <input
                  type="radio"
                  name={levelRadioName}
                  value={l.id}
                  checked={checked}
                  onChange={() => selectLevel(l.id)}
                  style={{ accentColor: 'var(--sp-accent)' }}
                />
                <span>{l.label}</span>
              </label>
            );
          })}
        </div>

        {levelId === 'read-uncommitted' && (
          <div
            className="sp-isolation-ru-toggle"
            style={{
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px solid var(--sp-border)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.8rem',
              color: 'var(--sp-ink-secondary)',
            }}
          >
            <strong style={{ color: 'var(--sp-ink)' }}>Engine mapping for READ UNCOMMITTED:</strong>
            <button
              type="button"
              data-sp-ru-engine="ansi-innodb"
              aria-pressed={ruEngine === 'ansi-innodb'}
              onClick={() => setRuEngine('ansi-innodb')}
              style={{
                ...btnBase,
                padding: '4px 10px',
                fontSize: '0.76rem',
                borderColor: ruEngine === 'ansi-innodb' ? 'var(--sp-accent)' : 'var(--sp-border-strong)',
                background: ruEngine === 'ansi-innodb' ? 'var(--sp-accent-soft)' : 'var(--sp-surface-subtle)',
                color: ruEngine === 'ansi-innodb' ? 'var(--sp-accent)' : 'var(--sp-ink)',
              }}
            >
              ANSI SQL-92 / InnoDB / SQL Server
            </button>
            <button
              type="button"
              data-sp-ru-engine="postgresql"
              aria-pressed={ruEngine === 'postgresql'}
              onClick={() => setRuEngine('postgresql')}
              style={{
                ...btnBase,
                padding: '4px 10px',
                fontSize: '0.76rem',
                borderColor: ruEngine === 'postgresql' ? 'var(--sp-accent)' : 'var(--sp-border-strong)',
                background: ruEngine === 'postgresql' ? 'var(--sp-accent-soft)' : 'var(--sp-surface-subtle)',
                color: ruEngine === 'postgresql' ? 'var(--sp-accent)' : 'var(--sp-ink)',
              }}
            >
              PostgreSQL (maps to RC)
            </button>
            {scenarioId !== 'dirty-read' && (
              <p
                data-sp-ru-identical-note
                style={{
                  flexBasis: '100%',
                  margin: '2px 0 0',
                  fontSize: '0.76rem',
                  color: 'var(--sp-ink-muted)',
                }}
              >
                Note: Read Uncommitted and Read Committed behave identically for {scenario.label}; select <strong>Dirty Read</strong> to see the two engine mappings diverge.
              </p>
            )}
          </div>
        )}
      </fieldset>

      {/* Scenario brief */}
      <div
        className="sp-isolation-brief"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '8px',
          padding: '10px 12px',
          borderRadius: 'var(--sp-radius-sm)',
          background: 'var(--sp-surface-subtle)',
          border: '1px solid var(--sp-border)',
          marginBottom: '12px',
          fontSize: '0.8rem',
          color: 'var(--sp-ink-secondary)',
        }}
      >
        <div>
          <strong style={{ color: 'var(--sp-ink)' }}>Classification:</strong>{' '}
          <span className="sp-mono">{scenario.code}</span>
        </div>
        <div>
          <strong style={{ color: 'var(--sp-ink)' }}>Initial state:</strong>{' '}
          <span className="sp-mono">{scenario.initialState}</span>
        </div>
        <div>
          <strong style={{ color: 'var(--sp-ink)' }}>Invariant:</strong> {scenario.invariant}
        </div>
      </div>

      {/* Stepper controls */}
      <div
        className="sp-isolation-controls"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginBottom: '10px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <button
            type="button"
            data-sp-step-reset
            onClick={() => setStepIndex(1)}
            disabled={clampedStep === 1}
            style={{ ...btnBase, opacity: clampedStep === 1 ? 0.5 : 1 }}
          >
            Reset (Step 1)
          </button>
          <button
            type="button"
            data-sp-step-prev
            onClick={() => setStepIndex((s) => Math.max(1, s - 1))}
            disabled={clampedStep === 1}
            style={{ ...btnBase, opacity: clampedStep === 1 ? 0.5 : 1 }}
          >
            Prev step
          </button>
          <button
            type="button"
            data-sp-step-next
            onClick={() => setStepIndex((s) => Math.min(totalSteps, s + 1))}
            disabled={allRevealed}
            style={{
              ...btnBase,
              borderColor: allRevealed ? 'var(--sp-border-strong)' : 'var(--sp-accent)',
              background: allRevealed ? 'var(--sp-surface-subtle)' : 'var(--sp-accent)',
              color: allRevealed ? 'var(--sp-ink)' : 'var(--sp-bg)',
              opacity: allRevealed ? 0.5 : 1,
            }}
          >
            Next step
          </button>
          <button
            type="button"
            data-sp-step-all
            onClick={() => setStepIndex(totalSteps)}
            disabled={allRevealed}
            style={{ ...btnBase, opacity: allRevealed ? 0.5 : 1 }}
          >
            Run all
          </button>
        </div>
        <span className="sp-mono" style={{ fontSize: '0.78rem', color: 'var(--sp-ink-muted)' }}>
          Step {clampedStep} / {totalSteps}
        </span>
      </div>

      {/* Interleaved schedule table */}
      <div
        className="sp-isolation-schedule-wrap"
        role="region"
        aria-label="Interleaved transaction schedule"
        tabIndex={0}
        style={{
          overflowX: 'auto',
          border: '1px solid var(--sp-border)',
          borderRadius: 'var(--sp-radius-sm)',
          marginBottom: '12px',
        }}
      >
        <table
          className="sp-isolation-schedule"
          style={{ width: '100%', minWidth: '580px', borderCollapse: 'collapse', fontSize: '0.82rem' }}
        >
          <caption className="sp-sr-only">
            Interleaved T1 and T2 transaction schedule for {scenario.label} under {level.label}
          </caption>
          <thead>
            <tr style={{ background: 'var(--sp-surface-subtle)', borderBottom: '1px solid var(--sp-border)' }}>
              <th scope="col" style={{ padding: '8px 10px', textAlign: 'left', width: '48px', fontSize: '0.72rem', color: 'var(--sp-ink-secondary)' }}>#</th>
              <th scope="col" style={{ padding: '8px 10px', textAlign: 'left', width: '56px', fontSize: '0.72rem', color: 'var(--sp-ink-secondary)' }}>Tx</th>
              <th scope="col" style={{ padding: '8px 10px', textAlign: 'left', fontSize: '0.72rem', color: 'var(--sp-ink-secondary)' }}>Statement</th>
              <th scope="col" style={{ padding: '8px 10px', textAlign: 'left', width: '190px', fontSize: '0.72rem', color: 'var(--sp-ink-secondary)' }}>Observed result</th>
              <th scope="col" style={{ padding: '8px 10px', textAlign: 'left', width: '165px', fontSize: '0.72rem', color: 'var(--sp-ink-secondary)' }}>DB state</th>
            </tr>
          </thead>
          <tbody>
            {trace.steps.map((step, i) => {
              const stepNum = i + 1;
              const visible = stepNum <= clampedStep;
              const isCurrent = stepNum === clampedStep;
              return (
                <tr
                  key={`${scenarioId}-${levelId}-${ruEngine}-${stepNum}`}
                  data-sp-schedule-row={stepNum}
                  data-sp-visible={visible ? 'true' : 'false'}
                  style={{
                    borderTop: i === 0 ? 'none' : '1px solid var(--sp-border)',
                    background: isCurrent ? 'var(--sp-accent-soft)' : 'transparent',
                    opacity: visible ? 1 : 0.32,
                  }}
                >
                  <td className="sp-mono" style={{ padding: '8px 10px', color: 'var(--sp-ink-muted)', verticalAlign: 'top' }}>
                    {stepNum}
                  </td>
                  <td style={{ padding: '8px 10px', verticalAlign: 'top' }}>
                    <span
                      className="sp-mono"
                      style={{
                        display: 'inline-block',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        background: step.actor === 'T1' ? 'var(--sp-accent-soft)' : 'var(--sp-surface-subtle)',
                        color: step.actor === 'T1' ? 'var(--sp-accent)' : 'var(--sp-ink)',
                        border: '1px solid var(--sp-border-strong)',
                      }}
                    >
                      {step.actor}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', verticalAlign: 'top', color: 'var(--sp-ink)' }}>
                    <code className="sp-mono" style={{ fontSize: '0.76rem', overflowWrap: 'anywhere' }}>
                      {visible ? step.sql : 'Pending step…'}
                    </code>
                  </td>
                  <td style={{ padding: '8px 10px', verticalAlign: 'top', color: 'var(--sp-ink-secondary)' }}>
                    {visible ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                        <span>{step.result}</span>
                        {step.tag && <span style={tagStyle(step.tag)}>{step.tag.replace('_', ' ')}</span>}
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="sp-mono" style={{ padding: '8px 10px', verticalAlign: 'top', fontSize: '0.74rem', color: 'var(--sp-ink-secondary)' }}>
                    {visible ? step.dbState : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Live outcome banner */}
      <div
        role="status"
        aria-live="polite"
        data-sp-isolation-status
        style={{
          padding: '12px 14px',
          borderRadius: 'var(--sp-radius-sm)',
          border: `1px solid ${allRevealed ? colors.border : 'var(--sp-border-strong)'}`,
          background: allRevealed ? colors.bg : 'var(--sp-surface-subtle)',
          marginBottom: '12px',
          fontSize: '0.86rem',
          color: 'var(--sp-ink)',
          lineHeight: 1.5,
        }}
      >
        {allRevealed ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span
                className="sp-mono"
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: '4px',
                  border: `1px solid ${colors.border}`,
                  color: colors.badge,
                  background: 'var(--sp-surface)',
                }}
              >
                {colors.label}
              </span>
              <strong>{trace.headline}</strong>
            </div>
            <p style={{ margin: '0 0 6px', color: 'var(--sp-ink-secondary)' }}>{trace.explanation}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', fontSize: '0.8rem' }}>
              <span>
                <strong style={{ color: 'var(--sp-ink)' }}>Final DB:</strong>{' '}
                <span className="sp-mono">{trace.finalDb}</span>
              </span>
              <span>
                <strong style={{ color: 'var(--sp-ink)' }}>Invariant:</strong> {trace.invariantStatus}
              </span>
            </div>
          </>
        ) : (
          <div>
            <strong>In progress (step {clampedStep} of {totalSteps}):</strong>{' '}
            <span className="sp-mono">{trace.steps[clampedStep - 1].actor}</span> executed{' '}
            <span>{trace.steps[clampedStep - 1].result}</span>. Advance to step {totalSteps} to inspect the final DB state and invariant verdict.
          </div>
        )}
      </div>

      {/* Engine divergence matrix note for the chosen level */}
      <div
        className="sp-isolation-engine-notes"
        data-sp-engine-notes
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '8px',
          paddingTop: '10px',
          borderTop: '1px solid var(--sp-border)',
          fontSize: '0.78rem',
          color: 'var(--sp-ink-secondary)',
          lineHeight: 1.45,
        }}
      >
        <div>
          <strong style={{ display: 'block', color: 'var(--sp-ink)' }}>ANSI SQL-92 vs theory</strong>
          {level.ansiNote}
        </div>
        <div>
          <strong style={{ display: 'block', color: 'var(--sp-ink)' }}>PostgreSQL</strong>
          {level.pgNote}
        </div>
        <div>
          <strong style={{ display: 'block', color: 'var(--sp-ink)' }}>MySQL InnoDB</strong>
          {level.innodbNote}
        </div>
        <div>
          <strong style={{ display: 'block', color: 'var(--sp-ink)' }}>SQL Server / Oracle</strong>
          {level.otherNote}
        </div>
      </div>

      <p style={{ margin: '10px 0 0', fontSize: '0.75rem', color: 'var(--sp-ink-muted)', lineHeight: 1.45 }}>
        <strong>Scenario note:</strong> {trace.engineNote} This simulator models deterministic two-transaction schedules offline with zero network calls; real latency, lock wait queues, and SSI false-positive abort rates depend on contention, indexing, and active snapshot age.
      </p>
    </section>
  );
}
