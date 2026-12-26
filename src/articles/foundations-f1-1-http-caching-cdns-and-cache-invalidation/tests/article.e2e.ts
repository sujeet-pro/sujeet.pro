import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f1-1-http-caching-cdns-and-cache-invalidation';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations F1.1: HTTP caching, CDNs, and cache invalidation', () => {
  test('SEO metadata, Pagefind indexing marker, and core headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.locator('[data-pagefind-body]')).toBeVisible();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Draft status:/i)).toHaveCount(0);

    for (const heading of [
      'Decision brief and mental model',
      'Request routing, PoP internals, and transport',
      'HTTP caching semantics',
      'Cache keys, privacy, and content variation',
      'Interactive lab: cache-key safety, freshness, and purge trace',
      'Cache invalidation and the purge plane',
      'Tiered caching, origin shielding, and stampede prevention',
      'Security hazards: cache poisoning, CPDoS, and web cache deception',
      'Day-2 observability, failure modes, and alerts',
      'Glossary',
    ]) {
      await expect(page.getByRole('heading', { name: new RegExp(heading, 'i') }).first()).toBeVisible();
    }
  });

  test('CacheKeyLab: cache-key safety, privacy leak detection, and query normalization', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-cache-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-cache-lab]');

    const summary = lab.locator('[data-sp-cache-summary]');
    await expect(summary).toContainText('unsafe reuses: 0');
    await expect(summary).toContainText('distinct cache entries: 3');
    await expect(lab.locator('[data-sp-cache-request]')).toHaveCount(10);
    await expect(lab.locator('[data-sp-cache-unsafe="true"]')).toHaveCount(0);

    // Disable Vary: Accept-Language via keyboard Space toggle
    const langCheckbox = lab.getByRole('checkbox', { name: /Accept-Language/i });
    await langCheckbox.focus();
    await page.keyboard.press('Space');
    await expect(langCheckbox).not.toBeChecked();
    await expect(summary).toContainText('unsafe reuses: 2');
    await expect(lab.locator('[data-sp-cache-request="3"]')).toHaveAttribute('data-sp-cache-unsafe', 'true');

    // Preset: leak private account responses into shared cache
    await lab.getByRole('button', { name: 'Preset: Leak private' }).click();
    await expect(lab.locator('[data-sp-cache-request="7"]')).toHaveAttribute('data-sp-cache-unsafe', 'true');
    await expect(lab.locator('[data-sp-cache-request="8"]')).toHaveAttribute('data-sp-cache-unsafe', 'true');

    // Preset: keep utm_* params fragments cache entries
    await lab.getByRole('button', { name: 'Preset: Keep utm_*' }).click();
    await expect(summary).toContainText('unsafe reuses: 0');
    await expect(summary).toContainText('distinct cache entries: 5');

    // Safe default restores zero unsafe reuses and 3 entries
    await lab.getByRole('button', { name: 'Preset: Safe default' }).click();
    await expect(summary).toContainText('unsafe reuses: 0');
    await expect(summary).toContainText('distinct cache entries: 3');
  });

  test('CacheKeyLab: keyboard tab switch to Freshness & Purge Trace, SWR, SIE, and hard purge', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-cache-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-cache-lab]');

    const keyTab = lab.getByRole('tab', { name: /Cache-Key & Privacy Simulator/i });
    const freshTab = lab.getByRole('tab', { name: /Freshness & Purge Trace/i });
    await keyTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(freshTab).toHaveAttribute('aria-selected', 'true');
    await expect(freshTab).toBeFocused();

    const freshSummary = lab.locator('[data-sp-freshness-summary]');
    await expect(freshSummary).toContainText('Fresh (v1)');

    // Publish origin v2, soft purge, then GET inside SWR window -> stale v1 served with async fill to v2
    await lab.getByRole('button', { name: 'Publish origin v2' }).click();
    await lab.getByRole('button', { name: 'Soft purge' }).click();
    await expect(freshSummary).toContainText('Stale');
    await lab.getByRole('button', { name: 'Advance +30s & GET' }).click();
    await expect(lab.locator('[data-sp-trace-row]').first()).toContainText('UPDATING');
    await expect(freshSummary).toContainText('Fresh (v2)');

    // Toggle origin outage, hard purge -> evicted -> next GET returns 503
    await lab.getByRole('checkbox', { name: /Simulate origin outage/i }).check();
    await lab.getByRole('button', { name: 'Hard purge' }).click();
    await expect(freshSummary).toContainText('Evicted (empty)');
    await lab.getByRole('button', { name: 'Advance +30s & GET' }).click();
    await expect(lab.locator('[data-sp-trace-row]').first()).toContainText('503 Service Unavailable');

    // Reset restores initial state
    await lab.getByRole('button', { name: 'Reset trace' }).click();
    await expect(freshSummary).toContainText('t=0s');
    await expect(freshSummary).toContainText('Fresh (v1)');
  });
});
