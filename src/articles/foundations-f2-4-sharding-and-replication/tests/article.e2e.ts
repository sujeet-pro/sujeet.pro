import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f2-4-sharding-and-replication';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f2.4: sharding and replication', () => {
  test('publishes valid SEO metadata, Pagefind body, and core headings without draft banner', async ({ page }) => {
    await page.goto(URL_PATH);

    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.locator('main[data-pagefind-body]')).toHaveCount(1);
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.locator('.sp-article-body')).not.toContainText('Planning status:');
    await expect(page.locator('.sp-article-body')).not.toContainText('Draft status:');
    await expect(
      page.locator('.sp-article-body').getByRole('heading', { name: 'Summary', exact: true }),
    ).toHaveCount(0);

    const expectedHeadings = [
      'Decision brief',
      'Northloom capacity math and right-sized baseline',
      'Replication topologies',
      'Replication lag and consistency anomalies',
      'Sharding and partitioning strategies',
      'Interactive partition ring and replication quorum explorer',
      'Shard-key design, hot keys, and salting',
      'Cross-shard queries, joins, and transactions',
      'Resharding and rebalancing',
      'Consensus protocols in practice',
      'Failure modes, failover budgets, and recovery',
      'Phased evolution, rollout, and rollback',
      'Day-2 observability and runbooks',
      'Glossary',
      'References',
    ];
    for (const heading of expectedHeadings) {
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
  });

  test('ShardingLab supports keyboard tabs, consistent-hashing ring math, and quorum outages', async ({ page }) => {
    await page.goto(URL_PATH);

    const lab = page.locator('[data-sp-sharding-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-sharding-lab]');

    const ringTab = lab.getByRole('tab', { name: 'Consistent Hashing Ring' });
    const quorumTab = lab.getByRole('tab', { name: 'Replication Quorum (N, W, R)' });
    const ringPanel = lab.locator('[data-sp-ring-panel]');
    const quorumPanel = lab.locator('[data-sp-quorum-panel]');
    const ringStatus = lab.locator('[data-sp-ring-status]');
    const quorumStatus = lab.locator('[data-sp-quorum-status]');

    await expect(ringTab).toHaveAttribute('aria-selected', 'true');
    await expect(quorumTab).toHaveAttribute('aria-selected', 'false');
    await expect(ringStatus).toHaveAttribute('aria-live', 'polite');
    await expect(quorumStatus).toHaveAttribute('aria-live', 'polite');

    // Default ring: N=4, add 1 shard -> consistent hashing moves far fewer keys than hash % N
    const ringMovedAdd = Number(await ringPanel.getAttribute('data-sp-ring-moved'));
    const modMovedAdd = Number(await ringPanel.getAttribute('data-sp-modulo-moved'));
    expect(ringMovedAdd).toBeGreaterThan(0);
    expect(modMovedAdd).toBeGreaterThan(ringMovedAdd);

    // Toggle Remove 1 shard and Baseline
    await lab.locator('[data-sp-ring-action-btn="remove"]').click();
    await expect(ringPanel).toHaveAttribute('data-sp-active-shards', '3');
    const ringMovedRm = Number(await ringPanel.getAttribute('data-sp-ring-moved'));
    const modMovedRm = Number(await ringPanel.getAttribute('data-sp-modulo-moved'));
    expect(modMovedRm).toBeGreaterThan(ringMovedRm);

    await lab.locator('[data-sp-ring-action-btn="baseline"]').click();
    await expect(ringPanel).toHaveAttribute('data-sp-ring-moved', '0');

    // Number input string-draft clamps on blur (shards 3..8, vnodes 1..8)
    const shardsInput = lab.locator('[data-sp-ring-shards-input]');
    await shardsInput.fill('99');
    await shardsInput.blur();
    await expect(shardsInput).toHaveValue('8');
    await expect(ringPanel).toHaveAttribute('data-sp-base-shards', '8');

    const vnodesInput = lab.locator('[data-sp-ring-vnodes-input]');
    await vnodesInput.fill('0');
    await vnodesInput.blur();
    await expect(vnodesInput).toHaveValue('1');
    await expect(ringPanel).toHaveAttribute('data-sp-vnodes', '1');

    // Keyboard tab navigation (ArrowRight, ArrowLeft, End, Home)
    await ringTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(quorumTab).toHaveAttribute('aria-selected', 'true');
    await expect(quorumTab).toBeFocused();
    await expect(quorumPanel).toBeVisible();

    await page.keyboard.press('ArrowLeft');
    await expect(ringTab).toHaveAttribute('aria-selected', 'true');
    await expect(ringTab).toBeFocused();

    await page.keyboard.press('End');
    await expect(quorumTab).toHaveAttribute('aria-selected', 'true');

    // Tab 2: default N=3, W=2, R=2 -> overlap PASS, writes & reads available
    await expect(quorumPanel).toHaveAttribute('data-sp-n', '3');
    await expect(quorumPanel).toHaveAttribute('data-sp-w', '2');
    await expect(quorumPanel).toHaveAttribute('data-sp-r', '2');
    await expect(quorumPanel).toHaveAttribute('data-sp-overlap', 'true');
    await expect(quorumPanel).toHaveAttribute('data-sp-writes-available', 'true');
    await expect(quorumPanel).toHaveAttribute('data-sp-reads-available', 'true');

    // Toggle leader outage: leaderless stays available (2/3 >= 2), single-leader blocks writes
    await lab.locator('[data-sp-toggle-leader]').click();
    await expect(quorumPanel).toHaveAttribute('data-sp-leader-down', 'true');
    await expect(quorumPanel).toHaveAttribute('data-sp-writes-available', 'true');
    await expect(quorumStatus).toContainText('losing N1 (leader) halts writes');

    // Toggle second outage (replica N3): 1/3 healthy < W=2 & R=2 -> unavailable
    await lab.locator('[data-sp-toggle-replica]').click();
    await expect(quorumPanel).toHaveAttribute('data-sp-writes-available', 'false');
    await expect(quorumPanel).toHaveAttribute('data-sp-reads-available', 'false');

    // Switch preset to No overlap (3/1/1) -> resets nodes, overlap FAIL
    await lab.locator('[data-sp-quorum-preset="unsafe"]').click();
    await expect(quorumPanel).toHaveAttribute('data-sp-overlap', 'false');
    await expect(quorumStatus).toContainText('does NOT hold');

    // N input clamps on blur (3..7)
    const nInput = lab.locator('[data-sp-quorum-n-input]');
    await nInput.fill('99');
    await nInput.blur();
    await expect(nInput).toHaveValue('7');
    await expect(quorumPanel).toHaveAttribute('data-sp-n', '7');

    // Home key returns to Ring tab
    await quorumTab.focus();
    await page.keyboard.press('Home');
    await expect(ringTab).toHaveAttribute('aria-selected', 'true');
  });
});
