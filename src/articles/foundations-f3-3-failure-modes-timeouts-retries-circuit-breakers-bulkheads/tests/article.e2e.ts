import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f3-3-failure-modes-timeouts-retries-circuit-breakers-bulkheads';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f3.3: failure modes, timeouts, retries, circuit breakers, bulkheads', () => {
  test('SEO metadata, Pagefind body, zero draft badge, and required headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('main[data-pagefind-body]')).toBeVisible();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Planning status|Draft status/i)).toHaveCount(0);

    for (const heading of [
      'Core argument',
      'Situation, Northloom design frame, and arithmetic',
      'Cascading failures, gray failure, and metastability',
      'Timeouts and deadline propagation',
      'Retries, backoff, jitter, budgets, and hedging',
      'Circuit breakers and adaptive throttling',
      'Bulkheads and blast-radius isolation',
      'Graceful degradation and fallbacks',
      'Interactive lab: Retry Amplification & Circuit Breaker Simulator',
      'Composition order and Northloom hop decisions',
      'Failure modes, rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('Retry Storm Calculator computes exact (1+r)^h amplification, budget cap, and jitter spread', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-resilience-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-resilience-lab]');

    await expect(lab).toHaveAttribute('data-sp-active-tab', 'retry-storm');
    await expect(lab.locator('[data-sp-metric="worst-case-amp"]')).toHaveText('64×');
    await expect(lab.locator('[data-sp-metric="checkout-worst-load"]')).toHaveText('64,000 / min');
    await expect(lab.locator('[data-sp-metric="catalog-worst-load"]')).toHaveText('6,400,000 / min');

    // Enable 10% retry budget cap: (1/0.90)^3 = 1.3717× -> 1,372/min checkout
    await lab.getByLabel(/Enforce 10% retry budget cap/i).check();
    await expect(lab).toHaveAttribute('data-sp-budget', 'on');
    await expect(lab.locator('[data-sp-metric="worst-case-amp"]')).toHaveText('1.37×');
    await expect(lab.locator('[data-sp-metric="checkout-worst-load"]')).toHaveText('1,372 / min');

    // Disable budget, set hops=2, retries=2 -> (1+2)^2 = 9× -> 9,000/min checkout
    await lab.getByLabel(/Enforce 10% retry budget cap/i).uncheck();
    await lab.getByLabel('Service hops numeric value').fill('2');
    await lab.getByLabel('Retries per hop numeric value').fill('2');
    await expect(lab.locator('[data-sp-metric="worst-case-amp"]')).toHaveText('9×');
    await expect(lab.locator('[data-sp-metric="checkout-worst-load"]')).toHaveText('9,000 / min');

    // Jitter mode switches update attribute and reduce peak spike concentration
    await lab.getByRole('button', { name: 'Full', exact: true }).click();
    await expect(lab).toHaveAttribute('data-sp-jitter', 'full');
    await expect(lab).toContainText('Full jitter spreads 100 clients');

    await lab.getByRole('button', { name: 'Equal', exact: true }).click();
    await expect(lab).toHaveAttribute('data-sp-jitter', 'equal');
  });

  test('Circuit Breaker State Machine transitions CLOSED → OPEN → HALF_OPEN → CLOSED/OPEN with keyboard tabs', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-resilience-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-resilience-lab]');

    // Switch tabs with keyboard ArrowRight on role="tab"
    const retryTab = lab.getByRole('tab', { name: 'Retry Storm Calculator' });
    await retryTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(lab).toHaveAttribute('data-sp-active-tab', 'circuit-breaker');
    await expect(lab).toHaveAttribute('data-sp-cb-state', 'CLOSED');

    // Default thresholds: window=6, minCalls=4, fail>=50%, slow>=50%, cooldown=30s, halfOpenProbes=3
    // Send 2 successes and 2 errors -> 50% fail rate across 4 calls -> trips OPEN
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await lab.getByRole('button', { name: 'Send Error (503)' }).click();
    await expect(lab).toHaveAttribute('data-sp-cb-state', 'CLOSED');
    await lab.getByRole('button', { name: 'Send Error (503)' }).click();
    await expect(lab).toHaveAttribute('data-sp-cb-state', 'OPEN');

    // Calls while OPEN fast-fail without entering downstream
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await expect(lab.locator('[data-sp-metric="cb-fast-fail"]')).toHaveText('1');

    // Advance cooldown -> HALF_OPEN
    await lab.getByRole('button', { name: /Advance Cooldown/i }).click();
    await expect(lab).toHaveAttribute('data-sp-cb-state', 'HALF_OPEN');

    // 2 errors + 1 success in HALF_OPEN -> 67% fail -> re-opens to OPEN
    await lab.getByRole('button', { name: 'Send Error (503)' }).click();
    await lab.getByRole('button', { name: 'Send Error (503)' }).click();
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await expect(lab).toHaveAttribute('data-sp-cb-state', 'OPEN');

    // Advance cooldown again and pass all 3 probes -> CLOSED
    await lab.getByRole('button', { name: /Advance Cooldown/i }).click();
    await expect(lab).toHaveAttribute('data-sp-cb-state', 'HALF_OPEN');
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await expect(lab).toHaveAttribute('data-sp-cb-state', 'CLOSED');

    // Verify slow-call rate trips CLOSED -> OPEN (2 slow + 2 ok = 50% slow)
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await lab.getByRole('button', { name: 'Send Success (45 ms)' }).click();
    await lab.getByRole('button', { name: 'Send Slow Call (2,500 ms)' }).click();
    await lab.getByRole('button', { name: 'Send Slow Call (2,500 ms)' }).click();
    await expect(lab).toHaveAttribute('data-sp-cb-state', 'OPEN');
  });
});
