// Figures with alt, caption and description: post images (the `<sp-figure>` placeholders left by remarkFigures)
// and covers (frontmatter). This runs at page render time, not inside the Markdown pipeline, so new variants are
// never hidden by the content cache.
import fs from 'node:fs';
import path from 'node:path';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import type { Optimizer } from './optimize.ts';
import { escapeHtml, renderPicture } from './picture.ts';
import type { Cover } from './schema.ts';
import { coverPicture, type MediaOwner } from './site.ts';
import { discoverVariants, parseVariantName } from './variants.ts';

export const FIGURE_WIDTHS = { desktop: [800, 1600], mobile: [540, 1080] } as const;
export const FIGURE_SIZES = { desktop: '(max-width: 860px) 100vw, 800px', mobile: '100vw' } as const;
const FIGURE_DISPLAY = { desktop: 800, mobile: 640 } as const;

const PLACEHOLDER_RE = /<sp-figure data-sp="([A-Za-z0-9_-]+)">([\s\S]*?)<\/sp-figure>/g;

interface Placeholder {
  src: string;
  alt: string;
  title?: string;
}

const INFO_ICON =
  '<svg class="sp-figure__icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';

/** The description as one line of prose: block ends become sentence breaks. */
const plainText = (html: string): string =>
  html
    .replace(/([^.!?:;,>\s])((?:<\/(?:strong|em|code|a)>)*)\s*(?=<\/(?:p|li|h\d|td|th)>|<(?:ul|ol)>)/g, '$1$2.')
    .replace(/<\/(?:p|li|h\d|td|th|tr)>|<(?:br|ul|ol)\s*\/?>/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Heading ids inside a description could collide with the post's own anchors. */
const cleanDescription = (html: string): string => html.replace(/(<h[1-6]) id="[^"]*"/g, '$1').trim();

/**
 * Chrome computes no description from inside a closed <details>, so the <img> points at `<id>-desc`, a hidden
 * plain-text copy; `hidden` keeps it out of the reading order. The disclosure holds the structured version.
 */
function descriptionHtml(id: string, label: string, html: string): string {
  if (!html) return '';
  return (
    `<div id="${id}-desc" hidden data-pagefind-ignore>${plainText(html)}</div>` +
    `<details class="sp-figure__desc" id="${id}-details">` +
    `<summary class="sp-figure__toggle">${INFO_ICON}<span class="sp-figure__label">Image description</span></summary>` +
    '<div class="sp-figure__panel">' +
    '<p class="sp-figure__title" aria-hidden="true" data-pagefind-ignore>Image description</p>' +
    `<div class="sp-figure__body" data-sp-scroll role="region" aria-label="Image description, ${label}" tabindex="0">${html}</div>` +
    '</div></details>'
  );
}

/**
 * `<figcaption>` must be the first or last child of `<figure>`, so it comes after the description. Chrome does not
 * name a figure from its caption on its own, hence `aria-labelledby`.
 */
function figureHtml(opts: { className: string; id: string; media: string; description: string; caption: string }): string {
  const { className, id, media, description, caption } = opts;
  return (
    `<figure class="${className}" id="${id}"${caption ? ` aria-labelledby="${id}-caption"` : ''}>${media}${description}` +
    (caption ? `<figcaption id="${id}-caption">${caption}</figcaption>` : '') +
    '</figure>'
  );
}

export async function renderFigures(html: string, ctx: { id: string; absDir: string; optimizer: Optimizer }): Promise<string> {
  const used = new Map<string, number>();
  const figures: string[] = [];
  for (const [, encoded, body] of html.matchAll(PLACEHOLDER_RE)) {
    const { src, alt, title } = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Placeholder;
    const fail = (msg: string) => new Error(`[figures] ${ctx.id}: ${msg}: ${src}`);
    const file = path.resolve(ctx.absDir, decodeURI(src));
    if (!file.startsWith(path.join(ctx.absDir, '_assets') + path.sep)) throw fail('image must live in _assets/');
    if (!fs.existsSync(file)) throw fail('image is missing');
    if (!alt.trim()) throw fail('image needs alt text');

    const parsed = parseVariantName(file);
    if (parsed && (parsed.layout !== 'desktop' || parsed.theme !== 'dark')) throw fail('reference the .desktop.dark. variant');
    const stem = parsed?.name ?? path.basename(file, path.extname(file));
    const slug = stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const n = (used.get(slug) ?? 0) + 1;
    used.set(slug, n);
    const figureId = n === 1 ? `fig-${slug}` : `fig-${slug}-${n}`;
    const number = figures.length + 1;

    const description = cleanDescription(body);
    const picture = await renderPicture(ctx.optimizer, {
      variants: discoverVariants(file),
      plain: parsed ? undefined : file,
      widths: FIGURE_WIDTHS,
      sizes: FIGURE_SIZES,
      display: FIGURE_DISPLAY,
      zoom: true,
      alt,
      describedBy: description ? `${figureId}-desc` : undefined,
    });
    figures.push(
      figureHtml({
        className: 'sp-figure',
        id: figureId,
        media: picture,
        description: descriptionHtml(figureId, `figure ${number}`, description),
        caption: title
          ? `<span class="sp-figure__num">Figure ${number}:</span> ${escapeHtml(title)}`
          : `<span class="sp-figure__num">Figure ${number}</span>`,
      }),
    );
  }
  let i = 0;
  return html.replace(PLACEHOLDER_RE, () => figures[i++]);
}

let processor: ReturnType<typeof createMarkdownProcessor> | undefined;

async function renderMarkdown(markdown: string): Promise<string> {
  processor ??= createMarkdownProcessor({ syntaxHighlight: false });
  return cleanDescription((await (await processor).render(markdown)).code);
}

/** The cover of a post or series: the same figure markup, without a number. */
export async function coverFigure(owner: MediaOwner, cover: Cover, zoom = false): Promise<string> {
  const id = 'fig-cover';
  const description = cover.description ? await renderMarkdown(cover.description) : '';
  return figureHtml({
    className: 'sp-article-cover',
    id,
    media: await coverPicture(owner, cover, zoom, description ? `${id}-desc` : undefined),
    description: descriptionHtml(id, 'cover image', description),
    caption: cover.caption ? escapeHtml(cover.caption) : '',
  });
}
