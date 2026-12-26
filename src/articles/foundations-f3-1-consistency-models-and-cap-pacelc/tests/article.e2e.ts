import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f3-1-consistency-models-and-cap-pacelc';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f3.1: consistency models and cap, pacelc', () => {
  test('SEO metadata, pagefind indexing, no draft badge, and core headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('main[data-pagefind-body]')).toBeVisible();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Planning status|Draft status/i)).toHaveCount(0);

    for (const heading of [
      'Core argument',
      'Situation, constraints, and metrics',
      /CAP .C. vs ACID .C./,
      'The CAP theorem and common misunderstandings',
      'PACELC: the latency trade-off on every request',
      'The consistency spectrum',
      'Interactive lab: Consistency Model & Partition Explorer',
      'Real-world system matrix',
      'Replication mechanics and quorum math',
      'Operation-level consistency choice for Northloom',
      'Failure modes, rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('interactive lab evaluates execution traces and PACELC partition transitions', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-consistency-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-consistency-lab]');

    // Scrollable regions are keyboard-focusable landmarks.
    await expect(lab.locator('[role="region"][tabindex="0"]').first()).toBeVisible();

    // Default trace: stale-after-return
    await expect(lab).toHaveAttribute('data-sp-trace', 'stale-after-return');
    await expect(lab.locator('[data-sp-model-row="linearizable"]')).toContainText('Forbidden');
    await expect(lab.locator('[data-sp-model-row="sequential"]')).toContainText('Allowed');
    await expect(lab.locator('[data-sp-model-row="causal"]')).toContainText('Allowed');
    await expect(lab.locator('[data-sp-model-row="read-your-writes"]')).toContainText('Allowed');
    await expect(lab.locator('[data-sp-model-row="eventual"]')).toContainText('Allowed');

    // Switch trace to causal-reply-inversion: Linearizable, Sequential, Causal forbidden; RYW & Eventual allowed
    await lab.getByRole('radio', { name: /Causal reply inversion/i }).check();
    await expect(lab).toHaveAttribute('data-sp-trace', 'causal-reply-inversion');
    await expect(lab.locator('[data-sp-model-row="linearizable"]')).toContainText('Forbidden');
    await expect(lab.locator('[data-sp-model-row="sequential"]')).toContainText('Forbidden');
    await expect(lab.locator('[data-sp-model-row="causal"]')).toContainText('Forbidden');
    await expect(lab.locator('[data-sp-model-row="read-your-writes"]')).toContainText('Allowed');
    await expect(lab.locator('[data-sp-model-row="eventual"]')).toContainText('Allowed');

    // Switch trace to lost-own-write: RYW forbidden, Eventual allowed
    await lab.getByRole('radio', { name: /Lost own write/i }).check();
    await expect(lab).toHaveAttribute('data-sp-trace', 'lost-own-write');
    await expect(lab.locator('[data-sp-model-row="read-your-writes"]')).toContainText('Forbidden');
    await expect(lab.locator('[data-sp-model-row="eventual"]')).toContainText('Allowed');

    // Switch trace to concurrent-diverge: Sequential forbidden, Causal & Eventual allowed
    await lab.getByRole('radio', { name: /Concurrent write divergence/i }).check();
    await expect(lab).toHaveAttribute('data-sp-trace', 'concurrent-diverge');
    await expect(lab.locator('[data-sp-model-row="sequential"]')).toContainText('Forbidden');
    await expect(lab.locator('[data-sp-model-row="causal"]')).toContainText('Allowed');
    await expect(lab.locator('[data-sp-model-row="eventual"]')).toContainText('Allowed');

    // PACELC explorer: default PC/EC healthy -> toggle partition active
    await expect(lab).toHaveAttribute('data-sp-profile', 'pc-ec');
    await expect(lab).toHaveAttribute('data-sp-partition', 'false');
    await expect(lab.locator('[data-sp-pacelc-metric="branch"]')).toContainText('Else (E)');
    await expect(lab.locator('[data-sp-pacelc-metric="availability"]')).toContainText('All nodes');

    const partitionToggle = lab.getByRole('button', { name: /Network Partition/i });
    await partitionToggle.click();
    await expect(lab).toHaveAttribute('data-sp-partition', 'true');
    await expect(partitionToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(lab.locator('[data-sp-pacelc-metric="branch"]')).toContainText('Partition (P)');
    await expect(lab.locator('[data-sp-pacelc-metric="availability"]')).toContainText('Minority');
    await expect(lab.locator('[data-sp-pacelc-metric="stale-risk"]')).toContainText('None');

    // Switch to PA/EL under active partition: both sides available, high stale-read risk
    await lab.getByRole('radio', { name: /PA\/EL/i }).check();
    await expect(lab).toHaveAttribute('data-sp-profile', 'pa-el');
    await expect(lab.locator('[data-sp-pacelc-metric="availability"]')).toContainText('Both sides');
    await expect(lab.locator('[data-sp-pacelc-metric="stale-risk"]')).toContainText('High');

    // Switch to PC/EL under active partition vs healthy network
    await lab.getByRole('radio', { name: /PC\/EL/i }).check();
    await expect(lab).toHaveAttribute('data-sp-profile', 'pc-el');
    await expect(lab.locator('[data-sp-pacelc-metric="availability"]')).toContainText('Minority');

    await partitionToggle.click();
    await expect(lab).toHaveAttribute('data-sp-partition', 'false');
    await expect(lab.locator('[data-sp-pacelc-metric="branch"]')).toContainText('Else (E)');
    await expect(lab.locator('[data-sp-pacelc-metric="stale-risk"]')).toContainText('Bounded');
  });
});
