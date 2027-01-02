// Which original images under `_assets/` the built site actually points at. The build ships only those (and
// `_assets/social/`); scripts/validate-dist.mjs asserts it.

/** A raster original: not a generated rendition (`_opt/`) and not a social image, which always ships. */
export const isOriginalRaster = (pathname: string): boolean =>
  /\/_assets\/(?!_opt\/|social\/).+\.(png|jpe?g|webp)$/i.test(pathname);

const HTML_REF_RE = /\s(?:href|src|srcset|poster|content)="([^"]*)"/g;
// Markdown links and images. Frontmatter paths are metadata, not references.
const MARKDOWN_REF_RE = /\]\(\s*<?([^)\s>]+)/g;

/** Site paths referenced by a published text file, resolved against its own URL path. */
export function assetRefs(text: string, url: string, origin: string): string[] {
  const html = url.endsWith('.html');
  const out: string[] = [];
  for (const [, value] of text.matchAll(html ? HTML_REF_RE : MARKDOWN_REF_RE)) {
    for (const part of value.split(',')) {
      try {
        const target = new URL(part.trim().split(/\s+/)[0], new URL(url, origin));
        if (target.origin === new URL(origin).origin) out.push(decodeURIComponent(target.pathname));
      } catch {
        /* not a URL */
      }
    }
  }
  return out;
}
