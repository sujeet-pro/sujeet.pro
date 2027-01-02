// Site-level llms.txt (https://llmstxt.org/): published posts only, grouped by section.
import type { APIRoute } from 'astro';
import { getLiveSections, getPublishedPosts } from '../lib/content';
import { spConfig } from '../../sp.config.ts';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();
  const sections = await getLiveSections();
  const abs = (p: string) => new URL(p, spConfig.siteUrl).href;
  const lines = [
    `# ${spConfig.siteName}`,
    '',
    `> Writing by ${spConfig.author.name}. Each post links to a plain-text edition for agents.`,
    '',
  ];
  for (const s of sections) {
    lines.push(`## ${s.title}`, '');
    for (const p of posts.filter((x) => x.section.dir === s.dir)) {
      const links = p.data.notes?.map((n) => `[${n.title}](${n.url})`).join(', ');
      const notes = links ? ` (notes: ${links})` : '';
      lines.push(`- [${p.data.title}](${abs(`${p.url}llms.txt`)}): ${p.data.description}${notes}`);
    }
    lines.push('');
  }
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
