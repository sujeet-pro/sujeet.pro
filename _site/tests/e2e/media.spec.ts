import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { test, expect, POST, currentSrc, seedPrefs, setThemeByKey } from './helpers/site';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Every real post whose frontmatter lists notes, drafts included. */
function postsWithNotes() {
  return fs
    .globSync('{engineering,leadership,life,fiction,tom}/**/index.md', { cwd: repoRoot })
    .sort()
    .flatMap((file) => {
      const data = parseFrontmatter(fs.readFileSync(path.join(repoRoot, file), 'utf8')).frontmatter;
      if (!data.notes) return [];
      const url = `/${path.dirname(file).split(path.sep).join('/')}/`;
      return [{ url, published: data.status === 'published', notes: data.notes as { url: string; title: string }[] }];
    });
}

/** Media blocks render only when linked in frontmatter; these tests adapt to what the post links. */
test.describe('linked media', () => {
  test('cover: themed picture, high priority, when linked', async ({ page }) => {
    await seedPrefs(page, { scheme: 'light' });
    await page.goto(POST);
    const img = page.locator('.sp-article-cover img');
    if ((await img.count()) === 0) test.skip(true, 'post has no linked cover');
    await expect(img).toHaveAttribute('fetchpriority', 'high');
    await expect(img).not.toHaveAttribute('loading', 'lazy');
    await expect(img).toHaveAttribute('alt', /.+/);
    await expect.poll(() => currentSrc(img)).toMatch(/cover\.(desktop|mobile)\.light-/);
    await setThemeByKey(page, 'dark');
    await expect.poll(() => currentSrc(img)).toMatch(/cover\.(desktop|mobile)\.dark-/);
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[name="twitter:image:alt"]')).toHaveCount(1);
  });

  for (const { url, published, notes } of postsWithNotes()) {
    test(`Sujeet's Notes panel links every frontmatter note: ${url}`, async ({ page }) => {
      await page.goto(url);
      // The site's typography turns the apostrophe into a curly one.
      const panel = page.getByRole('note', { name: 'Sujeet’s Notes', exact: true });
      await expect(panel).toHaveAttribute('aria-labelledby', /.+/);
      await expect(panel.locator('.sp-alert-title')).toHaveText('Sujeet’s Notes');
      const hrefs = await panel.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
      expect(hrefs.sort()).toEqual(notes.map((n) => n.url).sort());
      if (!published) return;
      const own = await (await page.request.get(`${url}llms.txt`)).text();
      const site = await (await page.request.get('/llms.txt')).text();
      for (const note of notes) {
        expect(own).toContain(`- [${note.title}](${note.url})`);
        expect(site).toContain(`[${note.title}](${note.url})`);
      }
    });
  }

  test('PDF link downloads a PDF when linked', async ({ page, request }) => {
    await page.goto(POST);
    const link = page.locator('[data-sp-pdf-link]');
    if ((await link.count()) === 0) test.skip(true, 'post has no linked PDF');
    const res = await request.get((await link.getAttribute('href'))!);
    expect(res.status()).toBe(200);
    expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-');
  });

  test('audio: Listen opens the player with chapters when linked', async ({ page }) => {
    await page.goto(POST);
    const listen = page.locator('[data-sp-audio-listen]');
    if ((await listen.count()) === 0) test.skip(true, 'post has no linked audio');
    await expect(listen).toHaveAccessibleDescription('AI narrated in Sujeet’s voice');
    await listen.click();
    const bar = page.locator('[data-sp-audio-player]');
    await expect(bar).toBeVisible();
    await expect(bar.locator('audio')).toHaveAttribute('src', /_assets\/audio\/episode\.mp3$/);
  });
});
