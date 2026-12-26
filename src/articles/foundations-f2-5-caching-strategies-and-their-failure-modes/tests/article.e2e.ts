import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f2-5-caching-strategies-and-their-failure-modes';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f2.5: caching strategies and their failure modes', () => {
  test('publishes valid SEO metadata, Pagefind body, and core sections without draft banner', async ({ page }) => {
    await page.goto(URL_PATH);

    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.locator('main[data-pagefind-body]')).toHaveCount(1);
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.locator('.sp-article-body')).not.toContainText('Planning status:');

    const expectedHeadings = [
      'Decision brief',
      'Mental model and locality',
      'Northloom design frame and traffic arithmetic',
      'Caching topologies and storage engines',
      'Read and write patterns',
      'Invalidation and HTTP/CDN separation',
      'Eviction policies and memory mechanics',
      'Failure modes',
      'Mitigations',
      'Interactive cache failure simulator',
      'Production case studies',
      'Decision matrix and rollout',
      'Day-2 observability',
      'Glossary',
      'References',
    ];
    for (const heading of expectedHeadings) {
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
  });

  test('interactive Cache Failure Mode & Mitigation Simulator handles scenarios, mitigations, and write races', async ({ page }) => {
    await page.goto(URL_PATH);

    const lab = page.locator('[data-sp-cache-failure-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-cache-failure-lab]');

    const summary = lab.locator('[data-sp-cfl-summary]');
    await expect(summary).toHaveAttribute('aria-live', 'polite');

    // Default: Thundering Herd without mitigations -> 500 origin queries, Critical
    await expect(lab).toHaveAttribute('data-sp-scenario', 'thundering-herd');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'critical');
    await expect(lab.locator('[data-sp-metric="origin-queries"]')).toHaveText('500');

    // Enable singleflight -> collapses to 10 (1 per app pod) -> Safe
    await lab.locator('[data-sp-mitigation="singleflight"]').check();
    await expect(lab.locator('[data-sp-metric="origin-queries"]')).toHaveText('10');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'safe');

    // Switch to TTL Avalanche (1,000 keys) -> singleflight alone still Critical (2,000 req/s)
    await lab.locator('[data-sp-scenario-btn="ttl-avalanche"]').click();
    await expect(lab).toHaveAttribute('data-sp-scenario', 'ttl-avalanche');
    await expect(lab.locator('[data-sp-metric="origin-queries"]')).toHaveText('2,000');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'critical');

    // Enable TTL jitter -> drops to 18 req/s -> Safe
    await lab.locator('[data-sp-mitigation="ttl-jitter"]').check();
    await expect(lab.locator('[data-sp-metric="origin-queries"]')).toHaveText('18');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'safe');

    // Switch to Cache Penetration -> without Bloom filter, Critical (400 origin queries)
    await lab.locator('[data-sp-scenario-btn="cache-penetration"]').click();
    await expect(lab.locator('[data-sp-metric="origin-queries"]')).toHaveText('400');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'critical');

    // Enable Bloom filter -> with singleflight active, drops to 2 false-positive queries -> Safe
    await lab.locator('[data-sp-mitigation="negative-bloom"]').check();
    await expect(lab.locator('[data-sp-metric="origin-queries"]')).toHaveText('2');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'safe');

    // Switch to Hot Key spike -> L2 shard saturated at 200% even with singleflight
    await lab.locator('[data-sp-scenario-btn="hot-key"]').click();
    await expect(lab.locator('[data-sp-metric="shard-load"]')).toHaveText('200%');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'critical');

    // Enable L1 near-cache -> shard load drops to 5% -> Safe
    await lab.locator('[data-sp-mitigation="l1-hot-key"]').check();
    await expect(lab.locator('[data-sp-metric="shard-load"]')).toHaveText('5%');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'safe');

    // Switch to Concurrent Read-Miss / Write Race -> update-after-write is stale
    await lab.locator('[data-sp-scenario-btn="write-race"]').click();
    await expect(lab).toHaveAttribute('data-sp-race', 'stale');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'critical');

    // Delete-after-write narrows to race window open (Degraded)
    await lab.locator('[data-sp-write-policy="delete-after-write"]').check();
    await expect(lab).toHaveAttribute('data-sp-race', 'narrow-window');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'degraded');

    // Lease/version check closes the race -> Fresh (v2) (Safe)
    await lab.locator('[data-sp-write-policy="lease-versioned"]').check();
    await expect(lab).toHaveAttribute('data-sp-race', 'fresh');
    await expect(lab).toHaveAttribute('data-sp-verdict', 'safe');

    // Numeric input draft state handles clearing without NaN
    const concInput = lab.locator('[data-sp-input="concurrent"]');
    await concInput.fill('');
    await expect(lab).toContainText('Using last valid: 500');

    // Reset returns to thundering-herd defaults
    await lab.locator('[data-sp-reset]').click();
    await expect(lab).toHaveAttribute('data-sp-scenario', 'thundering-herd');
    await expect(lab.locator('[data-sp-metric="origin-queries"]')).toHaveText('500');
  });
});
