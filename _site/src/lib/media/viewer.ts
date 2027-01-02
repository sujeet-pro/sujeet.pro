// Click to enlarge. Each zoomable image is a plain link to its native-size file; with JavaScript the link opens a
// modal <dialog> holding the <template> picture that follows it. Its sources carry the same theme and width
// attributes as the page's, so the theme script (BaseLayout) and the browser pick the file, also while open.
// The browser provides Esc, the focus trap and the inert background; the zoom and pan keys come from the one
// keyboard dispatcher.
//
// The image starts fitted to the screen. Zooming gives it a pixel width inside a scrolling stage, so panning is
// scrolling. Nothing here animates.
import { setViewerKeys } from '../keyboard/dispatcher.ts';

const LINK = 'a.sp-zoom';
/** Largest zoom, in CSS pixels per image pixel. */
const MAX_SCALE = 4;
const STEP = 1.25;
const PAN = 80;
const DOUBLE_TAP_MS = 300;

/** A modified or middle click opens the link itself, so its target follows the theme too. */
function syncLinks(): void {
  const theme = document.documentElement.getAttribute('data-sp-scheme');
  for (const link of document.querySelectorAll(LINK)) {
    const href = link.getAttribute(`data-sp-href-${theme}`);
    if (href) link.setAttribute('href', href);
  }
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string>, text?: string) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  if (text) el.textContent = text;
  return el;
}

const button = (action: string, text: string, label?: string) =>
  element(
    'button',
    { type: 'button', class: 'sp-action-btn', [`data-sp-viewer-${action}`]: '', ...(label ? { 'aria-label': label, title: label } : {}) },
    text,
  );

/** The figure's description, collapsed, without the page copy's ids and scroll-region attributes. */
function description(figure: Element | null): HTMLDetailsElement | undefined {
  const source = figure?.querySelector('.sp-figure__body');
  if (!source) return undefined;
  const details = element('details', { class: 'sp-viewer-desc' });
  const body = element('div', { class: 'sp-viewer-desc-body', role: 'region', 'aria-label': 'Image description text', tabindex: '0' });
  body.append(...Array.from(source.childNodes, (n) => n.cloneNode(true)));
  for (const el of body.querySelectorAll('[id]')) el.removeAttribute('id');
  details.append(element('summary', {}, 'Image description'), body);
  return details;
}

