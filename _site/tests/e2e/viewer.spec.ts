import { test, expect, FIXTURE, POST, currentSrc, pressKey, seedPrefs, waitForShortcuts } from './helpers/site';
import type { Locator, Page } from '@playwright/test';

const NAME = 'default-heuristic-matrix';
const full = (layout: string, theme: string, format = 'avif') =>
  new RegExp(`/_assets/_opt/${NAME}\\.${layout}\\.${theme}-\\d+w\\.[0-9a-f]+\\.${format}$`);

const figureLink = (page: Page) => page.locator(`#fig-${NAME} a.sp-zoom`);
const viewer = (page: Page) => page.getByRole('dialog', { name: /^Image: / });
const size = (img: Locator) =>
  img.evaluate((el: HTMLImageElement) => ({
    natural: [el.naturalWidth, el.naturalHeight],
    shown: [el.clientWidth, el.clientHeight],
    complete: el.complete,
  }));

async function openFigure(page: Page) {
  await waitForShortcuts(page);
  await figureLink(page).click();
  await expect(viewer(page)).toBeVisible();
  return viewer(page).locator('img');
}

test.describe('AVIF first', () => {
  for (const url of [POST, '/engineering/', `${FIXTURE}/engineering/sample-series/`, `${FIXTURE}/engineering/sample-series/first-part/`]) {
    test(`every picture offers AVIF before WebP: ${url}`, async ({ page }) => {
      await page.goto(url);
      const orders = await page.evaluate(() => {
        const roots: ParentNode[] = [document, ...[...document.querySelectorAll('template')].map((t) => t.content)];
        return roots
          .flatMap((r) => [...r.querySelectorAll('picture')])
          .map((p) => [...p.querySelectorAll('source')].map((s) => s.type.replace('image/', '')).join(','));
      });
      for (const order of orders) expect(order).toMatch(/^avif,webp(,avif,webp)*$/);
    });
  }
});

