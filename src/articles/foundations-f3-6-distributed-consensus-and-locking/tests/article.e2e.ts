import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f3-6-distributed-consensus-and-locking';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations f3.6: distributed consensus and locking', () => {
  test('SEO metadata, Pagefind body, zero draft badge, and required headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });

    await expect(page.locator('main[data-pagefind-body]')).toBeVisible();
    await expect(page.locator('.sp-draft-badge')).toHaveCount(0);
    await expect(page.getByText(/Planning status|Draft status/i)).toHaveCount(0);

    for (const heading of [
      'Core argument',
      'Why consensus exists: FLP, safety vs liveness, and quorum math',
      'Raft mechanics',
      'Protocol family: Paxos, Multi-Paxos, Flexible Paxos, Zab, and BFT',
      'Interactive lab: Quorum, Split-Brain & Fencing Token Simulator',
      'Distributed locking: efficiency vs correctness, leases, and fencing tokens',
      'The Redlock debate: Kleppmann vs Antirez',
      'Implementation paths compared',
      'Northloom decision frame: inventory reservation, cron leader, and SKU lock',
      'Failure modes, rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('Raft Quorum Simulator models N=3/5/7 majority, outages, and partition split-brain prevention', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-consensus-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-consensus-lab]');

    await expect(lab).toHaveAttribute('data-sp-active-tab', 'raft-quorum');
    await expect(lab).toHaveAttribute('data-sp-cluster-size', '5');
    await expect(lab).toHaveAttribute('data-sp-quorum-state', 'healthy');
    await expect(lab.locator('[data-sp-metric="quorum-required"]')).toHaveText('3 of 5');
    await expect(lab.locator('[data-sp-metric="fault-tolerance"]')).toHaveText('2 crashes');
    await expect(lab.locator('[data-sp-metric="write-status"]')).toHaveText('Writes accepted');

    // Crash 2 nodes -> still quorum (3 of 5)
    await lab.locator('[data-sp-node="N4"]').click();
    await lab.locator('[data-sp-node="N5"]').click();
    await expect(lab).toHaveAttribute('data-sp-quorum-state', 'healthy');
    await expect(lab.locator('[data-sp-metric="leader-eligibility"]')).toHaveText('Can elect leader');

    // Crash 3rd node -> loses quorum, halted
    await lab.locator('[data-sp-node="N3"]').click();
    await expect(lab).toHaveAttribute('data-sp-quorum-state', 'halted');
    await expect(lab.locator('[data-sp-metric="leader-eligibility"]')).toContainText('No quorum');
    await expect(lab.locator('[data-sp-metric="write-status"]')).toHaveText('Cluster halted');

    // Switch to N=7 -> majority 4 of 7, then enable network partition split
    await lab.getByRole('button', { name: 'N = 7' }).click();
    await expect(lab).toHaveAttribute('data-sp-cluster-size', '7');
    await expect(lab.locator('[data-sp-metric="quorum-required"]')).toHaveText('4 of 7');

    await lab.getByLabel(/Network partition split/i).check();
    await expect(lab).toHaveAttribute('data-sp-partition', 'on');
    await expect(lab).toHaveAttribute('data-sp-quorum-state', 'split-majority');
    await expect(lab.locator('[data-sp-partition-zone="A"]')).toHaveAttribute('data-sp-zone-quorum', 'true');
    await expect(lab.locator('[data-sp-partition-zone="B"]')).toHaveAttribute('data-sp-zone-quorum', 'false');
    await expect(lab.locator('[data-sp-metric="write-status"]')).toHaveText('Minority writes rejected');

    // Crash 1 node in Partition A (4 -> 3) -> neither side holds majority
    await lab.locator('[data-sp-node="N1"]').click();
    await expect(lab).toHaveAttribute('data-sp-quorum-state', 'halted');
    await expect(lab.locator('[data-sp-partition-zone="A"]')).toHaveAttribute('data-sp-zone-quorum', 'false');
    await expect(lab.locator('[data-sp-metric="write-status"]')).toHaveText('Cluster halted');
  });

  test('Lock Lease & Fencing Token Trace switches via keyboard tab and contrasts fenced vs unfenced zombie writes', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-consensus-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-consensus-lab]');

    // Switch tab via ArrowRight on role="tab"
    const raftTab = lab.getByRole('tab', { name: 'Raft Quorum Simulator' });
    await raftTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(lab).toHaveAttribute('data-sp-active-tab', 'fencing-trace');

    // Default: GC pause ON (15s >= 10s TTL), fencing ON -> stale token 33 rejected
    await expect(lab).toHaveAttribute('data-sp-gc-pause', 'on');
    await expect(lab).toHaveAttribute('data-sp-fencing', 'on');
    await expect(lab).toHaveAttribute('data-sp-lock-verdict', 'rejected-safe');
    await expect(lab.locator('[data-sp-metric="fencing-verdict"]')).toHaveText('Rejected (safe)');
    await expect(lab.locator('[data-sp-metric="highest-token"]')).toHaveText('34');
    await expect(lab.locator('[data-sp-metric="stored-value"]')).toContainText('order-202');

    // Disable storage fencing check -> zombie Holder A overwrites Holder B
    await lab.getByLabel(/Storage checks fencing token/i).uncheck();
    await expect(lab).toHaveAttribute('data-sp-fencing', 'off');
    await expect(lab).toHaveAttribute('data-sp-lock-verdict', 'corrupted');
    await expect(lab.locator('[data-sp-metric="fencing-verdict"]')).toHaveText('Data corrupted');
    await expect(lab.locator('[data-sp-metric="stored-value"]')).toContainText('OVERWRITTEN');

    // Re-enable fencing, then disable GC pause -> safe within lease
    await lab.getByLabel(/Storage checks fencing token/i).check();
    await expect(lab).toHaveAttribute('data-sp-lock-verdict', 'rejected-safe');
    await lab.getByLabel(/GC pause on Lock Holder A/i).uncheck();
    await expect(lab).toHaveAttribute('data-sp-gc-pause', 'off');
    await expect(lab).toHaveAttribute('data-sp-lock-verdict', 'safe-within-lease');
    await expect(lab.locator('[data-sp-metric="fencing-verdict"]')).toHaveText('Safe (within lease)');
  });
});
