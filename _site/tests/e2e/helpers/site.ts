/**
 * Shared E2E helpers. `test` adds an auto fixture that fails the test on console errors, page errors,
 * failed requests and HTTP >= 400 responses. Call `qa.allow(/pattern/)` before an intentional 404.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { spConfig } from '../../../sp.config';

export { expect };

/** A published post with an inline themed diagram. Update if the post moves. */
export const POST = '/engineering/the-default-heuristic/';
export const PREFS_KEY = spConfig.storageKey;

interface Qa {
  allow(re: RegExp): void;
}

export const test = base.extend<{ qa: Qa }>({
  qa: [
    async ({ page }, use) => {
      const problems: string[] = [];
      const allowed: RegExp[] = [];
      const ok = (s: string) => allowed.some((re) => re.test(s));
      page.on('console', (m) => {
        if (m.type() === 'error' && !ok(m.text())) problems.push(`console: ${m.text()}`);
      });
      page.on('pageerror', (e) => {
        if (!ok(e.message)) problems.push(`pageerror: ${e.message}`);
      });
      page.on('requestfailed', (r) => {
        const why = r.failure()?.errorText ?? '';
        if (!/ERR_ABORTED/.test(why) && !ok(r.url())) problems.push(`requestfailed: ${r.url()} ${why}`);
      });
      page.on('response', (r) => {
        if (r.status() >= 400 && !ok(r.url())) problems.push(`HTTP ${r.status()}: ${r.url()}`);
      });
      await use({ allow: (re) => allowed.push(re) });
      expect(problems, problems.join('\n')).toEqual([]);
    },
    { auto: true },
  ],
});

/** Press a shortcut in sp.config.ts notation: `mod+k`, chords like `g h`, or single keys. */
export async function pressKey(page: Page, combo: string) {
  if (combo.startsWith('mod+')) {
    await page.keyboard.press(`ControlOrMeta+${combo.slice(4)}`);
    return;
  }
  for (const k of combo.split(' ')) await page.keyboard.press(k);
}

/** Move focus off any widget so single-key shortcuts reach the dispatcher. */
export async function blurActive(page: Page) {
  await page.evaluate(() => {
    const a = document.activeElement;
    if (a instanceof HTMLElement || a instanceof SVGElement) a.blur();
  });
}

/** Wait until the keyboard dispatcher is installed and the palette/shortcuts islands have hydrated. */
export async function waitForShortcuts(page: Page) {
  await page.waitForFunction(
    () =>
      (window as Window & { __spDispatcherInstalled?: boolean }).__spDispatcherInstalled === true &&
      Array.from(document.querySelectorAll('astro-island')).every(
        (i) => !/CommandPalette|ShortcutsModal/.test(i.getAttribute('component-url') ?? '') || !i.hasAttribute('ssr'),
      ),
    null,
    { timeout: 15_000 },
  );
}

export async function seedPrefs(page: Page, prefs: Record<string, unknown>) {
  await page.addInitScript(
    ([key, p]) => {
      const cur = JSON.parse(localStorage.getItem(key) || '{}');
      localStorage.setItem(key, JSON.stringify({ ...cur, ...p }));
    },
    [PREFS_KEY, prefs] as const,
  );
}

/** The repo folder of `POST` (tests run from `_site/`). */
export const postPath = (rel: string) => `..${POST}${rel}`;

export const currentSrc = (img: Locator) => img.evaluate((el: HTMLImageElement) => el.currentSrc);

/** Change the theme the way a reader does (the `t` shortcut cycles auto → light → dark). */
export async function setThemeByKey(page: Page, scheme: 'light' | 'dark') {
  await waitForShortcuts(page);
  await blurActive(page);
  for (let i = 0; i < 3; i++) {
    if ((await page.locator('html').getAttribute('data-sp-scheme-pref')) === scheme) return;
    await pressKey(page, 't');
  }
  await expect(page.locator('html')).toHaveAttribute('data-sp-scheme-pref', scheme);
}

/** The test-only content build (tests/fixtures/serve.mjs), on its own port (see playwright.config.ts). */
export const FIXTURE = 'http://localhost:4323';

/** One of each page type. */
export const PAGES = {
  home: '/',
  section: '/engineering/',
  post: POST,
  about: '/about/',
  drafts: '/drafts/',
  notFound: '/404.html',
  series: `${FIXTURE}/engineering/sample-series/`,
  seriesPost: `${FIXTURE}/engineering/sample-series/first-part/`,
  fixtureDrafts: `${FIXTURE}/drafts/`,
} as const;

/** Every island has hydrated (the audio player and copy button are `client:idle`). */
export async function waitForIslands(page: Page) {
  await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0, null, { timeout: 15_000 });
}
