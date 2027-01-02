/** Behaviour axe cannot see: audio player by keyboard, figure description, menu, announcements, motion. */
import fs from 'node:fs';
import { axNode } from './helpers/ax';
import { test, expect, FIXTURE, POST, blurActive, postPath, pressKey, waitForIslands, waitForShortcuts } from './helpers/site';

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

test.describe('figures', () => {
  test('the image is named by its alt and described by the full long description', async ({ page }) => {
    await page.goto(POST);
    const figure = page.locator('figure.sp-figure').first();
    const img = await axNode(page, `document.querySelector('figure.sp-figure img')`);
    expect(img.name).toBe(await figure.locator('img').getAttribute('alt'));

    const expected = collapse((await figure.locator('[hidden][id$="-desc"]').textContent())!);
    expect(img.description).toBe(expected);
    // Every word of the note under the image reaches the description.
    const words = (s: string) => s.replace(/[*`#()>[\]-]/g, ' ').match(/[\p{L}\p{N}]+/gu)!;
    const note = /\*\*Image description\*\*\n((?:>.*\n)+)/.exec(fs.readFileSync(postPath('index.md'), 'utf8'))![1];
    expect(words(img.description)).toEqual(words(note));

    const name = await axNode(page, `document.querySelector('figure.sp-figure')`);
    expect(name.name).toBe(collapse((await figure.locator('figcaption').textContent())!));
    await expect(figure.locator('summary')).toHaveAccessibleName('Image description');
  });
});

test.describe('audio player by keyboard', () => {
  test('play, seek, chapters and transcript', async ({ page }) => {
    await page.goto(POST);
    await waitForShortcuts(page);
    await waitForIslands(page);
    const player = page.getByRole('complementary', { name: 'Audio player' });
    const slider = player.getByRole('slider', { name: 'Playback position' });
    const status = player.getByRole('status');

    await expect(slider).toHaveAttribute('aria-valuetext', '0 seconds of 8 minutes 37 seconds');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuetext', '1 second of 8 minutes 37 seconds');
    await blurActive(page);
    await pressKey(page, ']');
    await expect(status).toHaveText('Position 16 seconds of 8 minutes 37 seconds');

    const play = player.locator('[data-sp-audio-play]');
    await play.focus();
    await page.keyboard.press('Enter');
    await expect(play).toHaveAccessibleName('Pause audio');
    await page.keyboard.press('Space');
    await expect(play).toHaveAccessibleName('Play audio');

    const chapters = player.getByRole('button', { name: 'Chapters', exact: true });
    await chapters.focus();
    await page.keyboard.press('Enter');
    await expect(chapters).toHaveAttribute('aria-expanded', 'true');
    const current = player.locator('.sp-chapter-seek[aria-current="true"]');
    await expect(current).toBeFocused();
    await expect(player.getByRole('list', { name: 'Chapters' })).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(chapters).toHaveAttribute('aria-expanded', 'false');
    await expect(chapters).toBeFocused();

    await player.getByRole('button', { name: 'Transcript', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(player.getByRole('region', { name: 'Transcript' })).toBeFocused();
    await expect(player.locator('.sp-transcript-ch p').first()).toBeVisible();
  });

  test('"Jump to" moves focus to the section heading, clear of the header', async ({ page }) => {
    await page.goto(POST);
    await waitForIslands(page);
    await page.getByRole('button', { name: 'Chapters', exact: true }).click();
    await page.locator('.sp-chapter-row button[aria-label^="Jump to"]').first().press('Enter');
    await expect(page.locator('main h2:focus')).toBeInViewport();
  });
});

test.describe('names and announcements', () => {
  test('theme changes are announced politely', async ({ page }) => {
    await page.goto('/');
    await waitForShortcuts(page);
    await blurActive(page);
    await pressKey(page, 't');
    await expect(page.locator('[data-sp-announcer]')).toHaveText('Theme: light');
  });

  test('copying the AI prompt is announced', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(POST);
    await waitForIslands(page);
    await page.getByRole('button', { name: 'Copy AI Prompt' }).press('Enter');
    await expect(page.locator('.sp-article-actions [role="status"]')).toHaveText('AI prompt copied to clipboard');
  });

  test('heading anchors are named links and headings keep their own names', async ({ page }) => {
    await page.goto(POST);
    const heading = page.locator('.sp-prose h2[id]').first();
    const text = collapse((await heading.textContent())!);
    await expect(heading).toHaveAccessibleName(text);
    const anchor = page.getByRole('link', { name: `Link to section: ${text}` });
    await anchor.focus();
    await expect(anchor).toHaveCSS('opacity', '1');
  });

  test('tables have header scopes and a caption; only scrolling boxes are regions', async ({ page, isMobile }) => {
    await page.goto(`${FIXTURE}/engineering/sample-series/first-part/`);
    await expect(page.locator('table caption')).toHaveText('Latency budget by tier');
    await expect(page.locator('thead th[scope="col"]')).toHaveCount(4);
    await expect(page.locator('pre', { hasText: 'veryLongFunctionName' })).toHaveAccessibleName('Code: ts');
    const short = page.locator('pre', { hasText: 'echo short' });
    await expect(short).not.toHaveAttribute('tabindex', /.*/);
    const table = page.locator('.sp-table-wrap');
    if (isMobile) await expect(table).toHaveAttribute('tabindex', '0');
    else await expect(table).not.toHaveAttribute('tabindex', /.*/);
    await expect(page.locator('aside[role="note"] .sp-alert-title')).toHaveCount(8);
  });

  test('alerts are named by their title; a lone bold first paragraph replaces it', async ({ page }) => {
    await page.goto(`${FIXTURE}/engineering/sample-series/first-part/`);
    await expect(page.locator('.sp-alert-title')).toHaveText([
      'Note',
      'Tip',
      'Important',
      'Warning',
      'Caution',
      'Sujeet’s Notes',
      'Warning',
      'Tip',
    ]);
    const custom = page.getByRole('note', { name: 'Sujeet’s Notes', exact: true });
    await expect(custom).toHaveClass(/sp-alert-note/);
    await expect(custom.getByText('Sujeet’s Notes')).toHaveCount(1);
    await expect(custom.getByRole('link')).toHaveAccessibleName('link to the notes');
    await expect(page.locator('.sp-alert-warning strong', { hasText: 'stays the body' })).toHaveCount(1);
    await expect(page.locator('.sp-alert-tip strong', { hasText: 'Bold lead' })).toHaveCount(1);
  });

  test('nav marks the current page and section', async ({ page }) => {
    await page.goto('/engineering/');
    await expect(page.locator('#sp-nav a[href="/engineering/"]')).toHaveAttribute('aria-current', 'page');
    await page.goto(POST);
    await expect(page.locator('#sp-nav a[href="/engineering/"]')).toHaveAttribute('aria-current', 'true');
  });

  test('every page type has its own title', async ({ request }) => {
    const urls = ['/', '/engineering/', POST, '/about/', '/drafts/', '/404.html'];
    const titles = await Promise.all(urls.map(async (u) => /<title>(.*?)<\/title>/.exec(await (await request.get(u)).text())![1]));
    expect(new Set(titles).size).toBe(urls.length);
  });
});

test.describe('section menu', () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'the header shows the section links on wide screens'));

  test('opens from the keyboard, Escape and leaving it close it', async ({ page }) => {
    await page.goto('/');
    await waitForShortcuts(page);
    const toggle = page.getByRole('button', { name: 'Sections menu' });
    const link = page.locator('#sp-nav').getByRole('link', { name: 'Engineering' });
    await expect(link).toBeHidden();
    await toggle.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(link).toBeHidden();
    await expect(toggle).toBeFocused();

    await toggle.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    // The menu still works after a client-side navigation.
    await toggle.click();
    await link.click();
    await expect(page).toHaveURL(/\/engineering\/$/);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(link).toBeVisible();
  });
});

test.describe('reflow and motion', () => {
  for (const url of ['/', POST, `${FIXTURE}/engineering/sample-series/first-part/`]) {
    test(`no horizontal scrolling at 320px: ${url}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(url);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    });
  }

  test('the chapter drawer does not scroll sideways at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(POST);
    await waitForIslands(page);
    await page.getByRole('button', { name: 'Chapters', exact: true }).click();
    const drawer = page.locator('#sp-audio-drawer');
    await expect(drawer).toBeVisible();
    expect(await drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('reduced motion: no smooth scroll, no view-transition animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/engineering/');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
    await page.evaluate(() => {
      const w = window as Window & { __longest?: number; __swapped?: boolean };
      w.__longest = 0;
      const sample = () => {
        for (const a of document.getAnimations()) {
          w.__longest = Math.max(w.__longest!, Number(a.effect?.getComputedTiming().duration) || 0);
        }
        requestAnimationFrame(sample);
      };
      sample();
      document.addEventListener('astro:page-load', () => (w.__swapped = true), { once: true });
    });
    await page.locator(`main h2 a[href="${POST}"]`).click();
    await page.waitForFunction(() => (window as Window & { __swapped?: boolean }).__swapped === true);
    expect(await page.evaluate(() => (window as Window & { __longest?: number }).__longest)).toBeLessThanOrEqual(1);
  });
});
