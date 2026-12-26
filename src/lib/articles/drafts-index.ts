import { getDraftArticles, getMemberships, getPrototypes } from './registry';
import { DraftsIndexSchema } from './schema';

export function getDraftIndex() {
  return DraftsIndexSchema.parse({
    drafts: getDraftArticles().map((article) => ({
      slug: article.slug,
      title: article.manifest.title,
      archetype: article.manifest.archetype,
      phase: article.manifest.phase,
      contentStatus: article.manifest.contentStatus,
      url: `/${article.slug}/`,
      series: getMemberships(article.slug).map((series) => ({ slug: series.slug, title: series.title })),
    })),
    prototypes: getPrototypes().map((prototype) => ({
      slug: prototype.slug,
      version: prototype.version,
      latest: prototype.latest,
      url: prototype.url,
    })),
  });
}