test.describe('image viewer', () => {
  test.beforeEach(({ page }) => seedPrefs(page, { scheme: 'light' }));

  test('figures and the cover are named links; listing thumbnails are not', async ({ page }) => {
    await page.goto(POST);
    const alt = await figureLink(page).locator('img').getAttribute('alt');
    await expect(figureLink(page)).toHaveAccessibleName(`Enlarge image: ${alt}`);
    await expect(page.locator('.sp-article-cover a.sp-zoom')).toHaveAccessibleName(/^Enlarge image: ./);
    await page.goto('/engineering/');
    await expect(page.locator('a.sp-zoom')).toHaveCount(0);
  });

  test('click opens the full-size image of the theme and layout on the page', async ({ page, isMobile }) => {
    const layout = isMobile ? 'mobile' : 'desktop';
    await page.goto(POST);
    await expect(figureLink(page)).toHaveAttribute('href', full('desktop', 'light'));
    const img = await openFigure(page);
    await expect.poll(() => currentSrc(img)).toMatch(full(layout, 'light'));
    // The full-size file, fitted to the screen.
    await expect.poll(async () => (await size(img)).complete).toBe(true);
    const { natural, shown } = await size(img);
    expect(shown[0]).toBeLessThan(natural[0]);
    expect(natural[0]).toBe(isMobile ? 1080 : 1600);
    await expect(viewer(page).locator('.sp-viewer-caption')).toHaveText(
      (await page.locator(`#fig-${NAME} figcaption`).textContent())!,
    );
    await expect(viewer(page).getByRole('button', { name: 'Close' })).toBeFocused();
    // Native modal: the page behind is inert.
    await page.locator('a.sp-brand').evaluate((el: HTMLElement) => el.focus());
    await expect(page.locator('a.sp-brand')).not.toBeFocused();

    await page.keyboard.press('Escape');
    await expect(viewer(page)).toHaveCount(0);
    await expect(figureLink(page)).toBeFocused();
  });

  test('Enter opens it; the close button and the backdrop close it', async ({ page }) => {
    await page.goto(POST);
    await waitForShortcuts(page);
    await figureLink(page).focus();
    await page.keyboard.press('Enter');
    await expect(viewer(page)).toBeVisible();
    await viewer(page).getByRole('button', { name: 'Close' }).click();
    await expect(viewer(page)).toHaveCount(0);
    await expect(figureLink(page)).toBeFocused();

    await page.keyboard.press('Enter');
    await viewer(page).locator('img').click();
    await expect(viewer(page)).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(viewer(page)).toHaveCount(0);
    await expect(figureLink(page)).toBeFocused();
  });

  const level = (page: Page) => viewer(page).locator('.sp-viewer-level');
  const stage = (page: Page) => viewer(page).getByRole('region', { name: /^Enlarged image/ });
  const percent = async (page: Page) => parseInt((await level(page).textContent())!, 10);
  const scroll = (page: Page) => stage(page).evaluate((el) => [el.scrollLeft, el.scrollTop]);
  const act = (page: Page, name: string) => viewer(page).getByRole('button', { name, exact: true }).click();
  /** Image width over native width, in percent. */
  const shownPercent = async (img: Locator) => {
    const { natural, shown } = await size(img);
    return Math.round((shown[0] / natural[0]) * 100);
  };

  async function openFitted(page: Page) {
    await page.goto(POST);
    const img = await openFigure(page);
    await expect.poll(async () => (await size(img)).complete).toBe(true);
    await expect(level(page)).toHaveText(/^\d+%$/);
    return { img, fit: await percent(page) };
  }

  test('zoom buttons and the level readout, up to 400%', async ({ page }) => {
    const { img, fit } = await openFitted(page);
    expect(fit).toBeLessThan(100);
    const out = viewer(page).getByRole('button', { name: 'Zoom out' });
    await expect(out).toHaveAttribute('aria-disabled', 'true');
    await act(page, 'Zoom in');
    expect(await percent(page)).toBeGreaterThan(fit);
    expect(Math.abs((await shownPercent(img)) - (await percent(page)))).toBeLessThanOrEqual(1);
    await expect(out).toHaveAttribute('aria-disabled', 'false');
    await act(page, 'Zoom out');
    await expect(level(page)).toHaveText(`${fit}%`);
    for (let i = 0; i < 16; i++) await viewer(page).getByRole('button', { name: 'Zoom in' }).click({ force: true });
    await expect(level(page)).toHaveText('400%');
    await expect.poll(() => shownPercent(img)).toBe(400);
    await act(page, 'Reset zoom');
    await expect(level(page)).toHaveText(`${fit}%`);
  });

  test('+, - and 0 zoom and the arrow keys pan', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard');
    const { fit } = await openFitted(page);
    for (let i = 0; i < 6; i++) await page.keyboard.press('+');
    expect(await percent(page)).toBeGreaterThan(100);
    const start = await scroll(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    const after = await scroll(page);
    expect(after[0]).toBeGreaterThan(start[0]);
    expect(after[1]).toBeGreaterThan(start[1]);
    await page.keyboard.press('ArrowLeft');
    expect((await scroll(page))[0]).toBeLessThan(after[0]);
    await page.keyboard.press('-');
    await page.keyboard.press('0');
    await expect(level(page)).toHaveText(`${fit}%`);
    // Closed: the keys are no longer taken.
    await page.keyboard.press('Escape');
    await page.keyboard.press('+');
    await expect(viewer(page)).toHaveCount(0);
  });

  test('Ctrl+wheel zooms around the pointer; drag pans; double-click steps fit, 100%, 200%', async ({ page, isMobile }) => {
    test.skip(isMobile, 'mouse');
    const { img, fit } = await openFitted(page);
    const box = (await img.boundingBox())!;
    const at = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.5 };
    const point = () =>
      img.evaluate((el, p) => {
        const r = el.getBoundingClientRect();
        return (p.x - r.left) / r.width;
      }, at);
    await page.mouse.move(at.x, at.y);
    await page.keyboard.down('Control');
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    await expect.poll(() => percent(page)).toBeGreaterThan(200);
    expect(await point()).toBeCloseTo(0.75, 1);

    const start = await scroll(page);
    await page.mouse.down();
    await page.mouse.move(at.x - 100, at.y - 20, { steps: 4 });
    await page.mouse.up();
    expect((await scroll(page))[0]).toBeGreaterThan(start[0]);

    await page.keyboard.press('0');
    await page.mouse.dblclick(at.x, at.y);
    await expect(level(page)).toHaveText('100%');
    await page.mouse.dblclick(at.x, at.y);
    await expect(level(page)).toHaveText('200%');
    await page.mouse.dblclick(at.x, at.y);
    await expect(level(page)).toHaveText(`${fit}%`);
  });

  test('pinch zooms and a double tap steps', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch');
    const { img, fit } = await openFitted(page);
    const box = (await img.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', gap?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: gap === undefined ? [] : [{ x: x - gap, y, id: 1 }, { x: x + gap, y, id: 2 }],
      });
    await touch('touchStart', 30);
    for (const gap of [45, 60, 90]) await touch('touchMove', gap);
    await touch('touchEnd');
    await expect.poll(() => percent(page)).toBeGreaterThan(fit * 2);

    await act(page, 'Reset zoom');
    const tap = async () => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await touch('touchEnd');
    };
    await tap();
    await tap();
    await expect(level(page)).toHaveText('100%');
  });

  test('the caption and a collapsed description come with the image', async ({ page }) => {
    await openFitted(page);
    await expect(viewer(page).locator('.sp-viewer-caption')).toHaveText(/^Figure 1: /);
    const body = viewer(page).locator('.sp-viewer-desc-body');
    await expect(body).toBeHidden();
    await viewer(page).locator('.sp-viewer-desc summary').click();
    await expect(body.locator('li').first()).toBeVisible();

    await page.keyboard.press('Escape');
    await page.locator('.sp-article-cover a.sp-zoom').click();
    await expect(viewer(page).locator('.sp-viewer-caption')).toHaveText(
      (await page.locator('#fig-cover figcaption').textContent())!,
    );
    await expect(viewer(page).locator('.sp-viewer-desc')).toHaveCount(1);
  });

  test('a theme change while open updates the image; search stays closed', async ({ page }) => {
    await page.goto(POST);
    const img = await openFigure(page);
    await expect.poll(() => currentSrc(img)).toMatch(full('(desktop|mobile)', 'light'));
    await pressKey(page, 't'); // light → dark
    await expect.poll(() => currentSrc(img)).toMatch(full('(desktop|mobile)', 'dark'));
    await pressKey(page, 'mod+k');
    await expect(page.getByRole('combobox')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(figureLink(page)).toHaveAttribute('href', full('desktop', 'dark'));
  });

  test('the cover opens, and still does after client-side navigation', async ({ page }) => {
    await page.goto('/engineering/');
    await page.locator(`main h2 a[href="${POST}"]`).first().click();
    await waitForShortcuts(page);
    await page.locator('.sp-article-cover a.sp-zoom').click();
    await expect.poll(() => currentSrc(viewer(page).locator('img'))).toMatch(/cover\.(desktop|mobile)\.light-\d+w\./);
    await page.goBack();
    await expect(viewer(page)).toHaveCount(0);
  });

  test('a plain image without variants opens too', async ({ page }) => {
    await page.goto(`${FIXTURE}/engineering/sample-series/first-part/`);
    await page.locator('#fig-plain a.sp-zoom').click();
    await expect.poll(() => currentSrc(viewer(page).locator('img'))).toMatch(/plain-1600w\.[0-9a-f]+\.avif$/);
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('the link goes to a native-size AVIF', async ({ page, request }) => {
      await page.goto(POST);
      const href = (await figureLink(page).getAttribute('href'))!;
      expect(href).toMatch(full('desktop', 'dark'));
      const res = await request.get(href);
      expect(res.status()).toBe(200);
      expect((await res.body()).subarray(4, 12).toString()).toBe('ftypavif');
    });
  });
});
