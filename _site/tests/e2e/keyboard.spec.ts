import { test, expect, POST, PREFS_KEY, blurActive, pressKey, seedPrefs, waitForShortcuts } from './helpers/site';

const storedPrefs = (page: import('@playwright/test').Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}') as Record<string, unknown>, PREFS_KEY);

test.describe('theme and keyboard', () => {
  test('t cycles auto → light → dark, stores the pref and applies it before first paint', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(POST);
    await waitForShortcuts(page);
    await expect(page.locator('html')).toHaveAttribute('data-sp-scheme', 'light');
    await blurActive(page);
    await pressKey(page, 't');
    await expect(page.locator('html')).toHaveAttribute('data-sp-scheme-pref', 'light');
    await pressKey(page, 't');
    await expect(page.locator('html')).toHaveAttribute('data-sp-scheme', 'dark');
    expect((await storedPrefs(page)).scheme).toBe('dark');

    await page.addInitScript(() => {
      const w = window as Window & { __schemeAtBody?: string | null };
      const mo = new MutationObserver(() => {
        if (document.body && w.__schemeAtBody === undefined) {
          w.__schemeAtBody = document.documentElement.getAttribute('data-sp-scheme');
          mo.disconnect();
        }
      });
      mo.observe(document, { childList: true, subtree: true });
    });
    await page.reload();
    expect(await page.evaluate(() => (window as Window & { __schemeAtBody?: string | null }).__schemeAtBody)).toBe('dark');
  });

  test('page background matches theme.json so images blend in', async ({ page }) => {
    const { spConfig } = await import('../../sp.config');
    const rgb = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
    };
    await seedPrefs(page, { scheme: 'light' });
    await page.goto(POST);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(rgb(spConfig.theme.colors.light.background));
    await page.evaluate(() => document.documentElement.setAttribute('data-sp-scheme', 'dark'));
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(rgb(spConfig.theme.colors.dark.background));
  });

  test('mod+k opens the palette, finds the post, Esc restores focus', async ({ page }) => {
    await page.goto('/');
    await waitForShortcuts(page);
    const trigger = page.locator('[data-sp-open-palette]');
    await trigger.focus();
    await pressKey(page, 'mod+k');
    const input = page.getByPlaceholder(/Search posts/);
    await expect(input).toBeFocused();
    await input.fill('default heuristic');
    await expect(page.locator('.sp-cmd-item', { hasText: 'The Default Heuristic' }).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(input).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('">" shows commands; "dark" runs Theme → Dark', async ({ page }) => {
    await page.goto('/');
    await waitForShortcuts(page);
    await blurActive(page);
    await pressKey(page, '>');
    const input = page.getByPlaceholder(/Search posts/);
    await expect(input).toHaveValue(/^>\s?$/);
    await input.pressSequentially('dark');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-sp-scheme', 'dark');
  });

  test('? opens the shortcuts sheet and focus stays inside it', async ({ page }) => {
    await page.goto('/');
    await waitForShortcuts(page);
    await blurActive(page);
    await pressKey(page, '?');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
    }
  });
});
