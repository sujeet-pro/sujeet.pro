// Step 1 (script): extract structured source from index.md into .gen/source.json. Every other step reads this.
import fs from 'node:fs';
import { analyzeMarkdown } from '../lib/markdown.mjs';
import { genPath, hashOf, writeIfChanged } from '../lib/post.mjs';
import { isFresh, record } from '../lib/lock.mjs';
import { log } from '../lib/log.mjs';

export const name = 'prep';
export const describe = 'Extract headings, sections, plain text and word count into .gen/source.json';

/** Hash of what the post says: the body and frontmatter, minus `media` (written by `link`, so it must not make step 2 stale). */
export function sourceInputHash(post) {
  const { media, ...data } = post.data ?? {};
  return hashOf('prep.v2', post.body, data);
}

export async function run(post, opts = {}) {
  const inputHash = sourceInputHash(post);
  const out = genPath(post, 'source.json');
  if (!opts.force && isFresh(post, name, inputHash) && fs.existsSync(out)) {
    return { status: 'skipped' };
  }
  const a = analyzeMarkdown(post.body);
  const d = post.data;
  const source = {
    schemaVersion: 1,
    id: post.id,
    url: post.url,
    title: d.title,
    description: d.description,
    subtitle: d.subtitle,
    status: d.status ?? 'draft',
    tags: d.tags ?? [],
    tldr: d.tldr,
    keyTakeaways: d.keyTakeaways ?? [],
    wordCount: a.wordCount,
    headings: a.headings,
    intro: a.intro,
    sections: a.sections.map((s) => ({ title: s.title, slug: s.slug, text: s.text })),
    images: a.images,
    links: a.links,
    sourceHash: inputHash,
  };
  writeIfChanged(out, `${JSON.stringify(source, null, 2)}\n`);
  record(post, name, inputHash, ['.gen/source.json']);
  if (!opts.quiet) log(name, `${post.id}: ${a.wordCount} words, ${a.sections.length} sections`);
  return { status: 'done' };
}

/** Load source.json, refreshing it first when index.md changed. */
export async function loadSource(post) {
  await run(post, { quiet: true });
  return JSON.parse(fs.readFileSync(genPath(post, 'source.json'), 'utf8'));
}
