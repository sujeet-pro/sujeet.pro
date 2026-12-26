import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';

type LabTab = 'picker' | 'timeline';

type Freshness = 'build-time' | 'periodic' | 'event-driven' | 'per-request' | 'live-client';
type Personalization = 'none' | 'cohort' | 'per-user';
type Interactivity = 'content' | 'few-controls' | 'rich-workspace';
type SeoCriticality = 'critical' | 'low';
type RouteScale = 'small' | 'medium' | 'large';

interface RouteProfile {
  freshness: Freshness;
  personalization: Personalization;
  interactivity: Interactivity;
  seo: SeoCriticality;
  scale: RouteScale;
}

interface Preset extends RouteProfile {
  id: string;
  label: string;
  note: string;
}

interface StrategyDecision {
  id: string;
  name: string;
  secondaryPattern: string;
  cachePolicy: string;
  whyItFits: string[];
  rejected: { strategy: string; reason: string }[];
  scaleBreakpoints: string[];
  guardrailNote: string;
}

const PRESETS: readonly Preset[] = [
  {
    id: 'editorial',
    label: 'Editorial guide / blog',
    note: 'Northloom buying guides and policy pages edited through CMS releases.',
    freshness: 'event-driven',
    personalization: 'none',
    interactivity: 'few-controls',
    seo: 'critical',
    scale: 'small',
  },
  {
    id: 'pdp',
    label: 'Product detail page (PDP)',
    note: 'ASSUMPTION: 20K SKUs / 100K variants; public copy with volatile price and stock.',
    freshness: 'per-request',
    personalization: 'cohort',
    interactivity: 'few-controls',
    seo: 'critical',
    scale: 'large',
  },
  {
    id: 'plp',
    label: 'PLP / Search results',
    note: 'Filterable, sortable catalog queries with inventory badges.',
    freshness: 'per-request',
    personalization: 'cohort',
    interactivity: 'few-controls',
    seo: 'critical',
    scale: 'large',
  },
  {
    id: 'cart-checkout',
    label: 'Cart & checkout',
    note: 'Authenticated or session-bound state with authoritative pricing and mutations.',
    freshness: 'per-request',
    personalization: 'per-user',
    interactivity: 'rich-workspace',
    seo: 'low',
    scale: 'small',
  },
  {
    id: 'admin',
    label: 'Internal merchandising console',
    note: 'Authenticated back-office editor; no public crawl traffic.',
    freshness: 'live-client',
    personalization: 'per-user',
    interactivity: 'rich-workspace',
    seo: 'low',
    scale: 'small',
  },
];

