import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f2-3-transactions-isolation-and-anomalies';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f2.3: transactions, isolation, and anomalies', () => {
  test('publishes valid SEO metadata, Pagefind body, and core headings without draft banner', async ({ page }) => {
    await page.goto(URL_PATH);

    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.locator('main[data-pagefind-body]')).toHaveCount(1);
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.locator('.sp-article-body')).not.toContainText('Planning status:');
    await expect(page.locator('.sp-article-body')).not.toContainText('Draft status:');

    const expectedHeadings = [
      'Decision brief and mental model',
      'Northloom design frame and concurrency arithmetic',
      'ACID realities: four separate mechanisms',
      'MVCC mechanics across engines',
      'Isolation anomalies and formal taxonomies',
      'ANSI SQL-92 vs real-engine isolation matrix',
      'Interactive anomaly and isolation simulator',
      'Optimistic vs pessimistic concurrency control',
      'SSI retry discipline (SQLSTATE 40001)',
      'Deadlocks and lock ordering',
      'Distributed transaction boundaries',
      'Northloom decision frame: inventory, checkout, and gift cards',
      'Failure modes, rollout, and day-2 observability',
      'Glossary',
      'References',
    ];
    for (const heading of expectedHeadings) {
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
  });

  test('interactive Anomaly & Isolation Level Simulator switches anomalies, levels, and steps', async ({ page }) => {
    await page.goto(URL_PATH);

    const lab = page.locator('[data-sp-isolation-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-isolation-lab]');

    const status = lab.locator('[data-sp-isolation-status]');
    await expect(status).toHaveAttribute('aria-live', 'polite');

    // Default: Write Skew (Doctors) under Repeatable Read / SI -> anomaly occurs
    await expect(lab).toHaveAttribute('data-sp-scenario', 'write-skew-doctors');
    await expect(lab).toHaveAttribute('data-sp-level', 'repeatable-read');
    await expect(lab).toHaveAttribute('data-sp-outcome', 'anomaly');
    await expect(status).toContainText('Write Skew under Snapshot Isolation');
    await expect(status).toContainText('0 doctors');

    // Switch to Serializable / SSI -> aborted with SQLSTATE 40001
    await lab.getByRole('radio', { name: /Serializable \/ SSI/ }).check();
    await expect(lab).toHaveAttribute('data-sp-level', 'serializable');
    await expect(lab).toHaveAttribute('data-sp-outcome', 'aborted');
    await expect(status).toContainText('SQLSTATE 40001');

    // Switch to Read Committed + FOR UPDATE -> prevented by row lock
    await lab.getByRole('radio', { name: /Read Committed \+ FOR UPDATE/ }).check();
    await expect(lab).toHaveAttribute('data-sp-level', 'rc-for-update');
    await expect(lab).toHaveAttribute('data-sp-outcome', 'prevented');
    await expect(status).toContainText('FOR UPDATE');

    // Gift-card write skew under SI -> anomaly; under SSI -> aborted 40001
    await lab.locator('[data-sp-scenario-btn="write-skew-giftcard"]').click();
    await lab.getByRole('radio', { name: /Repeatable Read \/ SI/ }).check();
    await expect(lab).toHaveAttribute('data-sp-outcome', 'anomaly');
    await expect(status).toContainText('double-spend');

    await lab.getByRole('radio', { name: /Serializable \/ SSI/ }).check();
    await expect(lab).toHaveAttribute('data-sp-outcome', 'aborted');
    await expect(status).toContainText('40001');

    // Dirty Read under Read Uncommitted: ANSI/InnoDB allows it, PostgreSQL maps to RC
    await lab.locator('[data-sp-scenario-btn="dirty-read"]').click();
    await lab.getByRole('radio', { name: /^Read Uncommitted$/ }).check();
    await expect(lab).toHaveAttribute('data-sp-outcome', 'anomaly');
    await expect(status).toContainText('Dirty Read');

    await lab.locator('[data-sp-ru-engine="postgresql"]').click();
    await expect(lab).toHaveAttribute('data-sp-outcome', 'prevented');
    await expect(status).toContainText('PostgreSQL upgrades RU to Read Committed');

    // Stepper controls work: Reset -> Step 1, Next -> Step 2, Run all -> Step 4
    await lab.locator('[data-sp-step-reset]').click();
    await expect(lab).toHaveAttribute('data-sp-step', '1');
    await expect(lab.locator('[data-sp-schedule-row="2"]')).toHaveAttribute('data-sp-visible', 'false');
    await lab.locator('[data-sp-step-next]').click();
    await expect(lab).toHaveAttribute('data-sp-step', '2');
    await expect(lab.locator('[data-sp-schedule-row="2"]')).toHaveAttribute('data-sp-visible', 'true');
    await lab.locator('[data-sp-step-all]').click();
    await expect(lab).toHaveAttribute('data-sp-step', '4');

    // Native radio keyboard arrow navigation works without custom keydown listeners
    const rrRadio = lab.getByRole('radio', { name: /Repeatable Read \/ SI/ });
    await rrRadio.focus();
    await rrRadio.check();
    await page.keyboard.press('ArrowDown');
    await expect(lab.getByRole('radio', { name: /Serializable \/ SSI/ })).toBeChecked();
  });
});
