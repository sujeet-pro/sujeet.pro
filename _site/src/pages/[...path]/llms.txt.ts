// Per-post llms.txt: the pipeline-generated file when linked in frontmatter (media.llms), else the raw Markdown.
import fs from 'node:fs';
import path from 'node:path';
import type { APIRoute, GetStaticPaths } from 'astro';
import { getPublishedPosts, type Post } from '../../lib/content';

export const getStaticPaths = (async () =>
  (await getPublishedPosts()).map((post) => ({ params: { path: post.id }, props: { post } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const { post } = props as { post: Post };
  const file = post.data.media.llms ?? 'index.md';
  let body = fs.readFileSync(path.join(post.absDir, file), 'utf8');
  const { notes } = post.data;
  if (notes) {
    const list = notes.map((n) => `- [${n.title}](${n.url})`).join('\n');
    body = `${body.trimEnd()}\n\n## Sujeet's Notes\n\n${list}\n`;
  }
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
