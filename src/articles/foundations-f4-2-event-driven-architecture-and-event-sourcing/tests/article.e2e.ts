import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f4-2-event-driven-architecture-and-event-sourcing';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f4.2: event-driven architecture and event sourcing', () => {
  test('SEO metadata, pagefind indexing, zero draft badge, and required headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('main[data-pagefind-body]')).toBeAttached();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Planning status|Draft status|AI-generated outline/i)).toHaveCount(0);

    for (const heading of [
      'Core argument',
      'Situation, constraints, and metrics',
      'Three foundations',
      'Transactional outbox: stopping dual writes',
      'When NOT to use event sourcing',
      'Event store mechanics: append-only streams, concurrency, and snapshots',
      'Interactive lab: Event Log, Replay & Projection Explorer',
      'CQRS and eventual-consistency projections',
      'Schema evolution and upcasting',
      'GDPR Article 17 deletion and PII',
      'Northloom decision frame by bounded context',
      'Production case studies',
      'Failure modes, rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
  });

  test('interactive lab supports append, time-travel, snapshots, upcasting, and crypto-shredding', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-event-sourcing-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-event-sourcing-lab]');

    // Default seed state: 8 events, cursor #8, v1 raw, snapshots off, cust_42 key active
    await expect(lab).toHaveAttribute('data-sp-event-count', '8');
    await expect(lab).toHaveAttribute('data-sp-replay-cursor', '8');
    await expect(lab).toHaveAttribute('data-sp-schema-version', 'v1');
    await expect(lab).toHaveAttribute('data-sp-snapshot-every', '0');
    await expect(lab).toHaveAttribute('data-sp-events-skipped', '0');
    await expect(lab).toHaveAttribute('data-sp-events-replayed', '8');
    await expect(lab).toHaveAttribute('data-sp-pii-shredded', 'false');
    await expect(lab.locator('[data-sp-metric="net-revenue"]')).toContainText('$400.00');

    // Toggle snapshot interval Every 3 -> snapshot @ #6, skip 6, replay 2
    await lab.getByRole('button', { name: 'Every 3' }).click();
    await expect(lab).toHaveAttribute('data-sp-snapshot-every', '3');
    await expect(lab).toHaveAttribute('data-sp-events-skipped', '6');
    await expect(lab).toHaveAttribute('data-sp-events-replayed', '2');
    await expect(lab.locator('[data-sp-metric="skipped"]')).toContainText('6');
    await expect(lab.locator('[data-sp-metric="replayed"]')).toContainText('2');

    // Toggle snapshot interval Every 5 -> snapshot @ #5, skip 5, replay 3
    await lab.getByRole('button', { name: 'Every 5' }).click();
    await expect(lab).toHaveAttribute('data-sp-events-skipped', '5');
    await expect(lab).toHaveAttribute('data-sp-events-replayed', '3');

    // Audit time-travel slider -> replay up to event #4 (snapshot @ #3 with Every 3)
    await lab.getByRole('button', { name: 'Every 3' }).click();
    const slider = lab.getByRole('slider', { name: /Audit time-travel/i });
    await slider.fill('4');
    await expect(lab).toHaveAttribute('data-sp-replay-cursor', '4');
    await expect(lab).toHaveAttribute('data-sp-events-skipped', '3');
    await expect(lab).toHaveAttribute('data-sp-events-replayed', '1');
    await expect(lab.locator('[data-sp-cursor-readout]')).toContainText('Event 4 of 8');
    // At #4, ord_1003 (#6) and refund (#8) have not happened yet: $140 + $180 = $320
    await expect(lab.locator('[data-sp-metric="net-revenue"]')).toContainText('$320.00');

    // Return slider to tip (#8) and toggle v2 upcaster
    await slider.fill('8');
    await lab.getByRole('button', { name: 'v2 upcaster' }).click();
    await expect(lab).toHaveAttribute('data-sp-schema-version', 'v2');
    await expect(lab.locator('[data-sp-projection-table]')).toContainText('v1→v2');
    await expect(lab.locator('[data-sp-projection-table]')).toContainText('web (upcast default)');
    await expect(lab).toHaveAttribute('data-sp-event-count', '8');

    // Crypto-shred cust_42 key: log keeps 8 rows + ciphertext, projection redacts cust_42 PII
    await lab.getByRole('button', { name: /Crypto-shred cust_42 key/i }).click();
    await expect(lab).toHaveAttribute('data-sp-pii-shredded', 'true');
    await expect(lab).toHaveAttribute('data-sp-event-count', '8');
    await expect(lab.locator('[data-sp-metric="pii-status"]')).toContainText('Redacted');
    await expect(lab.locator('[data-sp-projection-table]')).toContainText('[redacted: key shredded]');
    await expect(lab.locator('[data-sp-projection-table]')).toContainText('Tomas Rivera');

    // Append OrderPlaced, PaymentAuthorized, ItemShipped, OrderRefunded
    await lab.getByRole('button', { name: '+ OrderPlaced' }).click();
    await expect(lab).toHaveAttribute('data-sp-event-count', '9');
    await lab.getByRole('button', { name: '+ PaymentAuthorized' }).click();
    await expect(lab).toHaveAttribute('data-sp-event-count', '10');
    await lab.getByRole('button', { name: '+ ItemShipped' }).click();
    await expect(lab).toHaveAttribute('data-sp-event-count', '11');
    await lab.getByRole('button', { name: '+ OrderRefunded' }).click();
    await expect(lab).toHaveAttribute('data-sp-event-count', '12');
    await expect(lab.locator('[data-sp-live-status]')).toContainText('OrderRefunded');

    // Reset restores seed log and active key
    await lab.getByRole('button', { name: 'Reset log' }).click();
    await expect(lab).toHaveAttribute('data-sp-event-count', '8');
    await expect(lab).toHaveAttribute('data-sp-pii-shredded', 'false');
    await expect(lab).toHaveAttribute('data-sp-schema-version', 'v1');
    await expect(lab).toHaveAttribute('data-sp-snapshot-every', '0');
  });
});
