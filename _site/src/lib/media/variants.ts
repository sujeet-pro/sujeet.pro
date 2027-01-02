// The `<name>.<layout>.<theme>.<ext>` file contract and its fallbacks.
import fs from 'node:fs';
import path from 'node:path';

export type Layout = 'desktop' | 'mobile';
export type Theme = 'dark' | 'light';
export type VariantSet = Record<Layout, Partial<Record<Theme, string>>>;

export const THEMES: readonly Theme[] = ['dark', 'light'];
const EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'];
const VARIANT_RE = /^(.+)\.(desktop|mobile)\.(dark|light)\.(png|jpe?g|webp)$/i;

export function parseVariantName(file: string): { name: string; layout: Layout; theme: Theme; ext: string } | undefined {
  const m = VARIANT_RE.exec(path.basename(file));
  return m ? { name: m[1], layout: m[2].toLowerCase() as Layout, theme: m[3].toLowerCase() as Theme, ext: m[4] } : undefined;
}

/** All variants sitting next to `file` (absolute paths), preferring the referenced extension. */
export function discoverVariants(file: string): VariantSet {
  const set: VariantSet = { desktop: {}, mobile: {} };
  const parsed = parseVariantName(file);
  if (!parsed) return set;
  const dir = path.dirname(file);
  for (const layout of ['desktop', 'mobile'] as const) {
    for (const theme of THEMES) {
      for (const ext of [parsed.ext, ...EXTENSIONS]) {
        const candidate = path.join(dir, `${parsed.name}.${layout}.${theme}.${ext}`);
        if (fs.existsSync(candidate)) {
          set[layout][theme] = candidate;
          break;
        }
      }
    }
  }
  return set;
}

/** Fallbacks: mobile → desktop (same theme), then light → dark. */
export function resolveVariant(set: VariantSet, layout: Layout, theme: Theme): string | undefined {
  const own = set[layout][theme] ?? set.desktop[theme];
  if (own || theme === 'dark') return own;
  return set[layout].dark ?? set.desktop.dark;
}