function evaluateRouteProfile(profile: RouteProfile): StrategyDecision {
  const { freshness, personalization, interactivity, seo, scale } = profile;

  // Case 1: Low SEO, rich client workspace, user-specific or live client state -> SSR+client or CSR
  if (seo === 'low' && interactivity === 'rich-workspace' && (freshness === 'live-client' || personalization === 'per-user')) {
    const isCheckoutLike = personalization === 'per-user' && freshness === 'per-request';
    if (isCheckoutLike) {
      return {
        id: 'ssr-plus-client',
        name: 'SSR (per-request) + scoped client state',
        secondaryPattern: 'Optional RSC for server-only validation schemas and payment setup; keep mutations behind authorized endpoints or Server Functions.',
        cachePolicy: 'Cache-Control: private, no-store (never store session-bound HTML or totals in a shared CDN cache).',
        whyItFits: [
          'Delivers authoritative initial state on first request without waiting on a JS-only bootstrap round trip.',
          'Keeps session validation, pricing rules, and sensitive credentials off the browser bundle.',
          'Avoids exposing unindexed workspace markup to unnecessary prerendering pipelines.',
        ],
        rejected: [
          { strategy: 'SSG', reason: 'Cannot pre-render user-specific session state or real-time totals at build time.' },
          { strategy: 'ISR', reason: 'Shared page-level cache risks cross-user leaks for session-bound responses.' },
          { strategy: 'Streaming SSR (wide shell)', reason: 'Transactional totals and form validation errors should not arrive late or shift layout mid-submission.' },
        ],
        scaleBreakpoints: [
          'Per-request origin compute scales linearly with active checkout sessions; isolate read-heavy catalog traffic onto cached tiers.',
          'Third-party payment or shipping calls block TTFB unless decoupled behind explicit client-triggered requests or timeout guards.',
        ],
        guardrailNote: 'Server rendering does not enforce authorization. Validate session ownership and price totals server-side on every mutation.',
      };
    }

    return {
      id: 'csr',
      name: 'CSR (Client-Side Rendering)',
      secondaryPattern: 'Route-level code splitting plus a static CDN-hosted app shell; fetch authenticated data from versioned APIs.',
      cachePolicy: 'Static shell: long-lived immutable hashed assets; API responses: Cache-Control: private, no-store.',
      whyItFits: [
        'Low SEO criticality removes two-wave crawl and social-unfurl exposure.',
        'Browser already owns rich interactive state, filtering, undo stacks, and live updates.',
        'Zero per-request HTML rendering compute; deploys as static files on a CDN.',
      ],
      rejected: [
        { strategy: 'SSG', reason: 'User-specific, live-updating workspaces cannot be frozen at build time.' },
        { strategy: 'ISR', reason: 'Shared cached HTML cannot represent live per-user state.' },
        { strategy: 'Full SSR', reason: 'Adds per-request HTML rendering cost and hydration mismatch risk without SEO payoff.' },
      ],
      scaleBreakpoints: [
        'Single JS bundle grows with every feature until low-powered devices stall on parse and execution; enforce route splitting.',
        'Waterfall API fetches after JS download delay first usable state; prefetch critical queries or move heavy transforms server-side.',
      ],
      guardrailNote: 'Verify mobile/low-CPU INP and memory retention over long sessions; CSR shifts compute cost onto user hardware.',
    };
  }

  // Case 2: Fully public, static or build-time freshness, non-large catalog -> SSG or Static + Islands
  if (personalization === 'none' && freshness === 'build-time' && scale !== 'large') {
    const usesIslands = interactivity !== 'content';
    const isMedium = scale === 'medium';
    const isRichWorkspace = interactivity === 'rich-workspace';
    return {
      id: usesIslands ? 'islands' : 'ssg',
      name: usesIslands ? 'Static + Islands (SSG with selective client JS)' : 'SSG (Static Site Generation)',
      secondaryPattern: isRichWorkspace
        ? 'Prerender the static shell at build time, then mount the rich workspace inside a code-split client island or dedicated app boundary.'
        : usesIslands
          ? 'Prerender the document at build time and attach client:load / client:idle / client:visible only to interactive widgets.'
          : 'Plain HTML/CSS output with zero framework runtime shipped to the browser.',
      cachePolicy: 'HTML: CDN-cached with deploy invalidation; hashed JS/CSS assets: Cache-Control: public, max-age=31536000, immutable.',
      whyItFits: [
        'Content is identical across visitors and changes only on controlled deploys, maximizing cache hit ratio.',
        'Initial HTML contains complete text, links, and metadata for browsers, crawlers, and preview bots.',
        usesIslands
          ? 'Only interactive widgets download and execute JS, limiting main-thread contention for INP.'
          : 'Eliminates per-request compute and hydration work completely.',
      ],
      rejected: [
        { strategy: 'CSR', reason: 'Delays FCP/LCP behind JS download and exposes content to two-wave crawler rendering.' },
        { strategy: 'SSR (per-request)', reason: 'Pays origin compute and dependency risk to reproduce identical static HTML on every request.' },
        { strategy: 'Streaming SSR', reason: 'No slow per-request data dependency exists to justify chunked streaming or proxy configuration.' },
      ],
      scaleBreakpoints: [
        isMedium
          ? 'At medium scale (low thousands of routes), full rebuilds start lengthening CI deploys — adopt incremental/partial builds or prerender priority paths only and defer long-tail routes.'
          : 'At small scale (hundreds of routes), full rebuilds are cheap; build time grows linearly as route count and per-page data queries expand.',
        'If content changes shift from deploys to frequent CMS edits, full rebuilds become the publishing bottleneck — move to on-demand revalidation.',
        ...(isRichWorkspace
          ? ['A rich client workspace ships a larger JS and state-graph bundle; split heavy editor modules and guard INP on low-CPU mobile devices.']
          : []),
      ],
      guardrailNote: isRichWorkspace
        ? 'Rich client workspace JS/state bundle risk: avoid hydrating static chrome alongside the workspace. If widgets share a large state graph, evaluate a dedicated CSR route or explicit RSC boundary.'
        : 'Confirm zero request-time server APIs are accidentally imported on a static-only host.',
    };
  }

  // Case 3: Public, periodic or event-driven freshness, OR large build scale -> ISR / On-demand revalidation
  if (personalization === 'none' && (freshness === 'periodic' || freshness === 'event-driven' || (freshness === 'build-time' && scale === 'large'))) {
    const isIslandsHybrid = interactivity === 'few-controls';
    const isRichWorkspace = interactivity === 'rich-workspace';
    const isMedium = scale === 'medium';
    return {
      id: 'isr',
      name: isRichWorkspace
        ? 'ISR / On-demand revalidation + code-split client workspace'
        : isIslandsHybrid
          ? 'ISR / On-demand revalidation + client islands'
          : 'ISR / On-demand revalidation',
      secondaryPattern: isRichWorkspace
        ? 'Serve the prerendered/revalidated public shell via Next.js use cache + revalidateTag(tag, profile) (or CDN SWR) and lazy-load the rich client workspace JS/state bundle separately.'
        : 'Next.js: use cache + cacheLife + two-argument revalidateTag(tag, profile) or revalidatePath (defer non-hot paths from build). Nuxt 4: routeRules swr/isr. Framework-agnostic alternative: CDN s-maxage + stale-while-revalidate (RFC 5861).',
      cachePolicy: 'Shared public cache with bounded freshness lifetime and stale-while-revalidate semantics; never mix session cookies into the cached HTML.',
      whyItFits: [
        'Avoids full-site rebuilds when only a subset of routes change or when the route count is large.',
        'Delivers complete HTML from cache on steady-state hits with no per-request origin render.',
        freshness === 'event-driven'
          ? 'CMS/catalog webhooks invalidate affected tags or paths without waiting for a full deploy.'
          : 'Time-based revalidation keeps freshness bounded while absorbing traffic bursts at the cache edge.',
      ],
      rejected: [
        { strategy: 'Pure SSG', reason: scale === 'large' ? 'Linear build time across a large route set slows deploys and hotfixes.' : 'Content edits between deploys wait on a full rebuild pipeline.' },
        { strategy: 'CSR', reason: 'Hurts initial LCP and puts SEO-critical HTML behind JS execution.' },
        { strategy: 'Uncached SSR', reason: 'Executes origin rendering repeatedly for identical public output.' },
      ],
      scaleBreakpoints: [
        isMedium
          ? 'Low thousands of routes benefit from selective prerendering of top traffic paths plus lazy on-demand regeneration for tail routes.'
          : scale === 'large'
            ? 'Tens of thousands+ routes must defer non-hot paths from build time and warm high-traffic entries selectively.'
            : 'At small scale (hundreds of routes), verify whether simpler SSG + webhook deploy already meets freshness targets.',
        'Multi-region cache coherence: invalidation or regeneration in one region can leave other regions serving stale entries until propagation completes.',
        'Webhook storms from bulk catalog imports can trigger thundering revalidations; coalesce tag invalidations and verify framework-specific storage semantics.',
        ...(isRichWorkspace
          ? ['Static/ISR HTML only covers first paint; the rich client workspace JS/state bundle still drives parse time and INP across interactions.']
          : []),
      ],
      guardrailNote: isRichWorkspace
        ? 'Static/ISR delivery does not eliminate client runtime cost for a rich workspace JS/state bundle. Keep shell markup outside the hydrated boundary, and document ISR invalidation triggers and failure fallbacks for your host.'
        : 'ISR is a framework/host capability, not a portable HTTP guarantee. Document the exact invalidation trigger, stale window, and render-failure fallback for your host.',
    };
  }

  // Case 4: SEO critical + cohort/per-user personalization OR per-request/live freshness with mostly static shell -> Streaming SSR / PPR / Server Islands
  if (seo === 'critical' && (personalization !== 'none' || freshness === 'per-request' || freshness === 'live-client')) {
    const hasHeavyStaticMajority = interactivity !== 'rich-workspace';
    if (hasHeavyStaticMajority) {
      return {
        id: 'streaming-ppr',
        name: 'Streaming SSR / Partial Prerendering (or Server Islands)',
        secondaryPattern:
          'Serve the shared public shell (headings, description, links, canonical metadata) from cache/prerender; stream or defer only personalized or real-time regions via Suspense (Next.js cacheComponents + partialPrefetching) or Astro server:defer.',
        cachePolicy: 'Public shell: CDN/static cached. Dynamic holes / island endpoints: Cache-Control: private, no-store (never merge personalized responses into the shared shell key).',
        whyItFits: [
          'Keeps primary SEO content, links, and metadata in the initial HTML shell without waiting on the slowest dynamic service.',
          'Isolates volatile stock, pricing, or cohort data so cache keys do not explode across the entire document.',
          'Limits client JS to explicit interactive controls (Client Components or client:* islands), protecting INP.',
        ],
        rejected: [
          { strategy: 'Pure SSG', reason: 'Cannot reflect per-request inventory, pricing, or cohort personalization at HTML delivery.' },
          { strategy: 'Blocking SSR', reason: 'Ties TTFB of the entire response to the slowest backend dependency.' },
          { strategy: 'Pure CSR', reason: 'Exposes SEO-critical catalog/content pages to deferred rendering and empty raw HTML for non-JS crawlers.' },
          { strategy: 'Full-page ISR', reason: 'Page-level shared cache either goes stale for live data or leaks personalized output across visitors.' },
        ],
        scaleBreakpoints: [
          'Proxies or CDNs that buffer responses to compute Content-Length cancel streaming benefits; verify chunk arrival end-to-end with curl --no-buffer.',
          'User-Agent bot fallback (e.g., Next.js dynamic metadata handling) skips the static shell for non-streaming crawlers, pushing bot traffic straight to request-time origin compute.',
          'Reserve explicit layout dimensions for fallbacks to prevent CLS when streamed regions swap in.',
        ],
        guardrailNote: 'Define graceful degradation when a dynamic hole times out or errors after the 200 status headers have already flushed.',
      };
    }
  }

  // Case 5: Remaining dynamic combinations -> SSR (per-request) with RSC / selective hydration
  return {
    id: 'ssr',
    name: 'SSR (per-request) + selective hydration / RSC',
    secondaryPattern:
      'Keep heavy formatting, schemas, and data access in Server Components or server templates; mark only interactive subtrees as Client Components.',
    cachePolicy: personalization === 'none'
      ? 'Shared CDN cache with explicit s-maxage / stale-while-revalidate and minimal Vary headers.'
      : 'Cache-Control: private, no-store (or strictly partitioned edge compute if cohort-keyed with low cardinality).',
    whyItFits: [
      'Matches strict per-request freshness or personalization rules that static builds cannot satisfy.',
      'Delivers complete HTML in the initial response for faster first paint and reliable crawling.',
      'RSC or scoped islands reduce JS shipped to the client compared with hydrating the entire route tree.',
    ],
    rejected: [
      { strategy: 'SSG', reason: 'Freshness or personalization rules invalidate build-time HTML.' },
      { strategy: 'CSR', reason: 'Adds JS bootstrap and API waterfall before primary content paints.' },
      { strategy: 'Unpartitioned ISR', reason: 'Risks serving stale or cross-user responses.' },
    ],
    scaleBreakpoints: [
      'Origin CPU and upstream database/API fan-out scale linearly with uncached requests per minute.',
      'Hydration mismatches on time, locale, or viewport data force React to discard and re-render subtrees client-side.',
    ],
    guardrailNote: 'Audit every prop crossing into Client Components: serialized RSC Flight payloads are visible in browser network traffic.',
  };
}

