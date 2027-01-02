import { createHash } from 'node:crypto';
import { breadcrumbs, getPublishedPosts } from './content';
import type { SearchIndex } from './search-index-types';

export type { SearchIndex } from './search-index-types';

let cached: Promise<{ body: string; hash: string }> | undefined;

/** Published posts only: drafts never reach the palette, Pagefind, RSS, sitemap or llms.txt. */
export function buildSearchIndex(): Promise<{ body: string; hash: string }> {
  cached ??= (async () => {
    const posts = await getPublishedPosts();
    const index: SearchIndex = {
      schemaVersion: 1,
      posts: await Promise.all(
        posts.map(async (p) => {
          const trail = (await breadcrumbs(p.section.dir, p.segments.slice(0, -1))).slice(1).map((c) => c.name);
          return {
            title: p.data.title,
            description: p.data.description,
            url: p.url,
            trail,
            tags: p.data.tags,
            sections: p.headings.filter((h) => h.depth === 2).map((h) => ({ id: h.slug, title: h.text })),
          };
        }),
      ),
    };
    const body = JSON.stringify(index);
    return { body, hash: createHash('sha256').update(body).digest('hex').slice(0, 10) };
  })();
  return cached;
}

export async function searchIndexUrl(): Promise<string> {
  return `/search-index.json?v=${(await buildSearchIndex()).hash}`;
}
