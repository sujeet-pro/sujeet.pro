// Group folders: optional README.md (title, description, series settings) and reading order.
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { z } from 'astro/zod';
import { coverSchema, socialSchema } from './media/schema.ts';

const groupSchema = z.strictObject({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  series: z.boolean().default(false),
  order: z.array(z.string().min(1)).optional(),
  kicker: z.string().min(1).optional(),
  media: z.strictObject({ cover: coverSchema.optional(), social: socialSchema.optional() }).optional(),
});

export type GroupMeta = z.infer<typeof groupSchema>;

/** README frontmatter, with the first `# heading` and first paragraph as title/description fallbacks. */
export function readGroupReadme(absDir: string): GroupMeta {
  const file = path.join(absDir, 'README.md');
  if (!fs.existsSync(file)) return { series: false };
  const { frontmatter, content } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  const parsed = groupSchema.safeParse(frontmatter);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
    throw new Error(`[content] ${file}: invalid frontmatter — ${issues}`);
  }
  const lines = content.split(/\r?\n/);
  const title = lines.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, '').trim();
  const para: string[] = [];
  for (const l of lines) {
    if (/^#/.test(l)) {
      if (para.length) break;
      continue;
    }
    if (!l.trim()) {
      if (para.length) break;
      continue;
    }
    para.push(l.trim());
  }
  return {
    ...parsed.data,
    title: parsed.data.title ?? title,
    description: parsed.data.description ?? (para.join(' ') || undefined),
  };
}

export interface SeriesItem {
  /** Post folder name. */
  folder: string;
  title: string;
  date?: Date;
  /** Post frontmatter `series.order`: overrides the position from the group README. */
  order?: number;
}

/** Explicit order (post override, else README `order`), then date, then title. */
export function sortSeries<T>(items: readonly T[], pick: (item: T) => SeriesItem, order: readonly string[] = []): T[] {
  const rank = (i: SeriesItem) => {
    const listed = order.indexOf(i.folder);
    return i.order ?? (listed >= 0 ? listed + 1 : Number.MAX_SAFE_INTEGER);
  };
  return [...items].sort((a, b) => {
    const x = pick(a);
    const y = pick(b);
    return (
      rank(x) - rank(y) ||
      (x.date?.getTime() ?? Number.MAX_SAFE_INTEGER) - (y.date?.getTime() ?? Number.MAX_SAFE_INTEGER) ||
      x.title.localeCompare(y.title)
    );
  });
}
