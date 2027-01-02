/**
 * ⌘K palette: search over the published-post index + lazy Pagefind full-text + commands.
 *
 *  - Pagefind loads with a runtime-only dynamic import (absent in `astro dev`).
 *  - `shouldFilter={false}`; rows are filtered here; fixed group order Posts → Sections → Full-Text → Commands.
 *  - The index URL comes from <meta name="sp-index-url"> (content-hashed query) + in-memory cache + HTTP cache.
 *  - Radix Dialog owns the focus trap, Esc and focus restore.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import type { SearchIndex } from '../lib/search-index-types';
import { cycleScheme, readPrefs, setContrast, setScheme, setSingleKeyShortcuts, setTextSize } from '../lib/prefs.ts';
import { has, kbdHint, openShortcuts, trigger } from '../lib/keyboard/dispatcher.ts';

type GroupName = 'Posts' | 'Sections' | 'Full-Text Matches' | 'Commands';
const GROUP_ORDER: GroupName[] = ['Posts', 'Sections', 'Full-Text Matches', 'Commands'];

interface Row {
  key: string;
  group: GroupName;
  title: string;
  /** Decorative glyph before the title; hidden from screen readers. */
  icon?: string;
  sub?: string;
  kbd?: string;
  hay: string;
  run: () => void;
}

interface CommandDef {
  key: string;
  title: string | (() => string);
  icon: string;
  match: string;
  kbd?: string;
  when?: () => boolean;
  run: () => void;
}

type FullText =
  | { status: 'idle' }
  | { status: 'pending'; q: string }
  | { status: 'done'; q: string; rows: Row[] }
  | { status: 'unavailable' };

type SpWindow = Window & { __spPaletteReady?: boolean; __spPalettePending?: string | null };

// ---------------------------------------------------------------------------
// Data loading (module-level caches survive ClientRouter swaps because the island persists)
// ---------------------------------------------------------------------------

let indexPromise: Promise<SearchIndex | null> | null = null;

/** Post index (memory + browser HTTP cache). `null` on failure → retried on next open. */
function loadSearchIndex(): Promise<SearchIndex | null> {
  if (!indexPromise) {
    const url = document.querySelector<HTMLMetaElement>('meta[name="sp-index-url"]')?.content ?? '/search-index.json';
    indexPromise = fetch(url, { credentials: 'same-origin' })
      .then((r) => (r.ok ? (r.json() as Promise<SearchIndex>) : null))
      .catch(() => null)
      .then((v) => {
        if (!v) indexPromise = null;
        return v;
      });
  }
  return indexPromise;
}

interface PagefindResultData {
  url: string;
  excerpt: string;
  meta?: { title?: string };
  sub_results?: Array<{ url: string; title: string; excerpt: string }>;
}
interface PagefindApi {
  search: (q: string) => Promise<{ results: Array<{ data: () => Promise<PagefindResultData> }> } | null>;
}

let pagefindPromise: Promise<PagefindApi | null> | null = null;
let pagefindWarm = false;

function loadPagefind(): Promise<PagefindApi | null> {
  if (!pagefindPromise) {
    const url = '/pagefind/pagefind.js';
    pagefindPromise = import(/* @vite-ignore */ url).then(
      (m) => m as PagefindApi,
      () => null,
    );
  }
  return pagefindPromise;
}

const textFromHtml = (html: string): string =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? '';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const go = async (href: string) => {
  const { navigate } = await import('astro:transitions/client');
  navigate(href);
};

const pdfUrl = () => document.querySelector<HTMLMetaElement>('meta[name="sp-pdf-url"]')?.content ?? '';

/** Same tab: a download needs no new window. */
function downloadPdf(): void {
  const a = document.createElement('a');
  a.href = pdfUrl();
  a.download = '';
  a.click();
}

function matches(hay: string, q: string): boolean {
  if (!q) return true;
  return q.split(/\s+/).every((term) => hay.includes(term));
}

function parseQuery(raw: string): { commandsOnly: boolean; q: string } {
  const t = raw.trimStart();
  const commandsOnly = t.startsWith('>');
  return { commandsOnly, q: (commandsOnly ? t.slice(1) : t).trim().toLowerCase() };
}

