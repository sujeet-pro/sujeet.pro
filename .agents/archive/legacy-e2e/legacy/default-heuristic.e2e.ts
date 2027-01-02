import fs from 'node:fs';
import { test, expect, assertSeo, seedPrefs, SITE } from '../../../tests/e2e/helpers/qa-audit';

const SLUG = 'the-default-heuristic';
const URL_PATH = `/engineering/${SLUG}/`;
const BEZOS_LETTER = 'https://www.sec.gov/Archives/edgar/data/1018724/000119312516530910/d168744dex991.htm';
const PHASE = /^phase:\s*(\S+)/m.exec(fs.readFileSync(new URL('../index.md', import.meta.url), 'utf8'))?.[1];
const LISTED = PHASE === 'ready' || PHASE === 'published';

test.describe('engineering: the default heuristic', () => {
  test('SEO metadata, tier-appropriate page chrome, and section headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: !LISTED });

    if (LISTED) {
      await expect(page.locator('main[data-pagefind-body]')).toBeVisible();
      await expect(page.locator('.sp-draft-badge:not(:has-text("WIP"))')).toHaveCount(0);
    } else {
      await expect(page.locator('[data-pagefind-body]')).toHaveCount(0);
      await expect(page.locator('.sp-draft-badge')).toContainText('unlisted');
    }
    await expect(page.getByRole('heading', { level: 1, name: 'The Default Heuristic' })).toHaveCount(1);

    for (const heading of [
      'Stop debating every choice the same way',
      'Why the default beats the “optimal” choice',
      'Where the default heuristic breaks',
      'The AI-era twist: cheaper code, same ownership cost',
      'Governance without bureaucracy: default + exception',
      'How to apply this next week',
      'Sources and further reading',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }

    await expect(page.locator(`.sp-prose a[href="${BEZOS_LETTER}"]`).first()).toBeVisible();
  });

  test('decision diagram ships as pre-rendered light/dark images, not a raw Mermaid fence', async ({ page }) => {
    await seedPrefs(page, { scheme: 'light' });
    await page.goto(URL_PATH);
    await expect(page.locator('pre[data-language="mermaid"], code.language-mermaid')).toHaveCount(0);

    const light = page.locator('.sp-prose img.sp-visual-light');
    const dark = page.locator('.sp-prose img.sp-visual-dark');
    await expect(light).toHaveCount(1);
    await expect(dark).toHaveCount(1);
    await expect(light).toBeVisible();
    await expect(dark).toBeHidden();
    await expect(light).toHaveAttribute('alt', /^Decision tree\./);
  });

  test('dark scheme swaps the diagram variant', async ({ page }) => {
    await seedPrefs(page, { scheme: 'dark' });
    await page.goto(URL_PATH);
    await expect(page.locator('.sp-prose img.sp-visual-dark')).toBeVisible();
    await expect(page.locator('.sp-prose img.sp-visual-light')).toBeHidden();
  });
});