type StageId = 'build' | 'edge' | 'origin' | 'paint' | 'fetch' | 'hydrate' | 'interactive';
type StageStatus = 'active' | 'blocking' | 'deferred' | 'skipped' | 'streaming';

interface TimelineStage {
  id: StageId;
  label: string;
}

interface TimelineRow {
  id: string;
  name: string;
  shortNote: string;
  stages: Record<StageId, { status: StageStatus; detail: string }>;
}

const TIMELINE_STAGES: readonly TimelineStage[] = [
  { id: 'build', label: 'Build / Deploy' },
  { id: 'edge', label: 'Edge / CDN Cache' },
  { id: 'origin', label: 'Origin HTML' },
  { id: 'paint', label: 'First Paint' },
  { id: 'fetch', label: 'Data Fetch' },
  { id: 'hydrate', label: 'Hydrate / Resume' },
  { id: 'interactive', label: 'Interactive' },
];

function buildTimelineRows(slowDependency: boolean): TimelineRow[] {
  const depTag = slowDependency ? 'Slow dependency stalls this step.' : 'Normal dependency response.';
  return [
    {
      id: 'csr',
      name: 'CSR',
      shortNote: 'Minimal HTML shell; browser downloads JS, fetches data, builds DOM.',
      stages: {
        build: { status: 'active', detail: 'Bundles JS/CSS and emits an empty HTML shell.' },
        edge: { status: 'active', detail: 'Serves static shell and immutable JS chunks.' },
        origin: { status: 'skipped', detail: 'No per-request HTML rendering.' },
        paint: { status: 'deferred', detail: 'Blank shell or spinner until JS executes and renders.' },
        fetch: { status: slowDependency ? 'blocking' : 'active', detail: `Runs in browser after JS boots. ${depTag}` },
        hydrate: { status: 'skipped', detail: 'Browser mounts DOM directly (no server DOM to adopt).' },
        interactive: { status: slowDependency ? 'blocking' : 'deferred', detail: 'Ready once JS executes and critical data arrives.' },
      },
    },
    {
      id: 'ssr-blocking',
      name: 'SSR (blocking)',
      shortNote: 'Server waits for all data, emits complete HTML, browser hydrates full tree.',
      stages: {
        build: { status: 'active', detail: 'Compiles server and client bundles.' },
        edge: { status: 'deferred', detail: 'Passes dynamic or personalized misses to origin.' },
        origin: { status: slowDependency ? 'blocking' : 'active', detail: `Waits for every data fetch before flushing byte 1. ${depTag}` },
        paint: { status: slowDependency ? 'blocking' : 'active', detail: 'Paints complete HTML as soon as response arrives.' },
        fetch: { status: slowDependency ? 'blocking' : 'active', detail: `Executes on server before HTML flush. ${depTag}` },
        hydrate: { status: 'active', detail: 'Re-executes full component tree in browser to attach handlers.' },
        interactive: { status: 'deferred', detail: 'Visible DOM stays inert until hydration finishes.' },
      },
    },
    {
      id: 'ssg',
      name: 'SSG',
      shortNote: 'All HTML generated at build time; CDN serves finished files.',
      stages: {
        build: { status: 'active', detail: 'Fetches data and renders every route to static HTML.' },
        edge: { status: 'active', detail: 'Serves pre-built HTML directly from CDN edge.' },
        origin: { status: 'skipped', detail: 'No request-time origin execution.' },
        paint: { status: 'active', detail: 'Paints complete HTML immediately upon arrival.' },
        fetch: { status: 'skipped', detail: 'Completed at build time; optional client refresh only.' },
        hydrate: { status: 'deferred', detail: 'Zero JS if static; hydrates only if framework runtime is included.' },
        interactive: { status: 'active', detail: 'Immediate for static links/forms; JS controls wait for hydration.' },
      },
    },
    {
      id: 'streaming-ssr',
      name: 'Streaming SSR',
      shortNote: 'Shell flushes early; Suspense boundaries stream out of order as data resolves.',
      stages: {
        build: { status: 'active', detail: 'Compiles shell, Suspense boundaries, and client chunks.' },
        edge: { status: 'streaming', detail: 'Must forward chunked responses without buffering.' },
        origin: { status: 'streaming', detail: 'Flushes shell onShellReady; streams late chunks after.' },
        paint: { status: 'active', detail: 'Paints shell and reserved fallbacks without waiting on slow data.' },
        fetch: { status: slowDependency ? 'streaming' : 'active', detail: slowDependency ? 'Slow boundary streams later with inline swap script.' : 'Fast boundaries resolve inline during stream.' },
        hydrate: { status: 'streaming', detail: 'Selective hydration prioritizes Suspense boundaries on interaction.' },
        interactive: { status: 'streaming', detail: 'Shell interactive while deferred sections finish streaming.' },
      },
    },
    {
      id: 'islands',
      name: 'Islands (Astro-style)',
      shortNote: 'Static HTML shell; explicit client:* islands hydrate independently.',
      stages: {
        build: { status: 'active', detail: 'Renders static HTML; splits each island into its own bundle.' },
        edge: { status: 'active', detail: 'Serves HTML shell from CDN; optional server:defer islands fetch separately.' },
        origin: { status: 'skipped', detail: 'Skipped for static shell (only server:defer islands hit runtime).' },
        paint: { status: 'active', detail: 'Complete non-interactive HTML paints right away.' },
        fetch: { status: slowDependency ? 'streaming' : 'skipped', detail: slowDependency ? 'Only server:defer or interactive islands wait on live data.' : 'Static content already baked in; live islands fetch independently.' },
        hydrate: { status: 'deferred', detail: 'Per-island via client:load, client:idle, client:visible, or client:media.' },
        interactive: { status: 'active', detail: 'Static regions work immediately; each island activates on its trigger.' },
      },
    },
    {
      id: 'resumability',
      name: 'Resumability (Qwik-style)',
      shortNote: 'Serializes listeners and state graph into HTML; handler code loads on interaction.',
      stages: {
        build: { status: 'active', detail: 'Compiler splits handlers and closures into lazy chunks.' },
        edge: { status: 'active', detail: 'Serves serialized HTML plus lightweight loader.' },
        origin: { status: slowDependency ? 'blocking' : 'active', detail: slowDependency ? `SSR pass still waits on server data before serializing. ${depTag}` : 'Serializes DOM, listeners, and state graph into HTML.' },
        paint: { status: 'active', detail: 'Paints complete HTML with embedded serialized attributes.' },
        fetch: { status: slowDependency ? 'blocking' : 'active', detail: `Runs during SSR/SSG pass. ${depTag}` },
        hydrate: { status: 'skipped', detail: 'No eager component-tree replay on client startup.' },
        interactive: { status: 'active', detail: 'Handler chunk fetches on demand (prefetched opportunistically).' },
      },
    },
  ];
}