function structuralRows(index: SearchIndex): Row[] {
  const rows: Row[] = [];
  for (const p of index.posts) {
    const where = p.trail.join(' › ');
    rows.push({
      key: `post:${p.url}`,
      group: 'Posts',
      title: p.title,
      sub: `${where} · ${p.description}`,
      hay: `${p.title} ${p.description} ${where} ${p.tags.join(' ')}`.toLowerCase(),
      run: () => go(p.url),
    });
    for (const sec of p.sections) {
      rows.push({
        key: `section:${p.url}#${sec.id}`,
        group: 'Sections',
        title: sec.title,
        sub: p.title,
        hay: `${sec.title} ${p.title}`.toLowerCase(),
        run: () => go(`${p.url}#${sec.id}`),
      });
    }
  }
  return rows;
}

function buildCommands(): CommandDef[] {
  const prefs = () => readPrefs();
  return [
    { key: 'cmd:theme-cycle', icon: '◐', title: 'Cycle theme (Auto → Light → Dark)', match: 'cycle theme rotate', kbd: kbdHint('cycleTheme'), run: () => cycleScheme() },
    { key: 'cmd:theme-auto', icon: '◐', title: 'Theme → Auto (follow OS)', match: 'theme auto system os', run: () => setScheme('auto') },
    { key: 'cmd:theme-light', icon: '◐', title: 'Theme → Light', match: 'theme light', run: () => setScheme('light') },
    { key: 'cmd:theme-dark', icon: '◐', title: 'Theme → Dark', match: 'theme dark', run: () => setScheme('dark') },
    { key: 'cmd:contrast', icon: '◑', title: 'Toggle high contrast', match: 'high contrast accessibility', run: () => setContrast(prefs().contrast === 'high' ? 'default' : 'high') },
    { key: 'cmd:text', icon: 'Aa', title: 'Toggle large reading text', match: 'large text size font reading', run: () => setTextSize(prefs().textSize === 'large' ? 'default' : 'large') },
    {
      key: 'cmd:single-keys',
      icon: '⌨',
      title: () => `Turn single-key shortcuts ${prefs().singleKeyShortcuts ? 'off' : 'on'} (WCAG 2.1.4)`,
      match: 'single key shortcuts wcag accessibility disable enable',
      run: () => setSingleKeyShortcuts(!prefs().singleKeyShortcuts),
    },
    { key: 'cmd:audio', icon: '🎧', title: 'Play / pause audio', match: 'audio podcast play pause listen', kbd: kbdHint('toggleAudio'), when: () => has('toggleAudio'), run: () => trigger('toggleAudio') },
    { key: 'cmd:audio-jump', icon: '↗', title: 'Jump to section being discussed', match: 'audio jump section discussed chapter', when: () => document.querySelector('[data-sp-audio-player]') !== null, run: () => document.dispatchEvent(new CustomEvent('sp:audio-jump')) },
    { key: 'cmd:pdf', icon: '↓', title: 'Download PDF edition', match: 'pdf download export', when: () => pdfUrl() !== '', run: downloadPdf },
    { key: 'cmd:ai', icon: '✦', title: 'Copy AI prompt', match: 'ai prompt copy llm', kbd: kbdHint('copyAiPrompt'), when: () => has('copyAiPrompt'), run: () => trigger('copyAiPrompt') },
    { key: 'cmd:home', icon: '⌂', title: 'Go home', match: 'go home articles index', kbd: kbdHint('goHome'), run: () => go('/') },
    { key: 'cmd:drafts', icon: '◌', title: 'Drafts that need attention', match: 'drafts unlisted attention pending', kbd: kbdHint('goDrafts'), run: () => go('/drafts/') },
    { key: 'cmd:help', icon: '?', title: 'Keyboard shortcuts', match: 'keyboard shortcuts help keys', kbd: kbdHint('help'), run: () => openShortcuts() },
  ];
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [value, setValue] = useState('');
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [fullText, setFullText] = useState<FullText>({ status: 'idle' });
  const latestQ = useRef('');
  const resetSelection = useRef(true);
  const opener = useRef<HTMLElement | null>(null);
  const commands = useMemo(buildCommands, []);

  const openWith = useCallback((prefix: string) => {
    const ae = document.activeElement;
    if (ae instanceof HTMLElement && ae !== document.body && !ae.closest('[role="dialog"]')) opener.current = ae;
    setSearch(prefix);
    resetSelection.current = true;
    setOpen(true);
  }, []);

  // Event bridge with the dispatcher (+ drain a request made before hydration).
  useEffect(() => {
    const onOpen = (e: Event) => openWith((e as CustomEvent<{ prefix?: string }>).detail?.prefix ?? '');
    const onClose = () => setOpen(false);
    document.addEventListener('sp:open-palette', onOpen);
    document.addEventListener('sp:close-palette', onClose);
    document.addEventListener('astro:before-swap', onClose);
    const w = window as SpWindow;
    w.__spPaletteReady = true;
    if (typeof w.__spPalettePending === 'string') {
      openWith(w.__spPalettePending);
      w.__spPalettePending = null;
    }
    // Warm the structural index when the browser is idle, so the first open is instant.
    const warm = () => loadSearchIndex().then(setIndex);
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) ric(warm);
    else setTimeout(warm, 200);
    return () => {
      document.removeEventListener('sp:open-palette', onOpen);
      document.removeEventListener('sp:close-palette', onClose);
      document.removeEventListener('astro:before-swap', onClose);
      w.__spPaletteReady = false;
    };
  }, [openWith]);

  useEffect(() => {
    if (open && !index) loadSearchIndex().then(setIndex);
  }, [open, index]);

  const { commandsOnly, q } = parseQuery(search);
  latestQ.current = q;
  const fullTextRef = useRef(fullText);
  fullTextRef.current = fullText;

  // Lazy, debounced, stale-guarded Pagefind search.
  useEffect(() => {
    if (!open || commandsOnly || q.length < 2) return;
    // Read through a ref: depending on `fullText` would re-run this effect on setFullText('pending')
    // and its cleanup would cancel the debounce timer.
    const cur = fullTextRef.current;
    if (cur.status === 'unavailable') return;
    if (cur.status === 'done' && cur.q === q) return;
    setFullText({ status: 'pending', q });
    const timer = setTimeout(async () => {
      const pf = await loadPagefind();
      if (!pf) {
        setFullText({ status: 'unavailable' });
        return;
      }
      pagefindWarm = true;
      const res = await pf.search(q);
      if (latestQ.current !== q) return; // stale
      const data = await Promise.all((res?.results ?? []).slice(0, 6).map((r) => r.data()));
      if (latestQ.current !== q) return; // stale
      const seen = new Set<string>();
      const rows: Row[] = [];
      for (const d of data) {
        const pageTitle = d.meta?.title ?? d.url;
        const subs = (d.sub_results ?? []).filter((s) => s.url.includes('#')).slice(0, 2);
        const hits = subs.length ? subs.map((s) => ({ url: s.url, title: `${s.title} — ${pageTitle}`, excerpt: s.excerpt })) : [{ url: d.url, title: pageTitle, excerpt: d.excerpt }];
        for (const h of hits) {
          const u = new URL(h.url, location.origin);
          const canonical = `${u.pathname}#${u.hash.slice(1)}`;
          if (seen.has(canonical)) continue;
          seen.add(canonical);
          rows.push({
            key: `ft:${canonical}`.toLowerCase(),
            group: 'Full-Text Matches',
            icon: '¶',
            title: h.title,
            sub: textFromHtml(h.excerpt),
            hay: '',
            run: () => go(u.pathname + u.hash),
          });
        }
      }
      setFullText({ status: 'done', q, rows });
    }, pagefindWarm ? 160 : 480);
    return () => clearTimeout(timer);
  }, [open, commandsOnly, q]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    if (!open) return out; // also keeps SSR free of DOM access (`when()` predicates read the document)
    if (!commandsOnly && index) {
      for (const r of structuralRows(index)) if (matches(r.hay, q)) out.push(r);
    }
    if (!commandsOnly && fullText.status === 'done' && fullText.q === q) out.push(...fullText.rows);
    for (const c of commands) {
      if (c.when && !c.when()) continue;
      if (!matches(c.match.toLowerCase(), q)) continue;
      out.push({ key: c.key, group: 'Commands', title: typeof c.title === 'function' ? c.title() : c.title, icon: c.icon, kbd: c.kbd, hay: c.match, run: c.run });
    }
    return out;
    // `open` is a dependency so `when()` predicates and dynamic titles re-evaluate on every open.
  }, [commandsOnly, q, index, fullText, commands, open]);

  // Keep the highlighted row stable while late results stream in; reset it when the query changes.
  useEffect(() => {
    resetSelection.current = true;
  }, [search]);
  useEffect(() => {
    if (resetSelection.current || !rows.some((r) => r.key === value)) {
      setValue(rows[0]?.key ?? '');
      resetSelection.current = false;
    }
  }, [rows, value]);

  const ftVisible = !commandsOnly && q.length >= 2;
  const ftPending = ftVisible && (fullText.status === 'pending' || (fullText.status === 'done' && fullText.q !== q) || fullText.status === 'idle');

  const runRow = (row: Row) => {
    setOpen(false);
    // Let Radix restore focus to the opener before the action (navigation, another dialog) runs.
    requestAnimationFrame(() => row.run());
  };

  const grouped = GROUP_ORDER.map((g) => ({ g, items: rows.filter((r) => r.group === g) }));

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Overlay className="sp-dialog-overlay" />
      <Dialog.Content
        className="sp-dialog-content sp-cmdk"
        aria-modal="true"
        data-sp-palette
        aria-describedby="sp-cmdk-desc"
        onCloseAutoFocus={(e) => {
          // P15: restore focus to the opener (or leave it on <body> when opened by keyboard from the page).
          e.preventDefault();
          const el = opener.current;
          opener.current = null;
          if (el && document.contains(el)) el.focus();
        }}
      >
        <Dialog.Title className="sp-sr-only">Search and commands</Dialog.Title>
        <Dialog.Description id="sp-cmdk-desc" className="sp-sr-only">
          Search posts, sections and full text, or type &gt; for commands. Use arrow keys to move and Enter to open.
        </Dialog.Description>
        <Command label="Search and commands" shouldFilter={false} loop vimBindings={false} value={value} onValueChange={setValue}>
          <div className="sp-cmd-input-row">
            <Command.Input
              className="sp-cmd-input"
              value={search}
              onValueChange={setSearch}
              placeholder="Search posts, sections, full text, or type > for commands…"
              autoFocus
            />
            <span className="sp-cmd-mode" aria-hidden="true">
              {commandsOnly ? 'COMMANDS' : q ? 'SEARCH' : 'ALL'}
            </span>
          </div>
          <Command.List className="sp-cmd-list">
            {rows.length === 0 && !ftVisible && (
              <Command.Empty className="sp-cmd-empty">No published matches (drafts are excluded from search).</Command.Empty>
            )}
            {grouped.map(({ g, items }) => {
              const isFt = g === 'Full-Text Matches';
              if (isFt ? !ftVisible : items.length === 0) return null;
              const count = isFt && ftPending ? '…' : String(items.length);
              return (
                <Command.Group
                  key={g}
                  heading={
                    <span className="sp-cmd-group-title">
                      <span>{g}</span>
                      <span>{count}</span>
                    </span>
                  }
                >
                  {isFt && fullText.status === 'unavailable' && (
                    <div className="sp-cmd-pending sp-cmd-note">Full-text search is available after build (`npm run build`).</div>
                  )}
                  {isFt && fullText.status !== 'unavailable' && ftPending && <div className="sp-cmd-pending">Searching post text…</div>}
                  {isFt && !ftPending && fullText.status === 'done' && items.length === 0 && (
                    <div className="sp-cmd-pending sp-cmd-note">No body-text matches.</div>
                  )}
                  {items.map((r) => (
                    <Command.Item key={r.key} value={r.key} onSelect={() => runRow(r)} className="sp-cmd-item">
                      <span className="sp-cmd-item-main">
                        <span className="sp-cmd-item-title">
                          {r.icon && <span aria-hidden="true">{r.icon} </span>}
                          {r.title}
                        </span>
                        {r.sub && <span className="sp-cmd-item-sub">{r.sub}</span>}
                      </span>
                      {r.kbd && <kbd className="sp-kbd">{r.kbd}</kbd>}
                    </Command.Item>
                  ))}
                </Command.Group>
              );
            })}
          </Command.List>
          <div className="sp-sr-only" role="status">
            {ftPending ? '' : `${rows.length} ${rows.length === 1 ? 'result' : 'results'}`}
          </div>
          <div className="sp-cmd-footer" aria-hidden="true">
            <span>
              <kbd className="sp-kbd">↑</kbd> <kbd className="sp-kbd">↓</kbd> move · <kbd className="sp-kbd">↵</kbd> open · <kbd className="sp-kbd">esc</kbd> close
            </span>
            <span>
              <kbd className="sp-kbd">&gt;</kbd> commands
            </span>
          </div>
        </Command>
      </Dialog.Content>
    </Dialog.Root>
  );
}
