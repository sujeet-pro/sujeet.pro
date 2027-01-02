// The one themed `<picture>` used by figures, covers, series covers and thumbnails.
//
// Each <source> is scoped to a theme. Without JS the OS scheme decides (prefers-color-scheme); the pre-paint
// script in BaseLayout rewrites `media` so only the active site theme can match.
import type { Format, Optimizer, Rendition } from './optimize.ts';
import { resolveVariant, THEMES, type Layout, type Theme, type VariantSet } from './variants.ts';

export const MOBILE_QUERY = '(max-width: 640px)';

export interface PictureOptions {
  /** Absolute source paths. Pass `plain` instead for an image without layout/theme variants. */
  variants: VariantSet;
  plain?: string;
  widths: Record<Layout, readonly number[]>;
  sizes: Record<Layout, string>;
  alt: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high';
  describedBy?: string;
  /** Displayed CSS width. A native file up to twice this also joins the srcset. */
  display?: Record<Layout, number>;
  /** Wrap in a link to the native-size file and add the viewer's full-size `<picture>` (see viewer.ts). */
  zoom?: boolean;
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escapeHtml = (s: string): string => s.replace(/[&<>"]/g, (c) => ENTITIES[c]);

const attrs = (pairs: Array<[string, string | number | boolean | undefined]>) =>
  pairs
    .filter(([, v]) => v !== undefined && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escapeHtml(String(v))}"`))
    .join('');

const SOURCE_FORMATS: Format[] = ['avif', 'webp'];

/** Asking for this width yields the source's own size: renditions are never upscaled. */
const NATIVE = Number.MAX_SAFE_INTEGER;

interface Entry {
  file: string;
  layout: Layout;
  /** Undefined for a plain image. */
  theme: Theme | undefined;
}

const sourceTag = (format: Format, { layout, theme }: Entry, renditions: Rendition[], sizes?: string): string => {
  const media = [
    layout === 'mobile' ? MOBILE_QUERY : undefined,
    theme ? `(prefers-color-scheme: ${theme})` : undefined,
  ].filter(Boolean);
  const largest = renditions[renditions.length - 1];
  return `<source${attrs([
    ['type', `image/${format}`],
    ['media', media.length ? media.join(' and ') : undefined],
    ['data-sp-theme', theme],
    ['data-sp-layout', theme ? layout : undefined],
    ['srcset', sizes ? renditions.map((r) => `${r.url} ${r.width}w`).join(', ') : largest.url],
    ['sizes', sizes],
    ['width', largest.width],
    ['height', largest.height],
  ])}>`;
};

export async function renderPicture(optimizer: Optimizer, opts: PictureOptions): Promise<string> {
  const { variants, plain, widths, sizes, display } = opts;
  const entries: Entry[] = [];
  let fallback: string;
  if (plain) {
    entries.push({ file: plain, layout: 'desktop', theme: undefined });
    fallback = plain;
  } else {
    const main = resolveVariant(variants, 'desktop', 'dark');
    if (!main) throw new Error('themed image needs a desktop.dark variant');
    for (const layout of ['mobile', 'desktop'] as const) {
      for (const theme of THEMES) {
        const file = resolveVariant(variants, layout, theme)!;
        // No mobile rendition of its own: the desktop sources already cover narrow screens.
        if (layout === 'mobile' && file === resolveVariant(variants, 'desktop', theme)) continue;
        entries.push({ file, layout, theme });
      }
    }
    fallback = main;
  }

  const srcsetWidths = async (file: string, layout: Layout): Promise<readonly number[]> => {
    if (!display) return widths[layout];
    const [native] = await optimizer.widths(file, [NATIVE], 'avif');
    return native.width <= 2 * display[layout] ? [...widths[layout], native.width] : widths[layout];
  };

  const sources: string[] = [];
  for (const entry of entries) {
    for (const format of SOURCE_FORMATS) {
      const renditions = await optimizer.widths(entry.file, await srcsetWidths(entry.file, entry.layout), format);
      sources.push(sourceTag(format, entry, renditions, sizes[entry.layout]));
    }
  }

  const renditions = await optimizer.widths(fallback, await srcsetWidths(fallback, 'desktop'), 'webp');
  const img = renditions[renditions.length - 1];
  const picture = `<picture data-sp-themed>${sources.join('')}<img${attrs([
    ['src', img.url],
    ['width', img.width],
    ['height', img.height],
    ['alt', opts.alt],
    ['loading', opts.loading ?? 'lazy'],
    ['decoding', 'async'],
    ['fetchpriority', opts.fetchPriority],
    ['aria-describedby', opts.describedBy],
  ])}></picture>`;
  // Decorative images are never zoomable.
  return opts.zoom && opts.alt ? zoomable(optimizer, entries, fallback, opts.alt, picture) : picture;
}

async function zoomable(
  optimizer: Optimizer,
  entries: Entry[],
  fallback: string,
  alt: string,
  picture: string,
): Promise<string> {
  const native = async (file: string, format: Format) => (await optimizer.widths(file, [NATIVE], format))[0];
  const full: string[] = [];
  const href: Partial<Record<Theme, string>> = {};
  for (const entry of entries) {
    for (const format of SOURCE_FORMATS) {
      const rendition = await native(entry.file, format);
      full.push(sourceTag(format, entry, [rendition]));
      if (format === 'avif' && entry.layout === 'desktop' && entry.theme) href[entry.theme] = rendition.url;
    }
  }
  const img = await native(fallback, 'webp');
  return (
    `<a${attrs([
      ['class', 'sp-zoom'],
      // Without JavaScript the link cannot follow the theme: it opens the variant the Markdown references.
      ['href', (await native(fallback, 'avif')).url],
      ['data-sp-href-dark', href.dark],
      ['data-sp-href-light', href.light],
      // ClientRouter must leave the click to the viewer.
      ['data-astro-reload', true],
    ])}><span class="sp-sr-only" data-pagefind-ignore>Enlarge image: </span>${picture}</a>` +
    `<template class="sp-zoom-full"><picture>${full.join('')}<img${attrs([
      ['src', img.url],
      ['width', img.width],
      ['height', img.height],
      ['alt', alt],
    ])}></picture></template>`
  );
}
