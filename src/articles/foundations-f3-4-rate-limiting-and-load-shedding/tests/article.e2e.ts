import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f3-4-rate-limiting-and-load-shedding';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f3.4: rate limiting and load shedding', () => {
  test('SEO metadata, Pagefind body, zero draft badge, and required headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('main[data-pagefind-body]')).toBeVisible();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Planning status|Draft status/i)).toHaveCount(0);

    for (const heading of [
      'Decision brief',
      'The five rate limiting algorithms',
      'Interactive lab: Algorithm Burst Simulator',
      'Distributed vs local rate limiting',
      'Load shedding vs rate limiting',
      'Response semantics and HTTP headers',
      'Multi-layer placement and real-world patterns',
      'Northloom decision matrix',
      'Failure modes, rollout, and day-2 observability',
      'Glossary',
      'References (as of 2026-12-22)',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('Algorithm Burst Simulator compares four algorithms and exposes exact 2.00x Fixed Window boundary exploit', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-ratelimit-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-ratelimit-lab]');

    // Default: Boundary Spike 2x, limit=12, burst=12, window=60s (24 incoming requests)
    await expect(lab).toHaveAttribute('data-sp-pattern', 'boundary-spike');
    await expect(lab.locator('[data-sp-metric="total-incoming"]')).toHaveText('24');

    // Exact boundary-burst ratios across the 4 algorithms
    await expect(lab.locator('[data-sp-metric="boundary-ratio-fixed-window"]')).toHaveText('2.00×');
    await expect(lab.locator('[data-sp-metric="allowed-fixed-window"]')).toHaveText('24');
    await expect(lab.locator('[data-sp-metric="rejected-fixed-window"]')).toHaveText('0');

    await expect(lab.locator('[data-sp-metric="boundary-ratio-token-bucket"]')).toHaveText('1.25×');
    await expect(lab.locator('[data-sp-metric="allowed-token-bucket"]')).toHaveText('15');
    await expect(lab.locator('[data-sp-metric="rejected-token-bucket"]')).toHaveText('9');

    await expect(lab.locator('[data-sp-metric="boundary-ratio-sliding-window"]')).toHaveText('1.08×');
    await expect(lab.locator('[data-sp-metric="allowed-sliding-window"]')).toHaveText('13');
    await expect(lab.locator('[data-sp-metric="rejected-sliding-window"]')).toHaveText('11');

    await expect(lab.locator('[data-sp-metric="boundary-ratio-leaky-bucket"]')).toHaveText('1.00×');
    await expect(lab.locator('[data-sp-metric="allowed-leaky-bucket"]')).toHaveText('14');
    await expect(lab.locator('[data-sp-metric="rejected-leaky-bucket"]')).toHaveText('9');
    await expect(lab.locator('[data-sp-algo="fixed-window"]')).toHaveAttribute('data-sp-exploit', 'true');

    // Switch traffic pattern to Steady -> all ratios drop to <= 1.00x
    await lab.locator('[data-sp-pattern-btn="steady"]').click();
    await expect(lab).toHaveAttribute('data-sp-pattern', 'steady');
    await expect(lab.locator('[data-sp-metric="boundary-ratio-fixed-window"]')).toHaveText('1.00×');
    await expect(lab.locator('[data-sp-metric="boundary-ratio-sliding-window"]')).toHaveText('1.00×');
    await expect(lab.locator('[data-sp-algo="fixed-window"]')).toHaveAttribute('data-sp-exploit', 'false');

    // Switch to Sustained Flood -> rejects roughly half across all algorithms
    await lab.locator('[data-sp-pattern-btn="sustained-flood"]').click();
    await expect(lab).toHaveAttribute('data-sp-pattern', 'sustained-flood');
    await expect(lab.locator('[data-sp-metric="total-incoming"]')).toHaveText('48');
    await expect(lab.locator('[data-sp-metric="allowed-fixed-window"]')).toHaveText('24');
    await expect(lab.locator('[data-sp-metric="rejected-fixed-window"]')).toHaveText('24');

    // Switch to Bursty Checkout and test numeric draft clamping on blur
    await lab.locator('[data-sp-pattern-btn="bursty-checkout"]').click();
    await expect(lab).toHaveAttribute('data-sp-pattern', 'bursty-checkout');

    const limitInput = lab.getByLabel('Window limit numeric value');
    await limitInput.fill('999');
    await limitInput.blur();
    await expect(lab).toHaveAttribute('data-sp-limit', '60');
    await expect(limitInput).toHaveValue('60');

    // Reset restores defaults
    await lab.getByRole('button', { name: 'Reset defaults' }).click();
    await expect(lab).toHaveAttribute('data-sp-pattern', 'boundary-spike');
    await expect(lab).toHaveAttribute('data-sp-limit', '12');
    await expect(lab.locator('[data-sp-metric="boundary-ratio-fixed-window"]')).toHaveText('2.00×');

    // Scrollable trace table has keyboard focusability and region role
    const tableRegion = lab.locator('[role="region"]');
    await expect(tableRegion).toHaveAttribute('tabindex', '0');
  });
});
