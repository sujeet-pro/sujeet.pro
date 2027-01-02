/**
 * Tab through every page type: each stop has an accessible name, a visible focus indicator and a target of at
 * least 24×24, is not covered by the sticky header or the audio bar, and the walk returns (no trap).
 */
import type { Page } from '@playwright/test';
import { axNode } from './helpers/ax';
import { test, expect, PAGES, POST, waitForIslands, waitForShortcuts } from './helpers/site';

const MAX_STOPS = 200;

/** Style of every focusable element while nothing is focused, to compare with its focused style. */
const snapshot = (page: Page) =>
  page.evaluate(() => {
    const w = window as Window & { __rest?: WeakMap<Element, string> };
    (document.activeElement as HTMLElement | null)?.blur();
    w.__rest = new WeakMap(
      [...document.querySelectorAll('a[href], button, input, textarea, summary, [tabindex]')].map((el) => {
        const s = getComputedStyle(el);
        return [el, `${s.outlineStyle} ${s.outlineWidth} ${s.boxShadow}`];
      }),
    );
  });

const inspect = (page: Page) =>
  page.evaluate(() => {
    const w = window as Window & { __rest?: WeakMap<Element, string>; __seen?: Set<Element> };
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    w.__seen ??= new Set();
    const repeat = w.__seen.has(el);
    w.__seen.add(el);

    const style = getComputedStyle(el);
    let visible = style.visibility === 'visible';
    for (let node: Element | null = el; node; node = node.parentElement) {
      if (getComputedStyle(node).opacity === '0') visible = false;
    }
    // An inline link can wrap over two lines: test its first line box.
    const rect = el.getClientRects()[0];
    let covered = 'no box';
    if (rect && rect.width > 0 && rect.height > 0) {
      const x = (Math.max(rect.left, 0) + Math.min(rect.right, innerWidth)) / 2;
      const y = (Math.max(rect.top, 0) + Math.min(rect.bottom, innerHeight)) / 2;
      const hit = document.elementFromPoint(x, y);
      covered = hit && el.contains(hit) ? '' : `covered by ${hit?.outerHTML.slice(0, 80) ?? 'nothing (off screen)'}`;
    }

    const now = `${style.outlineStyle} ${style.outlineWidth} ${style.boxShadow}`;
    const ringed = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
    const indicator = now !== w.__rest?.get(el) && (ringed || style.boxShadow !== 'none');

    // 2.5.8 exempts links that sit in a run of text.
    const block = el.closest('p, li, dd, figcaption, caption, td');
    const inText = el.tagName === 'A' && !!block && (block.textContent ?? '').trim() !== (el.textContent ?? '').trim();
    const box = el.getBoundingClientRect();
    const small = !inText && (box.width < 24 || box.height < 24) ? `${Math.round(box.width)}×${Math.round(box.height)}` : '';

    return {
      html: el.outerHTML.slice(0, 120),
      repeat,
      visible,
      covered,
      indicator,
      small,
      positiveTabindex: el.tabIndex > 0,
    };
  });

async function walk(page: Page): Promise<{ stops: number; problems: string[] }> {
  const problems: string[] = [];
  let stops = 0;
  for (; stops < MAX_STOPS; stops++) {
    await page.keyboard.press('Tab');
    const info = await inspect(page);
    if (!info || info.repeat) break;
    const fail = (what: string) => problems.push(`${what}: ${info.html}`);
    if (!info.visible) fail('invisible');
    if (info.covered) fail(info.covered);
    if (!info.indicator) fail('no focus indicator');
    if (info.small) fail(`target ${info.small}`);
    if (info.positiveTabindex) fail('positive tabindex');
    if (!(await axNode(page, 'document.activeElement')).name) fail('no accessible name');
  }
  expect(stops, 'focus never left the page (keyboard trap?)').toBeLessThan(MAX_STOPS);
  return { stops, problems };
}

test.describe('keyboard walk', () => {
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  for (const [name, url] of Object.entries(PAGES)) {
    test(name, async ({ page, qa }) => {
      if (name === 'notFound') qa.allow(/404/);
      await page.goto(url);
      await waitForIslands(page);
      await snapshot(page);
      const { stops, problems } = await walk(page);
      expect(stops).toBeGreaterThan(5);
      expect(problems, problems.join('\n')).toEqual([]);
    });
  }

  test('skip link is first and moves past the header', async ({ page }) => {
    await page.goto(POST);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('main'))).toBe(true);
  });

  test('walking backwards keeps focus clear of the sticky header', async ({ page }) => {
    await page.goto(POST);
    await waitForIslands(page);
    await page.locator('.sp-article-source a').focus();
    await snapshot(page);
    await page.locator('.sp-article-source a').focus();
    const covered: string[] = [];
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Shift+Tab');
      const info = await inspect(page);
      if (info?.covered) covered.push(`${info.covered}: ${info.html}`);
    }
    expect(covered, covered.join('\n')).toEqual([]);
  });

  test('with the chapter drawer open, focused content scrolls clear of it', async ({ page }) => {
    await page.goto(POST);
    await waitForIslands(page);
    await page.getByRole('button', { name: 'Chapters', exact: true }).click();
    await snapshot(page);
    const { problems } = await walk(page);
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('dialogs: Tab stays inside, every stop is named and marked, Escape restores focus', async ({ page }) => {
    await page.goto('/');
    await waitForShortcuts(page);
    for (const opener of ['[data-sp-open-palette]', '[data-sp-open-shortcuts]']) {
      await page.locator(opener).focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await expect(dialog).toHaveAttribute('aria-modal', 'true');
      await expect(dialog).toHaveAccessibleName(/.+/);
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab');
        const info = await inspect(page);
        expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
        expect((await axNode(page, 'document.activeElement')).name, info?.html).not.toBe('');
        expect(
          await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle),
          info?.html,
        ).not.toBe('none');
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(page.locator(opener)).toBeFocused();
    }
  });
});
