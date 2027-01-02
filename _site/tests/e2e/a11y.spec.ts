/** axe (WCAG 2.2 AA) on every page type and overlay, in both themes, with and without high contrast. */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, PAGES, POST, blurActive, pressKey, seedPrefs, waitForIslands, waitForShortcuts } from './helpers/site';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const report = violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.map((n) => `  ${n.target.join(' ')} — ${n.failureSummary}`).join('\n')}`,
  );
  expect(report, report.join('\n\n')).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  for (const contrast of ['default', 'high'] as const) {
    test.describe(`axe: ${scheme}, ${contrast} contrast`, () => {
      test.beforeEach(({ page }) => seedPrefs(page, { scheme, contrast }));

      for (const [name, url] of Object.entries(PAGES)) {
        test(name, async ({ page, qa }) => {
          if (name === 'notFound') qa.allow(/404/);
          await page.goto(url);
          await waitForIslands(page);
          await scan(page);
        });
      }

      test('command palette', async ({ page }) => {
        await page.goto(POST);
        await waitForShortcuts(page);
        await blurActive(page);
        await pressKey(page, '/');
        await page.getByRole('combobox').fill('default');
        await expect(page.locator('.sp-cmd-item').first()).toBeVisible();
        await scan(page);
      });

      test('shortcuts sheet', async ({ page }) => {
        await page.goto('/');
        await waitForShortcuts(page);
        await blurActive(page);
        await pressKey(page, '?');
        await expect(page.getByRole('dialog')).toBeVisible();
        await scan(page);
      });

      test('AI prompt dialog', async ({ page }) => {
        await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
        await page.goto(POST);
        await waitForIslands(page);
        await page.getByRole('button', { name: 'Copy AI Prompt' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await scan(page);
      });

      test('image viewer', async ({ page }) => {
        await page.goto(POST);
        await waitForShortcuts(page);
        await page.locator('figure.sp-figure a.sp-zoom').first().click();
        const viewer = page.getByRole('dialog', { name: /^Image: / });
        await expect(viewer).toBeVisible();
        await scan(page);
        await viewer.getByText('Image description').click();
        await viewer.getByRole('button', { name: 'Zoom in' }).click();
        await scan(page);
      });

      for (const figure of ['figure.sp-figure', 'figure.sp-article-cover']) {
        test(`description open: ${figure}`, async ({ page }) => {
          await page.goto(POST);
          await waitForIslands(page);
          await page.locator(`${figure} details.sp-figure__desc > summary`).first().click();
          await expect(page.locator(`${figure} .sp-figure__body`).first()).toBeVisible();
          await scan(page);
        });
      }

      for (const drawer of ['Chapters', 'Transcript'] as const) {
        test(`audio ${drawer.toLowerCase()} and figure description`, async ({ page }) => {
          await page.goto(POST);
          await waitForIslands(page);
          await page.locator('figure.sp-figure details.sp-figure__desc > summary').click();
          await page.getByRole('button', { name: drawer, exact: true }).click();
          await expect(page.locator('#sp-audio-drawer')).toBeVisible();
          if (drawer === 'Transcript') await expect(page.locator('.sp-transcript-ch p').first()).toBeVisible();
          await scan(page);
        });
      }

      test('section menu (narrow screens)', async ({ page, isMobile }) => {
        test.skip(!isMobile, 'the header shows the section links on wide screens');
        await page.goto('/');
        await page.getByRole('button', { name: 'Sections menu' }).click();
        await scan(page);
      });
    });
  }
}
