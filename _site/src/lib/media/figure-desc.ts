// Figure descriptions: a <details> that JavaScript turns into a popover. Hover or keyboard focus on the info
// button shows it, a click or Enter pins it open, Esc closes it. The panel stays while the pointer is on it
// (WCAG 1.4.13). Without JavaScript it is a plain disclosure.

const DESC = 'details.sp-figure__desc';
const SHOW_DELAY = 150;
const HIDE_DELAY = 250;

const timers = new WeakMap<HTMLDetailsElement, number>();
/** Set while focus is moved back to a button, so that does not show its panel again. */
let quiet = false;

const descOf = (node: EventTarget | null) => (node instanceof Element ? node.closest<HTMLDetailsElement>(DESC) : null);
const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
/** Opened by hover or focus, not by a click. */
const peeking = (d: HTMLDetailsElement) => d.open && d.hasAttribute('data-sp-peek');

function cancel(d: HTMLDetailsElement): void {
  window.clearTimeout(timers.get(d));
}

function close(d: HTMLDetailsElement): void {
  cancel(d);
  d.open = false;
  d.removeAttribute('data-sp-peek');
}

/** A panel that has to scroll is a named, focusable region, so the keyboard can scroll it (WCAG 2.1.1). */
function syncScroll(body: HTMLElement): void {
  const scrolls = body.scrollHeight > body.clientHeight + 1;
  const attributes = { role: 'region', 'aria-label': body.dataset.spLabel ?? '', tabindex: '0' };
  for (const [name, value] of Object.entries(attributes)) {
    if (scrolls) body.setAttribute(name, value);
    else body.removeAttribute(name);
  }
}

/** Open below the button, or above it when there is more room there. */
function open(d: HTMLDetailsElement): void {
  for (const other of document.querySelectorAll<HTMLDetailsElement>(DESC)) {
    if (other !== d && peeking(other)) close(other);
  }
  d.removeAttribute('data-sp-side');
  d.open = true;
  const panel = d.querySelector<HTMLElement>('.sp-figure__panel');
  const button = d.querySelector('summary');
  if (!panel || !button) return;
  panel.style.maxHeight = '';
  const { top, bottom } = button.getBoundingClientRect();
  const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
  // The audio player covers the foot of the window.
  const player = document.getElementById('sp-audio-bar');
  const floor = player?.offsetHeight ? player.getBoundingClientRect().top : window.innerHeight;
  const below = floor - bottom - 8;
  const above = top - Math.max(0, header) - 8;
  const up = panel.offsetHeight > below && above > below;
  if (up) d.setAttribute('data-sp-side', 'top');
  const room = Math.max(160, up ? above : below);
  if (panel.offsetHeight > room) panel.style.maxHeight = `${room}px`;
  const body = d.querySelector<HTMLElement>('.sp-figure__body');
  if (body) syncScroll(body);
}

function peek(d: HTMLDetailsElement): void {
  if (d.open) return;
  d.setAttribute('data-sp-peek', '');
  open(d);
}

export function installFigureDescriptions(): void {
  document.addEventListener('click', (ev) => {
    const summary = (ev.target as Element).closest('summary');
    const d = descOf(summary);
    if (!d) return;
    ev.preventDefault();
    cancel(d);
    if (!d.open) open(d);
    else if (peeking(d)) d.removeAttribute('data-sp-peek');
    else close(d);
  });

  document.addEventListener('pointerover', (ev) => {
    const d = descOf(ev.target);
    if (!d || ev.pointerType !== 'mouse' || !canHover()) return;
    if (ev.relatedTarget instanceof Node && d.contains(ev.relatedTarget)) return;
    cancel(d);
    if (!d.open) timers.set(d, window.setTimeout(() => peek(d), SHOW_DELAY));
  });
  document.addEventListener('pointerout', (ev) => {
    const d = descOf(ev.target);
    if (!d || ev.pointerType !== 'mouse') return;
    if (ev.relatedTarget instanceof Node && d.contains(ev.relatedTarget)) return;
    cancel(d);
    if (!peeking(d)) return;
    timers.set(
      d,
      window.setTimeout(() => {
        if (peeking(d) && !d.querySelector(':focus-visible')) close(d);
      }, HIDE_DELAY),
    );
  });

  document.addEventListener('focusin', (ev) => {
    const target = ev.target as Element;
    const d = descOf(target);
    if (d && !quiet && target.matches('summary:focus-visible')) peek(d);
  });
  document.addEventListener('focusout', (ev) => {
    const d = descOf(ev.target);
    if (!d || !peeking(d) || d.matches(':hover')) return;
    if (ev.relatedTarget instanceof Node && d.contains(ev.relatedTarget)) return;
    close(d);
  });

  document.addEventListener('sp:escape', () => {
    for (const d of document.querySelectorAll<HTMLDetailsElement>(DESC)) {
      cancel(d);
      if (!d.open) continue;
      if (d.contains(document.activeElement)) {
        quiet = true;
        d.querySelector('summary')?.focus();
        quiet = false;
      }
      close(d);
    }
  });

  // Descriptions print expanded.
  window.addEventListener('beforeprint', () => {
    for (const d of document.querySelectorAll<HTMLDetailsElement>(`${DESC}:not([open])`)) {
      d.setAttribute('data-sp-printing', '');
      d.open = true;
    }
  });
  window.addEventListener('afterprint', () => {
    for (const d of document.querySelectorAll<HTMLDetailsElement>(`${DESC}[data-sp-printing]`)) {
      d.removeAttribute('data-sp-printing');
      d.open = false;
    }
  });
}
