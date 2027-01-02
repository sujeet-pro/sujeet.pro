import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { getPublishedPosts } from '../lib/content';
import { spConfig } from '../../sp.config.ts';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();
  return rss({
    title: spConfig.siteName,
    description: `Writing by ${spConfig.author.name}`,
    site: spConfig.siteUrl,
    items: posts.map((p) => ({
      title: p.data.title,
      description: p.data.description,
      link: p.url,
      pubDate: p.data.date,
      categories: [p.section.title, ...p.data.tags],
    })),
  });
};
