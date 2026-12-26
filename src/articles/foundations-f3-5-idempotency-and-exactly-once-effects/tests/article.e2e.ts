import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f3-5-idempotency-and-exactly-once-effects';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f3.5: idempotency and exactly-once effects', () => {
  test('SEO metadata, pagefind indexing, and required sections', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('[data-pagefind-body]').first()).toBeAttached();
    await expect(page.getByText(/Planning status|Draft status/i)).toHaveCount(0);

    for (const heading of [
      'Core argument',
      'Situation, constraints, and metrics',
      'Three foundations',
      'Interactive lab: Retry & Side-Effect Simulator',
      'Candidate options and trade-offs',
      'Decision matrix and Northloom recommendation',
      'Phased delivery, scale breakpoints, and ownership',
      'Failure modes, rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('interactive lab switches strategies, faults, steps, and verdicts deterministically', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-idempotency-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-idempotency-lab]');

    await expect(lab).toHaveAttribute('data-sp-strategy', 'atomic-key');
    await expect(lab).toHaveAttribute('data-sp-fault', 'drop-after-commit');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'in-progress');
    await expect(lab.locator('[data-sp-metric="verdict"]')).toContainText('In progress');

    await lab.getByRole('button', { name: 'Run all' }).click();
    await expect(lab).toHaveAttribute('data-sp-verdict', 'Safe');
    await expect(lab.locator('[data-sp-metric="db-rows"]')).toContainText('1');
    await expect(lab.locator('[data-sp-metric="external-charges"]')).toContainText('1');
    await expect(lab.locator('[data-sp-metric="verdict"]')).toContainText('Safe');

    // Payload mismatch under atomic key returns Conflict 409
    await lab.getByRole('radio', { name: /Same key, modified payload/i }).check();
    await lab.getByRole('button', { name: 'Run all' }).click();
    await expect(lab.locator('[data-sp-metric="verdict"]')).toContainText('Conflict 409');

    // Concurrent dup under naive check-then-insert triggers Race condition + 2 charges
    await lab.getByRole('radio', { name: /Naive check-then-insert/i }).check();
    await lab.getByRole('radio', { name: /Duplicate concurrent request/i }).check();
    await lab.getByRole('button', { name: 'Run all' }).click();
    await expect(lab.locator('[data-sp-metric="verdict"]')).toContainText('Race condition');
    await expect(lab.locator('[data-sp-metric="external-charges"]')).toContainText('2');

    // Network drop under No idempotency triggers Duplicate charge + 2 DB rows & 2 charges
    await lab.getByRole('radio', { name: /No idempotency/i }).check();
    await lab.getByRole('radio', { name: /Network drop after commit/i }).check();
    await lab.getByRole('button', { name: 'Run all' }).click();
    await expect(lab.locator('[data-sp-metric="verdict"]')).toContainText('Duplicate charge');
    await expect(lab.locator('[data-sp-metric="db-rows"]')).toContainText('2');
    await expect(lab.locator('[data-sp-metric="external-charges"]')).toContainText('2');

    // Reset + single-step forward + keyboard radio roving
    await lab.getByRole('button', { name: 'Reset' }).click();
    await expect(lab.locator('[data-sp-step-status]')).toContainText('Step 1 of');
    await lab.getByRole('button', { name: 'Next step' }).click();
    await expect(lab.locator('[data-sp-step-status]')).toContainText('Step 2 of');

    const noIdemRadio = lab.getByRole('radio', { name: /No idempotency/i });
    await noIdemRadio.focus();
    await page.keyboard.press('ArrowDown');
    await expect(lab).toHaveAttribute('data-sp-strategy', 'check-then-insert');
  });
});
