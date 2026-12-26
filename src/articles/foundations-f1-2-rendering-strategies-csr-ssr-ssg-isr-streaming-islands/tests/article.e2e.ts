import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f1-2-rendering-strategies-csr-ssr-ssg-isr-streaming-islands';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f1.2: rendering strategies', () => {
  test('publishes with clean SEO metadata, Pagefind body, and no draft banner', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    const main = page.locator('main[data-pagefind-body]');
    await expect(main).toBeVisible();
    await expect(main).not.toContainText('Draft status:');
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
  });

  test('renders key sections and reference tables', async ({ page }) => {
    await page.goto(URL_PATH);
    const headings = [
      'The three-axis mental model',
      'Core Web Vitals and the rendering timeline',
      'Canonical strategies',
      'Modern composition models',
      'Caching, personalization, and crawler realities',
      'Northloom route decisions',
      'Decision matrix',
      'Common misconceptions',
      'Failure modes and mitigations',
      'Rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ];
    for (const heading of headings) {
      await expect(page.getByRole('heading', { name: heading, exact: false }).first()).toBeVisible();
    }
  });

  test('interactive lab supports route presets, select updates, and keyboard tab switching', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-rendering-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-rendering-lab]');

    const status = lab.locator('[data-sp-lab-status]');
    await expect(status).toHaveAttribute('aria-live', 'polite');

    // Preset switches recommendation deterministically
    await lab.getByRole('button', { name: 'Internal merchandising console' }).click();
    await expect(lab.locator('[data-sp-lab-recommendation]')).toHaveAttribute('data-sp-lab-recommendation', 'csr');
    await expect(status).toContainText('CSR (Client-Side Rendering)');

    await lab.getByRole('button', { name: 'Editorial guide / blog' }).click();
    await expect(lab.locator('[data-sp-lab-recommendation]')).toHaveAttribute('data-sp-lab-recommendation', 'isr');

    // Manual select overrides preset
    await lab.getByLabel('Freshness requirement').selectOption('build-time');
    await expect(lab.locator('[data-sp-lab-recommendation]')).toHaveAttribute('data-sp-lab-recommendation', 'islands');

    // Keyboard ArrowRight switches tabs to Conceptual Timeline
    const pickerTab = lab.getByRole('tab', { name: 'Route Strategy Picker' });
    await pickerTab.focus();
    await page.keyboard.press('ArrowRight');

    const timelineTab = lab.getByRole('tab', { name: 'Conceptual Timeline' });
    await expect(timelineTab).toHaveAttribute('aria-selected', 'true');

    const table = lab.locator('[data-sp-timeline-table]');
    await expect(table).toBeVisible();
    await expect(table.locator('[data-sp-timeline-row="ssr-blocking"] [data-sp-stage="origin"]')).toHaveAttribute('data-sp-status', 'blocking');

    // Toggling slow dependency updates qualitative states without fabricated millisecond claims
    const toggle = lab.locator('[data-sp-slow-dep-toggle]');
    await toggle.uncheck();
    await expect(table.locator('[data-sp-timeline-row="ssr-blocking"] [data-sp-stage="origin"]')).toHaveAttribute('data-sp-status', 'active');

    await lab.getByRole('button', { name: 'Islands (Astro-style)' }).click();
    await expect(lab.locator('[data-sp-timeline-detail]')).toContainText('Islands (Astro-style)');
    await expect(lab.locator('[data-sp-timeline-detail]')).not.toContainText(/\b\d+\s*ms\b/i);
  });
});
