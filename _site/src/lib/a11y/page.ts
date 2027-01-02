// Page behaviour that is not a React island: the narrow-screen section menu, preference announcements and
// scrollable boxes. Listeners sit on `document`, so one install covers every ClientRouter page.
import type { Prefs } from '../prefs.ts';

const TOGGLE = '.sp-nav-toggle';

function setMenu(open: boolean): void {
  document.querySelector(TOGGLE)?.setAttribute('aria-expanded', String(open));
}

const menuOpen = (): boolean => document.querySelector(TOGGLE)?.getAttribute('aria-expanded') === 'true';

function announcePrefs(before: Prefs, after: Prefs): void {
  const out: string[] = [];
  if (after.scheme !== before.scheme) out.push(`Theme: ${after.scheme}`);
  if (after.contrast !== before.contrast) out.push(`High contrast ${after.contrast === 'high' ? 'on' : 'off'}`);
  if (after.textSize !== before.textSize) out.push(`Large text ${after.textSize === 'large' ? 'on' : 'off'}`);
  if (after.singleKeyShortcuts !== before.singleKeyShortcuts) {
    out.push(`Single-key shortcuts ${after.singleKeyShortcuts ? 'on' : 'off'}`);
  }
  const region = document.querySelector('[data-sp-announcer]');
  if (region && out.length) region.textContent = out.join('. ');
}

// A box is a named, focusable region only while it has something to scroll to (WCAG 2.1.1).
const labels = new WeakMap<Element, string>();
const syncScroll = (el: Element) => {
  if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', labels.get(el) ?? '');
    el.setAttribute('tabindex', '0');
  } else {
    for (const name of ['role', 'aria-label', 'tabindex']) el.removeAttribute(name);
  }
};

export function installPage(initial: Prefs): void {
  let prefs = initial;
  document.addEventListener('sp:prefs-changed', (ev) => {
    const next = (ev as CustomEvent<Prefs>).detail;
    announcePrefs(prefs, next);
    prefs = next;
  });

  document.addEventListener('click', (ev) => {
    const t = ev.target as Element | null;
    if (t?.closest(TOGGLE)) setMenu(!menuOpen());
    else if (!t?.closest('.sp-nav')) setMenu(false);
  });
  document.addEventListener('focusin', (ev) => {
    if (menuOpen() && !(ev.target as Element).closest('.sp-nav-group')) setMenu(false);
  });
  document.addEventListener('sp:escape', () => {
    if (!menuOpen()) return;
    setMenu(false);
    document.querySelector<HTMLElement>(TOGGLE)?.focus();
  });

  const observer = new ResizeObserver((entries) => entries.forEach((e) => syncScroll(e.target)));
  document.addEventListener('astro:page-load', () => {
    observer.disconnect();
    for (const el of document.querySelectorAll('[data-sp-scroll]')) {
      if (!labels.has(el)) labels.set(el, el.getAttribute('aria-label') ?? '');
      observer.observe(el);
    }
  });
}
