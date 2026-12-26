import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f4-3-change-data-capture';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f4.3: change data capture', () => {
  test('SEO metadata, pagefind indexing, zero draft badge, and required sections', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('main[data-pagefind-body]')).toBeAttached();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Planning status|Draft status/i)).toHaveCount(0);

    for (const heading of [
      'Core argument',
      'Situation, constraints, and metrics',
      'Three foundations',
      'Initial and incremental snapshots',
      'Deletes, tombstones, and log compaction',
      'Schema evolution and DDL hazards',
      'Consumer idempotency and ordering',
      'Interactive lab: CDC WAL Slot & Snapshot Simulator',
      'Candidate options and trade-offs',
      'Decision matrix and Northloom recommendation',
      'Failure modes, rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('interactive lab simulates WAL slot math, invalidation, disk-full, faults, and capture patterns', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-cdc-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-cdc-lab]');

    // Default state: CDC + Outbox, consumer paused 2 hr, 250 MB/min, 20 GB cap -> 30.0 GB -> slot invalidated
    await expect(lab).toHaveAttribute('data-sp-pattern', 'cdc-outbox');
    await expect(lab).toHaveAttribute('data-sp-fault', 'consumer-paused-2h');
    await expect(lab).toHaveAttribute('data-sp-slot-invalidated', 'true');
    await expect(lab).toHaveAttribute('data-sp-disk-full', 'false');
    await expect(lab).toHaveAttribute('data-sp-wal-gb', '30.0');
    await expect(lab.locator('[data-sp-metric="wal-retained"]')).toContainText('30.0 GB');
    await expect(lab.locator('[data-sp-metric="slot-status"]')).toContainText('Slot invalidated');
    await expect(lab.locator('[data-sp-metric="search-consistency"]')).toContainText('Resync required');

    // Raise cap to 50 GB -> 30.0 GB stays active/resumable
    await lab.getByRole('button', { name: '50 GB' }).click();
    await expect(lab).toHaveAttribute('data-sp-slot-invalidated', 'false');
    await expect(lab).toHaveAttribute('data-sp-disk-full', 'false');
    await expect(lab.locator('[data-sp-metric="slot-status"]')).toContainText('Active / Retained');
    await expect(lab.locator('[data-sp-metric="search-consistency"]')).toContainText('Consistent after catch-up');

    // Set cap to Unlimited (-1) and WAL rate to 400 MB/min -> 48.0 GB hits 40 GB headroom -> disk full
    await lab.getByRole('button', { name: 'Unlimited (-1)' }).click();
    const walInput = lab.getByLabel('Cluster WAL rate');
    await walInput.fill('');
    await walInput.fill('400');
    await expect(lab).toHaveAttribute('data-sp-wal-gb', '48.0');
    await expect(lab).toHaveAttribute('data-sp-disk-full', 'true');
    await expect(lab.locator('[data-sp-metric="slot-status"]')).toContainText('Disk full');

    // TOAST fault under CDC + Outbox warns on raw CDC while noting outbox safety
    await lab.getByRole('radio', { name: /UPDATE on TOASTed description/i }).check();
    await expect(lab.locator('[data-sp-metric="search-consistency"]')).toContainText('Corrupted (raw CDC)');
    await expect(lab.locator('[data-sp-metric="domain-intent"]')).toContainText('Yes');

    // DDL column rename fault under CDC + Outbox
    await lab.getByRole('radio', { name: /DDL column rename/i }).check();
    await expect(lab.locator('[data-sp-metric="search-consistency"]')).toContainText('Stalled (raw schema break)');

    // Crash between DB write & broker publish: CDC + Outbox stays consistent, Dual Write drifts
    await lab.getByRole('radio', { name: /Crash between DB write/i }).check();
    await expect(lab.locator('[data-sp-metric="search-consistency"]')).toContainText('Consistent (recovered from WAL)');
    await lab.getByRole('radio', { name: /Dual Write/i }).check();
    await expect(lab.locator('[data-sp-metric="search-consistency"]')).toContainText('Drifted (missing event)');
    await expect(lab.locator('[data-sp-metric="domain-intent"]')).toContainText('Partial');
    await expect(lab.locator('[data-sp-metric="wal-retained"]')).toContainText('0.0 GB');

    // Polling pattern has no replication slot and loses domain intent
    await lab.getByRole('radio', { name: /Polling/i }).check();
    await expect(lab.locator('[data-sp-metric="slot-status"]')).toContainText('Not applicable');
    await expect(lab.locator('[data-sp-metric="domain-intent"]')).toContainText('No — raw row state only');

    // Snapshot toggle updates mode attribute
    await lab.getByRole('button', { name: 'Initial snapshot' }).click();
    await expect(lab).toHaveAttribute('data-sp-snapshot-mode', 'initial-locked');
  });
});
