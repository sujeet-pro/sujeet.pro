import fs from 'node:fs';
import { test, expect, FIXTURE, POST, currentSrc, postPath, seedPrefs, setThemeByKey, waitForShortcuts } from './helpers/site';
import { axNode } from './helpers/ax';
import type { Page } from '@playwright/test';

const NAME = 'default-heuristic-matrix';
/** The variant a narrow screen should get: its own file when it exists, else the desktop one. */
const narrowLayout = (theme: 'light' | 'dark') =>
  fs.existsSync(postPath(`_assets/${NAME}.mobile.${theme}.png`)) ? 'mobile' : 'desktop';
const variant = (layout: string, theme: string) =>
  new RegExp(`/_assets/_opt/${NAME}\\.${layout}\\.${theme}-\\d+w\\.[0-9a-f]+\\.(avif|webp)$`);

test.describe('themed figures', () => {
  for (const [label, viewport] of [
    ['desktop', { width: 1280, height: 800 }],
    ['narrow', { width: 390, height: 844 }],
  ] as const) {
    test(`${label}: the picture follows the theme and width`, async ({ page }) => {
      const requested: string[] = [];
      page.on('request', (r) => {
        if (r.url().includes(`/_opt/${NAME}.`)) requested.push(r.url());
      });
      await page.setViewportSize(viewport);
      // OS says light while the stored preference is dark: the site theme must win, with no stray download.
      await page.emulateMedia({ colorScheme: 'light' });
      await seedPrefs(page, { scheme: 'dark' });
      await page.goto(POST);
      const img = page.locator(`#fig-${NAME} img`);
      await img.scrollIntoViewIfNeeded();
      const layout = (theme: 'light' | 'dark') => (label === 'desktop' ? 'desktop' : narrowLayout(theme));
      await expect.poll(() => currentSrc(img)).toMatch(variant(layout('dark'), 'dark'));
      expect(requested.filter((u) => u.includes('.light-'))).toEqual([]);

      await setThemeByKey(page, 'light');
      await expect.poll(() => currentSrc(img)).toMatch(variant(layout('light'), 'light'));
    });
  }

  test('client-side navigation keeps the chosen theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await seedPrefs(page, { scheme: 'dark' });
    await page.goto('/engineering/');
    await page.locator(`main h2 a[href="${POST}"]`).first().click();
    const img = page.locator(`#fig-${NAME} img`);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => currentSrc(img)).toMatch(variant('(desktop|mobile)', 'dark'));
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('the OS scheme picks the variant', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'light' });
      await page.goto(POST);
      const img = page.locator(`#fig-${NAME} img`);
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => currentSrc(img)).toMatch(variant('(desktop|mobile)', 'light'));
    });
  });
});

const SERIES_POST = `${FIXTURE}/engineering/sample-series/first-part/`;

const parts = (page: Page, figure = `#fig-${NAME}`) => {
  const root = page.locator(figure);
  const details = root.locator('details.sp-figure__desc');
  return {
    root,
    img: root.locator('a.sp-zoom img, > picture img'),
    details,
    button: details.locator('summary'),
    body: details.locator('.sp-figure__body'),
  };
};

