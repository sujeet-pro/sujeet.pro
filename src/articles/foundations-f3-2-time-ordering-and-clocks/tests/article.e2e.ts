import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f3-2-time-ordering-and-clocks';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f3.2: time, ordering, and clocks', () => {
  test('SEO metadata, pagefind indexing, no draft badge, and required sections', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('main[data-pagefind-body]')).toBeAttached();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Planning status|Draft status/i)).toHaveCount(0);

    for (const heading of [
      'Core argument',
      'Physical clocks and synchronization',
      'Why wall clocks cannot order events across nodes',
      'Happens-before (→), concurrency (‖), and logical clocks',
      'Interactive lab: Lamport vs Vector vs Physical Clock Simulator',
      'Hybrid Logical Clocks (HLC) and TrueTime',
      'Broadcast ordering hierarchy',
      'Fencing tokens and lease-expiry hazards',
      'Time-sortable IDs: UUIDv7 (RFC 9562) vs Snowflake vs sequences',
      'Northloom decision frame (per-minute arithmetic)',
      'Failure modes, rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('interactive ClockLab skew slider, presets, step controls, and causal/concurrency panels', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-clock-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-clock-lab]');

    // Scrollable regions are keyboard-focusable
    const tableRegion = lab.getByRole('region', {
      name: /Event trace comparing true time, physical timestamp, Lamport clock, and vector clock/i,
    });
    await expect(tableRegion).toHaveAttribute('tabindex', '0');

    // Default state: Node B skew = -150 ms, full trace visible, inversion present
    await expect(lab).toHaveAttribute('data-sp-skew-b', '-150');
    await expect(lab).toHaveAttribute('data-sp-step', '8');
    await expect(lab.locator('[data-sp-skew-display]')).toContainText('−150 ms');
    await expect(lab.locator('[data-sp-metric="physical-verdict"]')).toContainText('Causal inversion');
    await expect(lab.locator('[data-sp-cell="physical-b1"]')).toContainText('30 ms');
    await expect(lab.locator('[data-sp-cell="lamport-b1"]')).toContainText('3');
    await expect(lab.locator('[data-sp-cell="vector-b1"]')).toContainText('[2, 1, 0]');
    await expect(lab.locator('[data-sp-inversions-panel]')).toContainText('a2 → b1');
    await expect(lab.locator('[data-sp-concurrent-panel]')).toContainText('b2 ‖ a3');
    await expect(lab.locator('[data-sp-concurrent-panel]')).toContainText('L(c1)=1 < L(a2)=2');

    // Set skew to 0 ms via preset -> zero causal inversions
    await lab.getByRole('button', { name: '0 ms', exact: true }).click();
    await expect(lab).toHaveAttribute('data-sp-skew-b', '0');
    await expect(lab).toHaveAttribute('data-sp-inversions', '0');
    await expect(lab.locator('[data-sp-metric="physical-verdict"]')).toContainText('Order intact');
    await expect(lab.locator('[data-sp-cell="physical-b1"]')).toContainText('180 ms');

    // Move range slider to +450 ms -> positive skew inverts b2 -> c2
    const slider = lab.getByRole('slider', { name: /Node B clock skew in milliseconds/i });
    await slider.fill('450');
    await expect(lab).toHaveAttribute('data-sp-skew-b', '450');
    await expect(lab.locator('[data-sp-metric="physical-verdict"]')).toContainText('Causal inversion');
    await expect(lab.locator('[data-sp-cell="physical-b2"]')).toContainText('680 ms');
    await expect(lab.locator('[data-sp-inversions-panel]')).toContainText('b2 → c2');

    // Verify Reset and step navigation
    await lab.getByRole('button', { name: 'Reset' }).click();
    await expect(lab).toHaveAttribute('data-sp-skew-b', '-150');
    await expect(lab).toHaveAttribute('data-sp-step', '1');
    await expect(lab.locator('[data-sp-step-status]')).toContainText('Step 1 of 8');

    await lab.getByRole('button', { name: 'Next step' }).click();
    await expect(lab).toHaveAttribute('data-sp-step', '2');
    await lab.getByRole('button', { name: 'Run all' }).click();
    await expect(lab).toHaveAttribute('data-sp-step', '8');
  });
});
