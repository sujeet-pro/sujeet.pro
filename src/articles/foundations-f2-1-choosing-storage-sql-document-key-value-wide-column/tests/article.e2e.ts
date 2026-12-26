import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f2-1-choosing-storage-sql-document-key-value-wide-column';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f2.1: choosing storage', () => {
  test('publishes valid SEO metadata, Pagefind body, and core sections without draft banner', async ({ page }) => {
    await page.goto(URL_PATH);

    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.locator('main[data-pagefind-body]')).toHaveCount(1);
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.locator('.sp-article-body')).not.toContainText('Draft status:');

    const expectedHeadings = [
      'Decision brief',
      'Workload-first mental model',
      'Northloom design frame and traffic arithmetic',
      'Storage paradigms in depth',
      'Storage-engine mechanics: B-tree vs LSM-tree',
      'Common misconceptions',
      'Interactive workload storage picker',
      'Decision matrix and Northloom workload mapping',
      'Real-world tradeoff patterns',
      'Anti-patterns and migration triggers',
      'Rollout, dual-write, and cutover',
      'Day-2 operations',
      'Glossary',
      'References',
    ];
    for (const heading of expectedHeadings) {
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
  });

  test('interactive Workload Storage Picker updates scores, preset context, and constraints', async ({ page }) => {
    await page.goto(URL_PATH);

    const lab = page.locator('[data-sp-storage-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-storage-lab]');

    const status = lab.locator('[data-sp-storage-summary]');
    await expect(status).toHaveAttribute('aria-live', 'polite');

    // Default preset: Product Catalog -> SQL top fit
    await expect(lab.locator('[data-sp-preset="product-catalog"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(lab).toHaveAttribute('data-sp-top-engine', 'sql');
    await expect(status).toContainText('Top fit: SQL (Relational)');

    // Clickstream preset -> Wide-Column top fit
    await lab.locator('[data-sp-preset="clickstream"]').click();
    await expect(lab.locator('[data-sp-preset="clickstream"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(lab).toHaveAttribute('data-sp-top-engine', 'wide-column');
    await expect(status).toContainText('Top fit: Wide-Column');
    await expect(lab.locator('[data-sp-preset-context]')).toContainText('Append-heavy storefront events');

    // Session Store preset -> Key-Value top fit
    await lab.locator('[data-sp-preset="session-store"]').click();
    await expect(lab).toHaveAttribute('data-sp-top-engine', 'kv');
    await expect(status).toContainText('Top fit: Key-Value');

    // Manual constraint toggle clears active preset and shifts recommendation to Document
    await lab.getByRole('radio', { name: /Aggregate document fetch/ }).check();
    await lab.getByRole('radio', { name: /Single aggregate \/ partition/ }).check();
    await lab.getByRole('radio', { name: /Evolving \/ nested optional/ }).check();
    await lab.getByRole('radio', { name: /Low \/ moderate writes/ }).check();
    await expect(lab).toHaveAttribute('data-sp-top-engine', 'document');
    await expect(status).toContainText('Top fit: Document');
    await expect(lab.locator('[data-sp-preset-context]')).toHaveCount(0);

    // Native radio keyboard navigation works without custom keydown listener
    const sqlRadio = lab.getByRole('radio', { name: /Ad-hoc joins & filters/ });
    await sqlRadio.focus();
    await sqlRadio.check();
    await page.keyboard.press('ArrowDown');
    await expect(lab.getByRole('radio', { name: /Aggregate document fetch/ })).toBeChecked();
  });
});
