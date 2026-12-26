import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f2-2-indexing-and-query-optimization';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f2.2: indexing and query optimization', () => {
  test('publishes valid SEO metadata, Pagefind body, and core sections without draft banner', async ({ page }) => {
    await page.goto(URL_PATH);

    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.locator('main[data-pagefind-body]')).toHaveCount(1);
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.locator('.sp-article-body')).not.toContainText('Planning status:');
    await expect(page.locator('.sp-article-body')).not.toContainText('Draft status:');

    const expectedHeadings = [
      'Decision brief',
      'Mental model',
      'Physical index architecture: B+tree, heap, and clustered layouts',
      'Composite indexes: leftmost prefix, ESR ordering, and skip scan',
      'Covering indexes, visibility map, partial, and expression indexes',
      'Specialized index types',
      'Interactive composite index and query plan explorer',
      'Planner cost model, selectivity, and statistics',
      'Reading EXPLAIN (ANALYZE, BUFFERS)',
      'Join strategies',
      'Write amplification, HOT updates, and bloat',
      'Non-blocking builds and pagination',
      'Northloom catalog and order query decisions',
      'Failure modes and sargable rewrites',
      'Rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ];
    for (const heading of expectedHeadings) {
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
  });

  test('interactive Composite Index & Query Plan Explorer responds to order, covering, VM, non-sargable, and pagination controls', async ({ page }) => {
    await page.goto(URL_PATH);

    const lab = page.locator('[data-sp-index-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-index-lab]');

    await expect(lab).toContainText('Conceptual planner model (not a live PG optimizer)');
    const summary = lab.locator('[data-sp-index-summary]');
    await expect(summary).toHaveAttribute('aria-live', 'polite');

    // Default: Tenant recent open orders + (tenant_id, status, created_at), INCLUDE off
    await expect(lab).toHaveAttribute('data-sp-query-preset', 'tenant-open-orders');
    await expect(lab).toHaveAttribute('data-sp-index-order', 'tenant-status-created');
    await expect(lab).toHaveAttribute('data-sp-ios-eligible', 'false');
    await expect(lab.locator('[data-sp-col-role="tenant_id"]')).toHaveAttribute('data-sp-role', 'seek');
    await expect(lab.locator('[data-sp-col-role="status"]')).toHaveAttribute('data-sp-role', 'seek');
    await expect(lab.locator('[data-sp-col-role="created_at"]')).toHaveAttribute('data-sp-role', 'sort');
    await expect(lab.locator('[data-sp-ios-status]')).toContainText('Ineligible (Heap fetch required)');

    // Toggle INCLUDE (total_cents) ON -> Index-Only Scan eligible with Visibility Map note
    const includeToggle = lab.locator('[data-sp-include-covering]');
    await includeToggle.check();
    await expect(lab).toHaveAttribute('data-sp-ios-eligible', 'true');
    await expect(lab.locator('[data-sp-ios-status]')).toContainText('Eligible (Index-Only Scan)');
    await expect(lab.locator('[data-sp-ios-status]')).toContainText('99% all-visible');

    // Switch Visibility Map health to hot churn
    await lab.locator('[data-sp-vm-btn="churn"]').click();
    await expect(lab.locator('[data-sp-ios-status]')).toContainText('55% all-visible');

    // Switch index order to (status, created_at, tenant_id) -> tenant_id becomes residual filter
    await lab.getByRole('radio', { name: /\(status, created_at, tenant_id\)/ }).check();
    await expect(lab).toHaveAttribute('data-sp-index-order', 'status-created-tenant');
    await expect(lab.locator('[data-sp-col-role="tenant_id"]')).toHaveAttribute('data-sp-role', 'filter');

    // Switch query preset to Tenant range + sort and index to (tenant_id, created_at, status)
    await lab.locator('[data-sp-query-btn="tenant-range-sort"]').click();
    await lab.getByRole('radio', { name: /\(tenant_id, created_at, status\)/ }).check();
    await expect(lab.locator('[data-sp-col-role="created_at"]')).toHaveAttribute('data-sp-role', 'range-sort');
    await expect(lab.locator('[data-sp-col-role="status"]')).toHaveAttribute('data-sp-role', 'unusable');

    // Non-sargable preset shows warning and marks index unusable
    await lab.locator('[data-sp-query-btn="non-sargable"]').click();
    await expect(lab.locator('[data-sp-nonsargable-warning]')).toBeVisible();
    await expect(lab.locator('[data-sp-nonsargable-warning]')).toContainText('LOWER(customer_email)');
    await expect(lab.locator('[data-sp-nonsargable-warning]')).toContainText('pg_trgm');
    await expect(lab).toHaveAttribute('data-sp-ios-eligible', 'false');

    // Keyset vs OFFSET comparison updates on page depth change
    await lab.locator('[data-sp-page-depth="1000"]').click();
    const pagination = lab.locator('[data-sp-pagination-compare]');
    await expect(pagination).toContainText('20,000 rows scanned');
    await expect(pagination).toContainText('19,980 discarded');
    await expect(pagination).toContainText('20 rows scanned');
    await expect(pagination).toContainText('1000× less work');
  });
});
