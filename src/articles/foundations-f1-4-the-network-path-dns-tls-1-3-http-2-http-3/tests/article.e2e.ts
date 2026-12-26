import { test, expect, assertSeo, waitForHydration, SITE } from '../../../../tests/e2e/helpers/qa-audit';

const SLUG = 'foundations-f1-4-the-network-path-dns-tls-1-3-http-2-http-3';
const URL_PATH = `/${SLUG}/`;

test.describe('foundations F1.4: The network path: DNS, TLS 1.3, HTTP/2, HTTP/3', () => {
  test('SEO metadata, Pagefind indexing marker, and core headings', async ({ page }) => {
    await page.goto(URL_PATH);
    await assertSeo(page, { canonical: `${SITE}${URL_PATH}`, noindex: false });
    await expect(page.locator('[data-pagefind-body]')).toBeVisible();

    for (const heading of [
      'Decision brief and mental model',
      'Northloom decision frame and request math',
      'DNS: resolution path, caching, TTLs, Anycast, and modern extensions',
      'Transport and TLS 1.3: TCP slow start, 1-RTT, 0-RTT, and HTTPS hardening',
      'HTTP/1.1 to HTTP/2 to HTTP/3 and QUIC',
      'Protocol discovery: HTTPS records, Alt-Svc, and UDP fallback',
      'Interactive lab: handshake and RTT path simulator',
      'Failure modes, incidents, and operational traps',
      'Rollout, rollback, and day-2 observability',
      'Glossary',
      'References',
    ]) {
      await expect(page.getByRole('heading', { name: new RegExp(heading, 'i') }).first()).toBeVisible();
    }
  });

  test('NetworkPathLab: protocol stack, connection state, DNS cache, packet loss, and RTT slider', async ({ page }) => {
    await page.goto(URL_PATH);
    const lab = page.locator('[data-sp-network-lab]');
    await lab.scrollIntoViewIfNeeded();
    await waitForHydration(page, '[data-sp-network-lab]');

    const summary = lab.locator('[data-sp-net-summary]');
    const totalRtts = lab.locator('[data-sp-net-total-rtts]');
    const totalMs = lab.locator('[data-sp-net-total-ms]');
    const stalledCount = lab.locator('[data-sp-net-stalled-count]');

    // Default: HTTP/2 + TLS 1.3, Cold, DNS Cached, Loss 0%, 40 ms base RTT -> 3 RTT / 120 ms
    await expect(totalRtts).toContainText('3 RTT');
    await expect(totalMs).toContainText('120 ms');
    await expect(stalledCount).toContainText('0 / 3');
    await expect(summary).toContainText('Replay-safe');

    // Toggle DNS Cold -> +3 RTT (total 6 RTT / 240 ms)
    await lab.locator('[data-sp-net-dns="cold"]').click();
    await expect(totalRtts).toContainText('6 RTT');
    await expect(totalMs).toContainText('240 ms');

    // Back to DNS Cached -> 3 RTT
    await lab.locator('[data-sp-net-dns="cached"]').click();
    await expect(totalRtts).toContainText('3 RTT');

    // Single packet loss on HTTP/2 -> TCP HoL blocks all 3 streams (+1 RTT -> 4 RTT)
    await lab.locator('[data-sp-net-loss="single-loss"]').click();
    await expect(totalRtts).toContainText('4 RTT');
    await expect(stalledCount).toContainText('3 / 3');
    await expect(lab.locator('[data-sp-net-stream="Stream 3 (B)"]')).toHaveAttribute('data-sp-net-stream-status', 'stalled');
    await expect(lab.locator('[data-sp-net-stream="Stream 5 (C)"]')).toHaveAttribute('data-sp-net-stream-status', 'stalled');

    // Switch to HTTP/3 + QUIC with single packet loss -> 1 RTT handshake + 1 RTT req + 1 RTT loss = 3 RTT; only Stream A delayed
    await lab.locator('[data-sp-net-protocol="http3-quic"]').click();
    await expect(totalRtts).toContainText('3 RTT');
    await expect(stalledCount).toContainText('1 / 3');
    await expect(lab.locator('[data-sp-net-stream="Stream 4 (B)"]')).toHaveAttribute('data-sp-net-stream-status', 'delivered');
    await expect(lab.locator('[data-sp-net-stream="Stream 8 (C)"]')).toHaveAttribute('data-sp-net-stream-status', 'delivered');

    // Clear loss, select 0-RTT Early Data on HTTP/3 -> 1 RTT total, replay risk active
    await lab.locator('[data-sp-net-loss="none"]').click();
    await lab.locator('[data-sp-net-conn="0rtt"]').click();
    await expect(totalRtts).toContainText('1 RTT');
    await expect(summary).toContainText('Replay risk: 0-RTT early data active');
    await expect(lab.locator('[data-sp-net-security]')).toContainText('NOT forward secret');

    // Switch to HTTP/1.1 + TLS 1.2 -> 0-RTT button disabled, falls back to warm (3 RTT, replay-safe)
    await lab.locator('[data-sp-net-protocol="http1-tls12"]').click();
    await expect(lab.locator('[data-sp-net-conn="0rtt"]')).toBeDisabled();
    await expect(totalRtts).toContainText('3 RTT');
    await expect(summary).toContainText('Replay-safe');

    // Cold HTTP/1.1 + TLS 1.2 -> 4 RTT (1 TCP + 2 TLS + 1 HTTP), adjust RTT slider to 100 ms -> 400 ms
    await lab.locator('[data-sp-net-conn="cold"]').click();
    await expect(totalRtts).toContainText('4 RTT');
    await lab.locator('[data-sp-net-rtt-slider]').fill('100');
    await expect(totalMs).toContainText('400 ms');
  });
});
