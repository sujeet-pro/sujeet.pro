import { test, expect, assertSeo, waitForHydration } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f1-5-image-delivery-and-optimization';
const PATH = `/${SLUG}/`;

test.describe('foundations f1.5: image delivery and optimization', () => {
  test('SEO metadata, pagefind allowlist, and key headings render without draft banner', async ({ page }) => {
    await page.goto(PATH);
    await assertSeo(page, {
      canonical: `https://sujeet.pro${PATH}`,
      noindex: false,
    });

    await expect(page.locator('main[data-pagefind-body]')).toHaveCount(1);
    await expect(page.getByText(/Planning status:/i)).toHaveCount(0);

    for (const heading of [
      /Mental model and constraint surface/i,
      /Design frame: Northloom catalog delivery/i,
      /Format selection and codec trade-offs/i,
      /Responsive delivery:/i,
      /Loading priority, decoding, layout stability/i,
      /Transform pipelines: build-vs-buy/i,
      /Caching, .*Vary: Accept.*, and Northloom arithmetic/i,
      /Color spaces, metadata, EXIF orientation, and PII stripping/i,
      /Failure modes and mitigations/i,
      /Rollout, rollback, and day-2 observability/i,
      /Glossary/i,
      /References/i,
    ]) {
      await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
    }
  });

  test('image pipeline lab toggles LCP warnings, dimensions warning, format/DPR variant counts, and markup', async ({ page }) => {
    await page.goto(PATH);
    const lab = page.locator('[data-sp-image-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-image-lab]');

    const variants = lab.locator('[data-sp-variant-count]');
    const markup = lab.locator('[data-sp-markup]');
    const lints = lab.locator('[data-sp-lint-list]');

    // Default: LCP hero, AVIF+WebP+JPEG (3), 2x DPR, 4 widths trimmed to <=1200px (3 widths), 100,000 masters => 900,000
    await expect(variants).toHaveText('900,000');
    await expect(markup).toContainText('<picture>');
    await expect(markup).toContainText('type="image/avif"');
    await expect(markup).toContainText('type="image/webp"');
    await expect(markup).toContainText('fetchpriority="high"');
    await expect(lints.locator('[data-sp-lint-id="lazy-lcp"]')).toHaveCount(0);

    // Trigger lazy-on-LCP warning
    await lab.getByLabel('loading').selectOption('lazy');
    await expect(lints.locator('[data-sp-lint-id="lazy-lcp"]')).toBeVisible();
    await expect(markup).toContainText('loading="lazy"');
    await expect(markup).toContainText('sizes="auto, ');

    // Trigger missing width/height CLS warning (also drops sizes="auto, ")
    await lab.getByLabel(/Include explicit/i).uncheck();
    await expect(lints.locator('[data-sp-lint-id="missing-dims"]')).toBeVisible();
    await expect(lints.locator('[data-sp-lint-id="lazy-missing-dims"]')).toBeVisible();
    await expect(markup).not.toContainText('sizes="auto, ');
    await expect(markup).not.toContainText('width="1200"');

    // Raise DPR cap to 3× -> all 4 widths active (100,000 × 4 × 3 = 1,200,000) + 3× warning
    await lab.getByRole('button', { name: '3×' }).click();
    await expect(variants).toHaveText('1,200,000');
    await expect(lints.locator('[data-sp-lint-id="dpr-3x"]')).toBeVisible();

    // Switch format stack to JPEG only -> plain <img> markup and 100,000 × 4 × 1 = 400,000 variants
    await lab.getByRole('button', { name: 'JPEG only' }).click();
    await expect(variants).toHaveText('400,000');
    await expect(markup).not.toContainText('<picture>');
    await expect(markup).toContainText('<img');
  });
});
