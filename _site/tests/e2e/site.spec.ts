import { test, expect, POST } from './helpers/site';

test.describe('site shell and posts', () => {
  test('home: no WIP banner, section nav from content, About and Notes in the footer', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/work in progress/i)).toHaveCount(0);
    // The header nav is hidden below 600px (sections stay reachable from the home page and the palette).
    const nav = page.locator('nav.sp-nav');
    await expect(nav.locator('a[href="/engineering/"]')).toHaveText('Engineering');
    await expect(nav.locator('a[href="/about/"]')).toHaveCount(0);
    const footer = page.getByRole('navigation', { name: 'Elsewhere' });
    await expect(footer.getByRole('link', { name: 'About' })).toBeVisible();
    await expect(footer.getByRole('link', { name: 'Notes' })).toBeVisible();
    await expect(page.locator(`a[href="${POST}"]`).first()).toBeVisible();
  });

  test('section page lists the post', async ({ page }) => {
    await page.goto('/engineering/');
    await expect(page.locator(`main a[href="${POST}"]`).first()).toBeVisible();
  });

  test('post: one h1 (leading Markdown H1 stripped), breadcrumbs, indexable', async ({ page }) => {
    await page.goto(POST);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Engineering' })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://sujeet.pro${POST}`);
  });

  test('post files are mirrored: raw index.md, _assets and llms.txt; .gen is not served', async ({ request }) => {
    const md = await request.get(`${POST}index.md`);
    expect(md.status()).toBe(200);
    expect(await md.text()).toMatch(/^---\n/);
    const page = await request.get(POST);
    const img = /src="([^"]*\/_assets\/_opt\/[^"]+\.webp)"/.exec(await page.text())?.[1];
    expect((await request.get(img!)).headers()['content-type']).toBe('image/webp');
    // Originals stay where GitHub-relative links point.
    expect((await request.get(`${POST}_assets/default-heuristic-matrix.desktop.dark.png`)).status()).toBe(200);
    const llms = await request.get(`${POST}llms.txt`);
    expect(llms.status()).toBe(200);
    expect((await request.get(`${POST}.gen/source.json`)).status()).toBe(404);
  });

  test('site llms.txt lists published posts only', async ({ request }) => {
    const txt = await (await request.get('/llms.txt')).text();
    expect(txt).toContain(`https://sujeet.pro${POST}`);
  });

  test('drafts page is noindex and not linked from the home page', async ({ page }) => {
    await page.goto('/drafts/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await page.goto('/');
    await expect(page.locator('a[href="/drafts/"]')).toHaveCount(0);
  });

  test('unknown URL renders the 404 page', async ({ page, qa }) => {
    qa.allow(/does-not-exist|status of 404/);
    const res = await page.goto('/does-not-exist/');
    expect(res?.status()).toBe(404);
  });
});
