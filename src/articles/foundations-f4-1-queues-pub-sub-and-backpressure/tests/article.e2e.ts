import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f4-1-queues-pub-sub-and-backpressure';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f4.1: queues, pub/sub, and backpressure', () => {
  test('SEO metadata, pagefind indexing, and required sections', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('main[data-pagefind-body]').first()).toBeAttached();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Planning status|Draft status/i)).toHaveCount(0);

    for (const heading of [
      'Core argument',
      'Situation, Northloom design frame, and metrics',
      'Messaging models: queues, pub/sub, and durable logs',
      'Delivery guarantees and ordering levels',
      'Visibility timeout, ack/nack, poison pills, and DLQs',
      'Consumer-group rebalancing and lag',
      'Backpressure and flow control',
      'Interactive lab: Queue Depth, Age & Backpressure Simulator',
      'Broker comparison matrix and architecture notes',
      'Northloom decision matrix: order, email, analytics, and CDC',
      'Failure modes, rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('interactive lab models accumulation, drain, autoscale, poison pills, and visibility timeout risk', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-queue-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-queue-lab]');

    // Default state: bounded strategy, producer 1200/min vs 50*20=1000/min (+200/min accumulation)
    await expect(lab).toHaveAttribute('data-sp-strategy', 'bounded');
    await expect(lab).toHaveAttribute('data-sp-poison', 'false');
    await expect(lab).toHaveAttribute('data-sp-dup-risk', 'low');
    await expect(lab).toHaveAttribute('data-sp-net-rate', '200');
    await expect(lab.locator('[data-sp-metric="net-rate"]')).toContainText('+200 / min');
    await expect(lab.locator('[data-sp-metric="time-to-full"]')).toContainText('5.0 min to full');
    await expect(lab.locator('[data-sp-metric="oldest-age"]')).toContainText('60.0 s');
    await expect(lab.locator('[data-sp-metric="dup-risk"]')).toContainText('Low');
    await expect(lab.locator('[data-sp-status-line]')).toContainText('dropped 1,000');

    // Switch to unbounded: grows past cap to 2,000 with 0 dropped
    await lab.getByRole('radio', { name: /Unbounded buffer/i }).check();
    await expect(lab).toHaveAttribute('data-sp-strategy', 'unbounded');
    await expect(lab.locator('[data-sp-status-line]')).toContainText('min 10 depth 2,000');
    await expect(lab.locator('[data-sp-status-line]')).toContainText('dropped 0');

    // Switch to autoscale: doubles workers after hitting 50% cap (min 3 -> scaled min 4) and drains
    await lab.getByRole('radio', { name: /Autoscale trigger/i }).check();
    await expect(lab).toHaveAttribute('data-sp-strategy', 'autoscale');
    await expect(lab.locator('[data-sp-metric="time-to-full"]')).toContainText('Peak 600');
    await expect(lab.locator('[data-sp-status-line]')).toContainText('min 10 depth 0');

    // Poison-pill toggle (10% * 2 extra attempts = +20% demand -> 1440/min, net +440/min, DLQ 1200)
    await lab.getByRole('radio', { name: /Bounded \+ drop\/shed/i }).check();
    await lab.locator('[data-sp-toggle="poison-pill"]').check();
    await expect(lab).toHaveAttribute('data-sp-poison', 'true');
    await expect(lab).toHaveAttribute('data-sp-net-rate', '440');
    await expect(lab.locator('[data-sp-metric="net-rate"]')).toContainText('+440 / min');
    await expect(lab.locator('[data-sp-status-line]')).toContainText('DLQ 1,200');

    // Turn poison pill off and drop producer rate to 800/min -> draining (-200/min)
    await lab.locator('[data-sp-toggle="poison-pill"]').uncheck();
    const producerInput = lab.locator('[data-sp-input="producerRate"]');
    await producerInput.fill('800');
    await producerInput.blur();
    await expect(lab).toHaveAttribute('data-sp-net-rate', '-200');
    await expect(lab.locator('[data-sp-metric="net-rate"]')).toContainText('-200 / min');
    await expect(lab.locator('[data-sp-metric="time-to-full"]')).toContainText('Draining / steady');

    // Drop visibility timeout below avg processing time (60/20 = 3.0 s > 2 s) -> High duplicate risk
    const timeoutInput = lab.locator('[data-sp-input="visibilityTimeoutSec"]');
    await timeoutInput.fill('2');
    await timeoutInput.blur();
    await expect(lab).toHaveAttribute('data-sp-dup-risk', 'high');
    await expect(lab.locator('[data-sp-metric="dup-risk"]')).toContainText('High');

    // Reset restores defaults cleanly
    await lab.getByRole('button', { name: 'Reset defaults' }).click();
    await expect(lab).toHaveAttribute('data-sp-net-rate', '200');
    await expect(lab).toHaveAttribute('data-sp-dup-risk', 'low');
  });
});