const STATUS_LABEL: Record<StageStatus, string> = {
  active: 'Executes',
  blocking: 'Blocks path',
  deferred: 'Delayed / opt-in',
  skipped: 'Not needed',
  streaming: 'Progressive',
};

const LAB_STYLES = `
[data-sp-rendering-lab] {
  margin: 1.8rem 0;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-lg);
  background: var(--sp-surface);
  color: var(--sp-ink);
  overflow: hidden;
  box-shadow: var(--sp-shadow-sm);
}
.sp-rlab-head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-surface-subtle);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.sp-rlab-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.sp-rlab-kicker {
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sp-accent);
  display: block;
  margin-bottom: 2px;
}
.sp-rlab-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
}
.sp-rlab-tab {
  border: none;
  background: transparent;
  color: var(--sp-ink-secondary);
  font-size: 0.82rem;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: 4px;
}
.sp-rlab-tab:hover {
  color: var(--sp-ink);
}
.sp-rlab-tab[aria-selected="true"] {
  background: var(--sp-accent);
  color: #FFFFFF;
}
[data-sp-scheme="dark"] .sp-rlab-tab[aria-selected="true"] {
  color: #0B0F17;
}
.sp-rlab-body {
  padding: 18px 20px 20px;
}
.sp-rlab-intro {
  margin: 0 0 14px;
  font-size: 0.9rem;
  color: var(--sp-ink-secondary);
  max-width: var(--sp-measure);
}
.sp-rlab-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}
.sp-rlab-preset-note {
  margin: 0 0 16px;
  font-size: 0.82rem;
  color: var(--sp-ink-secondary);
}
.sp-rlab-preset-label {
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-muted);
  margin-right: 4px;
}
.sp-rlab-preset-btn {
  border: 1px solid var(--sp-border-strong);
  background: var(--sp-surface-subtle);
  color: var(--sp-ink-secondary);
  border-radius: 999px;
  padding: 4px 11px;
  font-size: 0.78rem;
  font-weight: 600;
}
.sp-rlab-preset-btn:hover {
  border-color: var(--sp-accent);
  color: var(--sp-ink);
}
.sp-rlab-preset-btn[aria-pressed="true"] {
  background: var(--sp-accent-soft);
  border-color: var(--sp-accent-border);
  color: var(--sp-accent);
}
.sp-rlab-controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}
.sp-rlab-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.sp-rlab-field label {
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sp-ink-secondary);
}
.sp-rlab-field select {
  width: 100%;
  padding: 7px 10px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  color: var(--sp-ink);
  font: inherit;
  font-size: 0.85rem;
}
.sp-rlab-result {
  border: 1px solid var(--sp-accent-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  padding: 16px;
  display: grid;
  gap: 14px;
}
.sp-rlab-rec-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--sp-border);
  padding-bottom: 10px;
}
.sp-rlab-rec-tag {
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-accent);
}
.sp-rlab-rec-name {
  margin: 2px 0 0;
  font-size: 1.12rem;
  font-weight: 700;
}
.sp-rlab-meta-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
}
.sp-rlab-panel {
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  padding: 12px;
  font-size: 0.86rem;
  line-height: 1.5;
}
.sp-rlab-panel h5 {
  margin: 0 0 6px;
  font-family: var(--sp-font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-ink-muted);
}
.sp-rlab-panel ul {
  margin: 0;
  padding-left: 1.15em;
  display: grid;
  gap: 5px;
}
.sp-rlab-cache-box {
  border-left: 3px solid var(--sp-accent);
  padding: 8px 12px;
  background: var(--sp-surface);
  border-radius: 4px;
  font-size: 0.84rem;
}
.sp-rlab-guardrail {
  border-left: 3px solid var(--sp-status-degraded);
  padding: 8px 12px;
  background: var(--sp-status-degraded-soft);
  border-radius: 4px;
  font-size: 0.84rem;
}
.sp-rlab-tl-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.sp-rlab-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}
.sp-rlab-toggle input {
  width: 16px;
  height: 16px;
  accent-color: var(--sp-accent);
}
.sp-rlab-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  font-size: 0.74rem;
  font-family: var(--sp-font-mono);
  color: var(--sp-ink-secondary);
}
.sp-rlab-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--sp-border);
  font-family: var(--sp-font-mono);
  font-size: 0.7rem;
  font-weight: 600;
  white-space: nowrap;
}
.sp-rlab-chip--active { background: var(--sp-status-healthy-soft); border-color: color-mix(in srgb, var(--sp-status-healthy) 45%, transparent); color: var(--sp-ink); }
.sp-rlab-chip--blocking { background: var(--sp-status-failed-soft); border-color: color-mix(in srgb, var(--sp-status-failed) 45%, transparent); color: var(--sp-ink); }
.sp-rlab-chip--deferred { background: var(--sp-status-degraded-soft); border-color: color-mix(in srgb, var(--sp-status-degraded) 45%, transparent); color: var(--sp-ink); }
.sp-rlab-chip--streaming { background: var(--sp-status-fallback-soft); border-color: color-mix(in srgb, var(--sp-status-fallback) 45%, transparent); color: var(--sp-ink); }
.sp-rlab-chip--skipped { background: var(--sp-surface-subtle); color: var(--sp-ink-muted); }
.sp-rlab-scroll {
  overflow-x: auto;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface);
}
.sp-rlab-scroll:focus-visible {
  outline: 2px solid var(--sp-focus-ring);
  outline-offset: 2px;
}
.sp-rlab-table {
  display: table !important;
  width: 100%;
  min-width: 720px;
  border-collapse: collapse;
  margin: 0 !important;
  font-size: 0.8rem !important;
}
.sp-rlab-table caption {
  text-align: left;
  padding: 8px 12px;
  font-size: 0.76rem;
  color: var(--sp-ink-muted);
  border-bottom: 1px solid var(--sp-border);
}
.sp-rlab-table th,
.sp-rlab-table td {
  padding: 8px 10px !important;
  border-top: 1px solid var(--sp-border);
  vertical-align: top;
}
.sp-rlab-table thead th {
  background: var(--sp-surface-subtle);
  font-family: var(--sp-font-mono);
  font-size: 0.69rem !important;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sp-ink-secondary);
}
.sp-rlab-row-btn {
  border: none;
  background: none;
  padding: 0;
  text-align: left;
  font-weight: 700;
  color: var(--sp-ink);
  font-size: 0.82rem;
}
.sp-rlab-row-btn:hover { color: var(--sp-accent); }
.sp-rlab-row[data-sp-selected="true"] {
  background: var(--sp-accent-soft);
}
.sp-rlab-detail-box {
  margin-top: 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-md);
  background: var(--sp-surface-subtle);
  padding: 12px 14px;
  font-size: 0.85rem;
}
.sp-rlab-detail-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
  margin-top: 8px;
}
.sp-rlab-detail-item {
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-sm);
  background: var(--sp-surface);
  padding: 8px 10px;
}
.sp-rlab-detail-item strong {
  display: block;
  font-family: var(--sp-font-mono);
  font-size: 0.68rem;
  text-transform: uppercase;
  color: var(--sp-ink-muted);
  margin-bottom: 3px;
}
.sp-rlab-footnote {
  margin: 12px 0 0;
  font-size: 0.78rem;
  color: var(--sp-ink-muted);
}
@media (max-width: 600px) {
  .sp-rlab-head,
  .sp-rlab-body {
    padding: 14px;
  }
}
`;

