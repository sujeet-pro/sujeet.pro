/**
 * E2E verification for published article `foundations-f7-4-load-testing-and-capacity-planning`.
 * Covers SEO/indexing posture, required sections, and interactive CapacityLab math & model toggle.
 */
import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';
import manifest from '../article.json' with { type: 'json' };

const SLUG = manifest.slug;
const URL_PATH = `/${SLUG}/`;

test.describe('load testing and capacity planning article', () => {
  test('is published with valid canonical, no noindex, and Pagefind body marker', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, {
      canonical: `${SITE}${URL_PATH}`,
      noindex: false,
    });
    await expect(page.locator('main[data-pagefind-body]')).toHaveCount(1);
    await expect(page.locator('h1')).toContainText('Load testing and capacity planning');
    await expect(page.locator('body')).not.toContainText('Planning status:');
    await expect(page.locator('body')).not.toContainText('Draft status:');
  });

  test('renders key sections covering taxonomy, workload models, k6 v2, math, Northloom, and references', async ({ page }) => {
    await page.goto(URL_PATH);
    const headings = [
      'Mental model: capacity is a function, not a number',
      'Load-testing taxonomy: six test families',
      'Open vs closed workload models and coordinated omission',
      'Grafana k6 v2: architecture, executors, and CI gating',
      'Capacity planning and back-of-the-envelope arithmetic',
      'Worked example: Northloom (20K avg / 100K peak page views/min)',
      'Test-data realism, dependency isolation, and bottleneck triage',
      'Failure modes, rollout validation, and day-2 capacity loop',
      'Glossary',
      'References (verified as of 2026-12-22)',
    ];
    for (const heading of headings) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('CapacityLab computes default Northloom math and updates on input changes and model toggle', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-capacity-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-capacity-lab]');

    // Default Northloom verification: 20,000 pv/min * 5 peak * 6 req/pv * 20% miss = 120,000 req/min (2,000.0 req/s)
    const summary = lab.locator('[data-sp-capacity-summary]');
    await expect(summary).toHaveAttribute('aria-live', 'polite');
    await expect(summary).toContainText('120,000 req/min');
    await expect(summary).toContainText('2,000.0 req/s');
    await expect(summary).toContainText('100.0');
    await expect(summary).toContainText('143');
    await expect(summary).toContainText('Open (arrival-rate)');

    await expect(lab.locator('[data-sp-cap-stat="mm1-factor"]')).toContainText('Illustrative');
    await expect(lab.locator('[data-sp-cap-stat="mm1-factor"]')).toContainText('3.33×');

    // Toggle to Closed (VU-based) model and confirm coordinated omission explanation appears
    const closedRadio = lab.getByRole('radio', { name: /Closed \(VU-based\)/ });
    await closedRadio.check();
    await expect(closedRadio).toBeChecked();
    const note = lab.locator('[data-sp-capacity-model-note]');
    await expect(note).toHaveAttribute('data-sp-model', 'closed');
    await expect(note).toHaveAttribute('aria-live', 'polite');
    await expect(note).toContainText('Coordinated Omission');
    await expect(note).toContainText('17,160 req/min');
    await expect(note).toContainText('85.7%');

    // Keyboard-friendly input update: clear and type multi-digit value without mid-keystroke snapping
    const pvInput = lab.locator('#sp-cap-pv');
    await pvInput.fill('');
    await expect(pvInput).toHaveValue('');
    await pvInput.fill('40000');
    await pvInput.blur();
    await expect(summary).toContainText('240,000 req/min');
    await expect(summary).toContainText('4,000.0 req/s');
    await expect(summary).toContainText('200.0');
    await expect(summary).toContainText('286');

    // Change target utilization via range input to 50% -> M/M/1 factor 2.00x, slots ceil(200/0.5)=400
    const utilInput = lab.locator('#sp-cap-util');
    await utilInput.fill('50');
    await expect(utilInput).toHaveAttribute('aria-valuetext', /50%/);
    await expect(lab.locator('[data-sp-cap-stat="mm1-factor"]')).toContainText('2.00×');
    await expect(summary).toContainText('400');

    // Reset restores Northloom defaults and Open model
    await lab.locator('[data-sp-capacity-reset]').click();
    await expect(summary).toContainText('120,000 req/min');
    await expect(summary).toContainText('143');
    await expect(note).toHaveAttribute('data-sp-model', 'open');
  });
});