test.describe('figure structure', () => {
  test('caption last, numbered in order; the cover is not numbered', async ({ page }) => {
    await page.goto(SERIES_POST);
    const figures = page.locator('figure.sp-figure');
    await expect(figures.locator('figcaption')).toHaveText(['Figure 1', 'Figure 2: Each step waits for the one before']);
    expect(await figures.evaluateAll((all) => all.map((f) => f.lastElementChild?.tagName))).toEqual(['FIGCAPTION', 'FIGCAPTION']);
    // Only the second has a description, and its note is not left behind in the prose.
    await expect(figures.nth(0).locator('details')).toHaveCount(0);
    await expect(figures.nth(1).locator('.sp-figure__body li')).toHaveCount(3);
    await expect(page.locator('.sp-prose .sp-alert-title', { hasText: 'Image description' })).toHaveCount(0);

    await page.goto(POST);
    const cover = page.locator('figure.sp-article-cover');
    await expect(cover.locator('figcaption')).not.toContainText('Figure');
    await expect(cover.locator('> :last-child')).toHaveJSProperty('tagName', 'FIGCAPTION');
    await expect(cover.locator('.sp-figure__body')).not.toBeEmpty();
    await expect(page.locator(`#fig-${NAME} figcaption`)).toHaveText(/^Figure 1: Two questions/);
  });

  test('the figure is named by its caption; the image is described while the description is closed', async ({ page }) => {
    await page.goto(POST);
    const { root, img, details, body } = parts(page);
    await expect(img).toHaveAttribute('alt', /^Decision tree/);
    await expect(img).toHaveAttribute('width', '1600');
    await expect(img).toHaveAttribute('aria-describedby', `fig-${NAME}-desc`);
    await expect(details).not.toHaveAttribute('open');
    await expect(body).toBeHidden();
    for (const figure of [`#fig-${NAME}`, '#fig-cover']) {
      const node = await axNode(page, `document.querySelector('${figure}')`);
      expect(node.role).toBe('figure');
      expect(node.name).toBe((await page.locator(`${figure} figcaption`).textContent())!.trim());
      const image = await axNode(page, `document.querySelector('${figure} img')`);
      expect(image.description.length).toBeGreaterThan(80);
    }
    await expect(root.getByRole('group')).toHaveCount(1);
  });

  test('print shows the descriptions', async ({ page }) => {
    await page.goto(`${SERIES_POST}`);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.sp-figure__body')).toBeVisible();
  });
});

test.describe('description popover', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(POST);
    await waitForShortcuts(page);
  });

  test('hover shows it, it can be hovered, and leaving or Esc dismisses it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no hover on touch');
    const { button, body, details } = parts(page);
    await button.hover();
    await expect(body).toBeVisible();
    await body.hover();
    await page.waitForTimeout(500);
    await expect(body).toBeVisible();
    await page.mouse.move(2, 300);
    await expect(details).not.toHaveAttribute('open');

    await button.hover();
    await expect(body).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(body).toBeHidden();
  });

  test('a click pins it open; a second click or Esc closes it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'covered by the tap test');
    const { button, body } = parts(page);
    await button.click();
    await page.mouse.move(2, 300);
    await page.waitForTimeout(500);
    await expect(body).toBeVisible();
    await button.click();
    await expect(body).toBeHidden();
    // Clicked after the hover had already opened it: still pinned.
    await page.mouse.move(2, 300);
    await button.hover();
    await expect(body).toBeVisible();
    await button.click();
    await page.mouse.move(2, 300);
    await page.waitForTimeout(500);
    await expect(body).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(body).toBeHidden();
  });

  test('keyboard: focus shows it, Enter pins, Esc returns focus to the button', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard');
    const { root, button, body } = parts(page);
    await root.locator('a.sp-zoom').focus();
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await expect(body).toBeVisible();
    await page.keyboard.press('Shift+Tab');
    await expect(body).toBeHidden();

    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Shift+Tab');
    await expect(body).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(body).toBeHidden();

    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(body).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('a description taller than its panel is a focusable, named region', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 360 });
    const { button, body } = parts(page);
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await expect(body).toHaveAttribute('tabindex', '0');
    await expect(page.getByRole('region', { name: 'Image description, figure 1' })).toBeVisible();
  });

  test('tap toggles it', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch');
    const { button, body } = parts(page);
    await button.tap();
    await expect(body).toBeVisible();
    await button.tap();
    await expect(body).toBeHidden();
  });

  test('the button is a 24px target beside the caption, and the panel stays on screen', async ({ page }) => {
    const { root, button, details } = parts(page);
    await button.scrollIntoViewIfNeeded();
    const b = (await button.boundingBox())!;
    const caption = (await root.locator('figcaption').boundingBox())!;
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(24);
    expect(b.x).toBeGreaterThanOrEqual(caption.x + caption.width - 1);
    await button.click();
    const panel = (await details.locator('.sp-figure__panel').boundingBox())!;
    const width = page.viewportSize()!.width;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width);
  });
});

test.describe('description without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('is a labelled disclosure', async ({ page }) => {
    await page.goto(POST);
    const { button, body } = parts(page);
    await expect(button.getByText('Image description')).toBeVisible();
    await expect(body).toBeHidden();
    await button.click();
    await expect(body).toBeVisible();
    await button.click();
    await expect(body).toBeHidden();
  });
});