export default function RenderingStrategyLab() {
  const uid = useId();
  const [activeTab, setActiveTab] = useState<LabTab>('picker');
  const [profile, setProfile] = useState<RouteProfile>({
    freshness: PRESETS[1].freshness,
    personalization: PRESETS[1].personalization,
    interactivity: PRESETS[1].interactivity,
    seo: PRESETS[1].seo,
    scale: PRESETS[1].scale,
  });
  const [activePresetId, setActivePresetId] = useState<string>('pdp');
  const [slowDependency, setSlowDependency] = useState(true);
  const [selectedStrategyId, setSelectedStrategyId] = useState('streaming-ssr');

  const pickerTabRef = useRef<HTMLButtonElement>(null);
  const timelineTabRef = useRef<HTMLButtonElement>(null);

  const activePreset = useMemo(
    () => PRESETS.find((preset) => preset.id === activePresetId) ?? null,
    [activePresetId],
  );
  const decision = useMemo(() => evaluateRouteProfile(profile), [profile]);
  const timelineRows = useMemo(() => buildTimelineRows(slowDependency), [slowDependency]);
  const selectedRow = useMemo(
    () => timelineRows.find((row) => row.id === selectedStrategyId) ?? timelineRows[0],
    [timelineRows, selectedStrategyId],
  );

  function updateField<K extends keyof RouteProfile>(key: K, value: RouteProfile[K]) {
    setActivePresetId('');
    setProfile((current) => ({ ...current, [key]: value }));
  }

  function applyPreset(preset: Preset) {
    setActivePresetId(preset.id);
    setProfile({
      freshness: preset.freshness,
      personalization: preset.personalization,
      interactivity: preset.interactivity,
      seo: preset.seo,
      scale: preset.scale,
    });
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      let next: LabTab = activeTab;
      if (event.key === 'Home') next = 'picker';
      else if (event.key === 'End') next = 'timeline';
      else next = activeTab === 'picker' ? 'timeline' : 'picker';
      setActiveTab(next);
      if (next === 'picker') pickerTabRef.current?.focus();
      else timelineTabRef.current?.focus();
    }
  }

  const pickerTabId = `${uid}-tab-picker`;
  const timelineTabId = `${uid}-tab-timeline`;
  const pickerPanelId = `${uid}-panel-picker`;
  const timelinePanelId = `${uid}-panel-timeline`;

  return (
    <section className="sp-lab sp-rendering-lab" data-sp-rendering-lab aria-labelledby={`${uid}-heading`}>
      <style>{LAB_STYLES}</style>
      <div className="sp-rlab-head">
        <div>
          <span className="sp-rlab-kicker">Interactive lab</span>
          <h3 id={`${uid}-heading`} className="sp-rlab-title">
            Rendering strategy explorer
          </h3>
        </div>
        <div role="tablist" aria-label="Rendering lab modes" className="sp-rlab-tabs">
          <button
            ref={pickerTabRef}
            id={pickerTabId}
            type="button"
            role="tab"
            className="sp-rlab-tab"
            aria-selected={activeTab === 'picker'}
            aria-controls={pickerPanelId}
            tabIndex={activeTab === 'picker' ? 0 : -1}
            onClick={() => setActiveTab('picker')}
            onKeyDown={onTabKeyDown}
          >
            Route Strategy Picker
          </button>
          <button
            ref={timelineTabRef}
            id={timelineTabId}
            type="button"
            role="tab"
            className="sp-rlab-tab"
            aria-selected={activeTab === 'timeline'}
            aria-controls={timelinePanelId}
            tabIndex={activeTab === 'timeline' ? 0 : -1}
            onClick={() => setActiveTab('timeline')}
            onKeyDown={onTabKeyDown}
          >
            Conceptual Timeline
          </button>
        </div>
      </div>

      <div className="sp-rlab-body">
        <div
          id={pickerPanelId}
          role="tabpanel"
          aria-labelledby={pickerTabId}
          hidden={activeTab !== 'picker'}
        >
          <p className="sp-rlab-intro">
            Configure one route’s freshness, personalization, interactivity, SEO priority, and route count. The model
            returns a deterministic starting architecture, rejected alternatives, cache boundary, and scale breakpoints.
          </p>

          <div className="sp-rlab-presets" role="group" aria-label="Northloom route presets">
            <span className="sp-rlab-preset-label">Presets:</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="sp-rlab-preset-btn"
                aria-pressed={activePresetId === preset.id}
                onClick={() => applyPreset(preset)}
                title={preset.note}
              >
                {preset.label}
              </button>
            ))}
          </div>
          {activePreset && (
            <p className="sp-rlab-preset-note" data-sp-preset-note>
              <strong>{activePreset.label}:</strong> {activePreset.note}
            </p>
          )}

          <div className="sp-rlab-controls">
            <div className="sp-rlab-field">
              <label htmlFor={`${uid}-freshness`}>Freshness requirement</label>
              <select
                id={`${uid}-freshness`}
                value={profile.freshness}
                onChange={(event) => updateField('freshness', event.currentTarget.value as Freshness)}
              >
                <option value="build-time">Build-time (changes on deploy)</option>
                <option value="periodic">Periodic window (time-based)</option>
                <option value="event-driven">Event-driven (CMS / catalog webhook)</option>
                <option value="per-request">Per-request (stock, price, session)</option>
                <option value="live-client">Live client updates (polling / socket)</option>
              </select>
            </div>

            <div className="sp-rlab-field">
              <label htmlFor={`${uid}-personalization`}>Personalization level</label>
              <select
                id={`${uid}-personalization`}
                value={profile.personalization}
                onChange={(event) => updateField('personalization', event.currentTarget.value as Personalization)}
              >
                <option value="none">None (same HTML for all visitors)</option>
                <option value="cohort">Cohort (region, currency, experiment)</option>
                <option value="per-user">Per-user (account, cart, session)</option>
              </select>
            </div>

            <div className="sp-rlab-field">
              <label htmlFor={`${uid}-interactivity`}>Interactivity density</label>
              <select
                id={`${uid}-interactivity`}
                value={profile.interactivity}
                onChange={(event) => updateField('interactivity', event.currentTarget.value as Interactivity)}
              >
                <option value="content">Mostly content (links and forms)</option>
                <option value="few-controls">Content + a few controls (islands)</option>
                <option value="rich-workspace">Rich workspace (client state graph)</option>
              </select>
            </div>

            <div className="sp-rlab-field">
              <label htmlFor={`${uid}-seo`}>SEO &amp; preview criticality</label>
              <select
                id={`${uid}-seo`}
                value={profile.seo}
                onChange={(event) => updateField('seo', event.currentTarget.value as SeoCriticality)}
              >
                <option value="critical">Critical (search + link previews)</option>
                <option value="low">Low (authenticated or internal)</option>
              </select>
            </div>

            <div className="sp-rlab-field">
              <label htmlFor={`${uid}-scale`}>Build-time route scale</label>
              <select
                id={`${uid}-scale`}
                value={profile.scale}
                onChange={(event) => updateField('scale', event.currentTarget.value as RouteScale)}
              >
                <option value="small">Small (hundreds of routes)</option>
                <option value="medium">Medium (low thousands of routes)</option>
                <option value="large">Large (tens of thousands+ routes)</option>
              </select>
            </div>
          </div>

          <div className="sp-rlab-result" data-sp-lab-recommendation={decision.id}>
            <div className="sp-rlab-rec-head" role="status" aria-live="polite" data-sp-lab-status>
              <div>
                <span className="sp-rlab-rec-tag">Recommended starting pattern</span>
                <h4 className="sp-rlab-rec-name">{decision.name}</h4>
              </div>
              <span className="sp-rlab-chip sp-rlab-chip--active">Deterministic rule output</span>
            </div>

            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--sp-ink-secondary)' }}>
              <strong>Implementation pattern:</strong> {decision.secondaryPattern}
            </p>

            <div className="sp-rlab-cache-box">
              <strong>Cache boundary:</strong> {decision.cachePolicy}
            </div>

            <div className="sp-rlab-meta-grid">
              <div className="sp-rlab-panel">
                <h5>Why it fits</h5>
                <ul>
                  {decision.whyItFits.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="sp-rlab-panel">
                <h5>Rejected or deferred options</h5>
                <ul>
                  {decision.rejected.map((item) => (
                    <li key={item.strategy}>
                      <strong>{item.strategy}:</strong> {item.reason}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="sp-rlab-panel">
                <h5>What breaks at higher scale</h5>
                <ul>
                  {decision.scaleBreakpoints.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="sp-rlab-guardrail">
              <strong>Guardrail:</strong> {decision.guardrailNote}
            </div>
          </div>

          <p className="sp-rlab-footnote">
            Decision rules run locally with zero external calls. Presets reflect the fictional Northloom design frame
            (not measured production traffic or benchmark results).
          </p>
        </div>

        <div
          id={timelinePanelId}
          role="tabpanel"
          aria-labelledby={timelineTabId}
          hidden={activeTab !== 'timeline'}
        >
          <p className="sp-rlab-intro">
            Conceptual execution sequence — <strong>not measured latency or millisecond claims</strong>. Compare where
            build, cache, origin HTML, data fetch, and hydration work happen when a backend dependency slows down.
          </p>

          <div className="sp-rlab-tl-bar">
            <label className="sp-rlab-toggle">
              <input
                type="checkbox"
                checked={slowDependency}
                onChange={(event) => setSlowDependency(event.currentTarget.checked)}
                data-sp-slow-dep-toggle
              />
              Simulate slow downstream data dependency
            </label>

            <div className="sp-rlab-legend" aria-label="Stage status legend">
              <span className="sp-rlab-chip sp-rlab-chip--active">Executes</span>
              <span className="sp-rlab-chip sp-rlab-chip--blocking">Blocks path</span>
              <span className="sp-rlab-chip sp-rlab-chip--streaming">Progressive</span>
              <span className="sp-rlab-chip sp-rlab-chip--deferred">Delayed / opt-in</span>
              <span className="sp-rlab-chip sp-rlab-chip--skipped">Not needed</span>
            </div>
          </div>

          <div
            className="sp-rlab-scroll"
            tabIndex={0}
            role="region"
            aria-label="Conceptual rendering timeline"
          >
            <table className="sp-rlab-table" data-sp-timeline-table>
              <caption>
                Conceptual stage sequence across six rendering approaches (select a strategy row to inspect stage notes)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Strategy</th>
                  {TIMELINE_STAGES.map((stage) => (
                    <th key={stage.id} scope="col">{stage.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {timelineRows.map((row) => {
                  const isSelected = row.id === selectedRow.id;
                  return (
                    <tr
                      key={row.id}
                      className="sp-rlab-row"
                      data-sp-timeline-row={row.id}
                      data-sp-selected={isSelected ? 'true' : 'false'}
                    >
                      <th scope="row">
                        <button
                          type="button"
                          className="sp-rlab-row-btn"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedStrategyId(row.id)}
                        >
                          {row.name}
                        </button>
                      </th>
                      {TIMELINE_STAGES.map((stage) => {
                        const cell = row.stages[stage.id];
                        return (
                          <td key={stage.id} data-sp-stage={stage.id} data-sp-status={cell.status}>
                            <span className={`sp-rlab-chip sp-rlab-chip--${cell.status}`}>
                              {STATUS_LABEL[cell.status]}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="sp-rlab-detail-box" role="status" aria-live="polite" data-sp-timeline-detail>
            <strong>
              {selectedRow.name} ({slowDependency ? 'slow downstream dependency' : 'normal downstream dependency'}):
            </strong>{' '}
            {selectedRow.shortNote}
            <div className="sp-rlab-detail-grid">
              {TIMELINE_STAGES.map((stage) => (
                <div key={stage.id} className="sp-rlab-detail-item">
                  <strong>{stage.label} · {STATUS_LABEL[selectedRow.stages[stage.id].status]}</strong>
                  <span>{selectedRow.stages[stage.id].detail}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="sp-rlab-footnote">
            Qualitative lifecycle comparison only. Real timings depend on network round trips, cache placement, proxy
            buffering, bundle size, and client CPU class — verify with lab traces and field RUM before shipping.
          </p>
        </div>
      </div>
    </section>
  );
}
