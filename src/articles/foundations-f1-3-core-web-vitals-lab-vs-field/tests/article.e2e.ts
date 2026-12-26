import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f1-3-core-web-vitals-lab-vs-field';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations F1.3: Core Web Vitals lab vs field data', () => {
  test('publishes with clean SEO metadata, Pagefind indexing marker, no draft banner, and key headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    const main = page.locator('main[data-pagefind-body]');
    await expect(main).toBeVisible();
    await expect(main).not.toContainText('Planning status:');
    await expect(main).not.toContainText('Draft status:');

    for (const heading of [
      'Decision brief and mental model',
      'Why lab and field disagree',
      'Core Web Vitals definitions, thresholds, and subparts',
      'CrUX vs RUM vs synthetic lab tools',
      'Interactive lab: Lab vs Field Diagnostic Explorer',
      'Measurement APIs and',
      'Attribution and debugging workflows',
      'Sampling and beacon volume math',
      'CI gating pitfalls',
      'Northloom measurement decision frame',
      'Failure modes and edge cases',
      'Rollout, rollback, and day-2 operations',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading, exact: false }).first()).toBeVisible();
    }
  });

  test('CwvLab: metric switching, threshold rating updates, divergence toggles, and beacon-rate math', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-cwv-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-cwv-lab]');

    const status = lab.locator('[data-sp-cwv-status]');
    await expect(status).toHaveAttribute('aria-live', 'polite');

    // Default LCP state: lab 2100 (good), field 3400 (needs-improvement)
    await expect(lab.locator('[data-sp-cwv-lab-rating]')).toHaveAttribute('data-sp-cwv-lab-rating', 'good');
    await expect(lab.locator('[data-sp-cwv-field-rating]')).toHaveAttribute('data-sp-cwv-field-rating', 'needs-improvement');

    // Push field LCP past 4000 ms -> poor
    await lab.locator('[data-sp-cwv-field-input]').fill('4500');
    await expect(lab.locator('[data-sp-cwv-field-rating]')).toHaveAttribute('data-sp-cwv-field-rating', 'poor');
    await expect(status).toContainText('Field is worse than lab');

    // Keyboard ArrowRight switches tab from LCP to INP
    const lcpTab = lab.getByRole('tab', { name: 'LCP' });
    const inpTab = lab.getByRole('tab', { name: 'INP' });
    await lcpTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(inpTab).toHaveAttribute('aria-selected', 'true');
    await expect(inpTab).toBeFocused();
    await expect(status).toContainText('INP:');
    await expect(lab.locator('[data-sp-cwv-lab-rating]')).toHaveAttribute('data-sp-cwv-lab-rating', 'good');
    await expect(lab.locator('[data-sp-cwv-field-rating]')).toHaveAttribute('data-sp-cwv-field-rating', 'needs-improvement');

    // Push field INP to 600 ms -> poor
    await lab.locator('[data-sp-cwv-field-input]').fill('600');
    await expect(lab.locator('[data-sp-cwv-field-rating]')).toHaveAttribute('data-sp-cwv-field-rating', 'poor');

    // Switch to CLS and test thresholds (<= 0.10 good, > 0.25 poor)
    await lab.getByRole('tab', { name: 'CLS' }).click();
    await expect(status).toContainText('CLS:');
    await lab.locator('[data-sp-cwv-field-input]').fill('0.32');
    await expect(lab.locator('[data-sp-cwv-field-rating]')).toHaveAttribute('data-sp-cwv-field-rating', 'poor');
    await lab.locator('[data-sp-cwv-field-input]').fill('0.08');
    await expect(lab.locator('[data-sp-cwv-field-rating]')).toHaveAttribute('data-sp-cwv-field-rating', 'good');

    // Divergence driver toggles update output and checklist
    const driversOutput = lab.locator('[data-sp-cwv-drivers-output]');
    await expect(driversOutput).toContainText('2 active');
    const clientNavCheckbox = lab.locator('[data-sp-cwv-driver="clientNav"]');
    await clientNavCheckbox.check();
    await expect(driversOutput).toContainText('3 active');
    await expect(driversOutput).toContainText('Client-side navigation');

    await lab.locator('[data-sp-cwv-driver="lowEndCpu"]').uncheck();
    await lab.locator('[data-sp-cwv-driver="thirdParty"]').uncheck();
    await clientNavCheckbox.uncheck();
    await expect(driversOutput).toContainText('0 active');

    // Beacon-rate calculator presets update per-minute output
    const beaconOutput = lab.locator('[data-sp-cwv-beacon-output]');
    await expect(lab.locator('[data-sp-cwv-beacon-summary]')).toHaveAttribute('aria-live', 'polite');
    await expect(beaconOutput).toContainText('2,000 / min');
    await lab.getByRole('button', { name: 'Peak 5x (100K/min)' }).click();
    await expect(beaconOutput).toContainText('5,000 / min');
    await lab.getByRole('button', { name: 'Niche route (0.5% @ 1%)' }).click();
    await expect(beaconOutput).toContainText('200 / min');
  });
});
