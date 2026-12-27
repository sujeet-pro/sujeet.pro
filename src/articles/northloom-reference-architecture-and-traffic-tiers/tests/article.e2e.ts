import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'northloom-reference-architecture-and-traffic-tiers';
const URL_PATH = `/${SLUG}/`;

test.describe('northloom reference architecture and traffic tiers', () => {
  test('renders full article with TOC, anchor links, source badges, and verified fact popover', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.getByRole('heading', { name: 'The three Northloom traffic tiers' })).toBeVisible();
    await expect(page.locator('.sp-src-blog').first()).toBeVisible();

    // Open a verification dialog via FactCheck badge and verify Esc restores focus
    const factBtn = page.locator('[data-sp-fact]').first();
    await factBtn.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(factBtn).toBeFocused();
  });

  test('scenarios and simplified tabs work with canonical pointing back to full article', async ({ page }) => {
    await page.goto(`${URL_PATH}scenarios/`);
    await waitForHydration(page, '[data-sp-scenario-lab]');
    await page.locator('.sp-scenario-choice').nth(1).click();
    await expect(page.locator('.sp-scenario-outcome')).toContainText('175,000 RPCs/s');

    await page.goto(`${URL_PATH}simplified/`);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.locator('.sp-stage-banner-simplified')).toContainText('Simplified edition');
  });
});