/** Zoom, pan and their input handling for one open viewer. */
function zoomable(stage: HTMLElement, img: HTMLImageElement, controls: { out: Element; in: Element; level: Element }) {
  /** CSS pixels per image pixel; 0 while fitted to the screen. */
  let scale = 0;
  const fitScale = () => {
    const box = stage.getBoundingClientRect();
    return Math.min(1, box.width / img.naturalWidth, box.height / img.naturalHeight);
  };
  const current = () => scale || img.getBoundingClientRect().width / img.naturalWidth;

  const update = () => {
    if (!img.naturalWidth) return;
    controls.level.textContent = `${Math.round(current() * 100)}%`;
    controls.out.setAttribute('aria-disabled', String(!scale));
    controls.in.setAttribute('aria-disabled', String(current() >= MAX_SCALE - 0.001));
  };

  /** Zoom to `next`, keeping the image point under (x, y) where it is. Defaults to the middle of the stage. */
  const zoomTo = (next: number, x?: number, y?: number) => {
    if (!img.naturalWidth) return;
    const box = stage.getBoundingClientRect();
    const px = x ?? box.left + box.width / 2;
    const py = y ?? box.top + box.height / 2;
    const before = img.getBoundingClientRect();
    const fx = (px - before.left) / before.width;
    const fy = (py - before.top) / before.height;
    const fit = fitScale();
    const target = Math.min(MAX_SCALE, next);
    scale = target > fit + 0.001 ? target : 0;
    stage.setAttribute('data-sp-mode', scale ? 'zoom' : 'fit');
    img.style.width = scale ? `${scale * img.naturalWidth}px` : '';
    if (scale) {
      const after = img.getBoundingClientRect();
      stage.scrollLeft += after.left + fx * after.width - px;
      stage.scrollTop += after.top + fy * after.height - py;
    }
    update();
  };

  /** Fit → 100% → 200% → fit. */
  const cycle = (x: number, y: number) => {
    const now = current();
    zoomTo([1, 2].find((level) => level > now + 0.01) ?? 0, x, y);
  };

  img.draggable = false;
  img.addEventListener('load', () => {
    if (scale) img.style.width = `${scale * img.naturalWidth}px`;
    update();
  });
  new ResizeObserver(update).observe(img);

  // Ctrl/⌘ + wheel; a trackpad pinch arrives as the same event.
  stage.addEventListener(
    'wheel',
    (ev) => {
      if (!ev.ctrlKey && !ev.metaKey) return;
      ev.preventDefault();
      const delta = ev.deltaMode === WheelEvent.DOM_DELTA_LINE ? ev.deltaY * 16 : ev.deltaY;
      zoomTo(current() * Math.exp(-Math.max(-50, Math.min(50, delta)) * 0.008), ev.clientX, ev.clientY);
    },
    { passive: false },
  );

  // Two-finger pinch. One finger pans natively (`touch-action` on the stage).
  let pinch: { distance: number; scale: number; x: number; y: number } | undefined;
  let tap: { x: number; y: number } | undefined;
  let lastTap = { x: 0, y: 0, time: 0 };
  let touched = false;
  const spread = ([a, b]: TouchList | Touch[]) => ({
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  });
  stage.addEventListener('touchstart', (ev) => {
    touched = true;
    if (ev.touches.length === 2) {
      pinch = { ...spread(ev.touches), scale: current() };
      tap = undefined;
    } else if (ev.touches.length === 1) tap = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
  });
  stage.addEventListener(
    'touchmove',
    (ev) => {
      if (tap && Math.hypot(ev.touches[0].clientX - tap.x, ev.touches[0].clientY - tap.y) > 10) tap = undefined;
      if (!pinch || ev.touches.length !== 2) return;
      ev.preventDefault();
      const now = spread(ev.touches);
      stage.scrollLeft -= now.x - pinch.x;
      stage.scrollTop -= now.y - pinch.y;
      zoomTo((pinch.scale * now.distance) / pinch.distance, now.x, now.y);
      pinch.x = now.x;
      pinch.y = now.y;
    },
    { passive: false },
  );
  stage.addEventListener('touchend', (ev) => {
    if (ev.touches.length < 2) pinch = undefined;
    if (!tap || ev.touches.length) return;
    const time = ev.timeStamp;
    if (time - lastTap.time < DOUBLE_TAP_MS && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 30) {
      ev.preventDefault();
      cycle(tap.x, tap.y);
      lastTap.time = 0;
    } else lastTap = { ...tap, time };
    tap = undefined;
  });

  // Safari on a Mac reports a trackpad pinch as gesture events.
  let gestureScale = 1;
  stage.addEventListener('gesturestart', (ev) => {
    ev.preventDefault();
    gestureScale = current();
  });
  stage.addEventListener('gesturechange', (ev) => {
    ev.preventDefault();
    const g = ev as Event & { scale: number; clientX: number; clientY: number };
    if (!pinch) zoomTo(gestureScale * g.scale, g.clientX, g.clientY);
  });

  // Mouse: drag to pan, double-click to step through the zoom levels.
  let drag: { x: number; y: number } | undefined;
  stage.addEventListener('pointerdown', (ev) => {
    touched = ev.pointerType === 'touch';
    if (touched || ev.button !== 0 || ev.target !== img) return;
    ev.preventDefault();
    stage.setPointerCapture(ev.pointerId);
    drag = { x: ev.clientX, y: ev.clientY };
  });
  stage.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    stage.scrollBy(drag.x - ev.clientX, drag.y - ev.clientY);
    drag = { x: ev.clientX, y: ev.clientY };
  });
  for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, () => (drag = undefined));
  stage.addEventListener('dblclick', (ev) => {
    if (!touched) cycle(ev.clientX, ev.clientY);
  });

  return {
    zoomIn: () => zoomTo(current() * STEP),
    zoomOut: () => {
      if (scale) zoomTo(current() / STEP);
    },
    reset: () => zoomTo(0),
    pan: (x: number, y: number) => stage.scrollBy(x * PAN, y * PAN),
  };
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function open(link: HTMLAnchorElement, template: HTMLTemplateElement): void {
  const picture = template.content.cloneNode(true) as DocumentFragment;
  const img = picture.querySelector('img');
  if (!img) return;
  const figure = link.closest('figure');
  const caption = figure?.querySelector('figcaption')?.textContent;
  const details = description(figure);

  const dialog = element('dialog', { class: 'sp-viewer', 'data-sp-viewer': '', 'aria-label': `Image: ${img.alt}` });
  const bar = element('div', { class: 'sp-viewer-bar' });
  const out = button('out', '−', 'Zoom out');
  const level = element('output', { class: 'sp-viewer-level', 'aria-label': 'Zoom level' });
  const zoomIn = button('in', '+', 'Zoom in');
  const reset = button('reset', 'Reset', 'Reset zoom');
  const close = button('close', 'Close');
  close.setAttribute('autofocus', '');
  const stage = element('div', {
    class: 'sp-viewer-stage',
    'data-sp-mode': 'fit',
    role: 'region',
    'aria-label': 'Enlarged image. Plus and minus zoom, 0 resets, arrow keys pan.',
    tabindex: '0',
  });
  bar.append(out, level, zoomIn, reset, close);
  stage.append(picture);
  dialog.append(bar, stage);
  if (caption) dialog.append(element('p', { class: 'sp-viewer-caption' }, caption));
  if (details) dialog.append(details);

  const zoom = zoomable(stage, img, { out, in: zoomIn, level });
  out.addEventListener('click', zoom.zoomOut);
  zoomIn.addEventListener('click', zoom.zoomIn);
  reset.addEventListener('click', zoom.reset);
  setViewerKeys((ev) => {
    // The description scrolls with the arrow keys as usual.
    const arrow = (ev.target as Element).closest('.sp-viewer-desc') ? undefined : ARROWS[ev.key];
    if (arrow) zoom.pan(...arrow);
    else if (ev.key === '+' || ev.key === '=') zoom.zoomIn();
    else if (ev.key === '-' || ev.key === '_') zoom.zoomOut();
    else if (ev.key === '0') zoom.reset();
    else return false;
    return true;
  });

  close.addEventListener('click', () => dialog.close());
  // Only the backdrop targets the dialog itself; a drag that ends there is not a click on it.
  let pressedBackdrop = false;
  dialog.addEventListener('pointerdown', (ev) => {
    pressedBackdrop = ev.target === dialog;
  });
  dialog.addEventListener('click', (ev) => {
    if (pressedBackdrop && ev.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    setViewerKeys(null);
    dialog.remove();
    // Safari does not focus a clicked link, so the browser's own focus restore is not enough.
    if (link.isConnected) link.focus({ preventScroll: true });
  });

  document.body.append(dialog);
  // Scope the new sources to the active theme before the image picks a file.
  (window as Window & { __spApplyPrefs?: () => void }).__spApplyPrefs?.();
  dialog.showModal();
}

export function installViewer(): void {
  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const link = (ev.target as Element).closest<HTMLAnchorElement>(LINK);
    const template = link?.nextElementSibling;
    if (!link || !(template instanceof HTMLTemplateElement)) return;
    ev.preventDefault();
    open(link, template);
  });
  document.addEventListener('astro:before-swap', () => {
    document.querySelector<HTMLDialogElement>('dialog[data-sp-viewer]')?.close();
  });
  document.addEventListener('astro:page-load', syncLinks);
  new MutationObserver(syncLinks).observe(document.documentElement, { attributeFilter: ['data-sp-scheme'] });
  syncLinks();
}
