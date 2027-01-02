import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { spConfig } from '../sp.config.ts';
import { coverSchema, socialSchema, thumbnailSchema } from './lib/media/schema.ts';

// Posts are plain GFM files at `<section>/<…up to maxDepth folders>/index.md` in the repo root.
// `_assets/` holds files the site may use; `.gen/` holds pipeline working files and is never read here.
const sectionDirs = spConfig.sections.map((s) => s.dir).join(',');

const posts = defineCollection({
  loader: glob({
    base: '..',
    pattern: [`{${sectionDirs}}/**/index.md`, '!**/_assets/**', '!**/.gen/**', '!**/node_modules/**'],
    generateId: ({ entry }) => entry.replace(/\/index\.md$/, ''),
  }),
  schema: z
    .strictObject({
      title: z.string().min(1),
      description: z.string().min(1),
      subtitle: z.string().min(1).optional(),
      status: z.enum(['draft', 'published']).default('draft'),
      date: z.coerce.date().optional(),
      updated: z.coerce.date().optional(),
      tags: z.array(z.string().min(1)).default([]),
      tldr: z.string().min(1).optional(),
      keyTakeaways: z.array(z.string().min(1)).max(6).optional(),
      /** The notes the post draws on. Metadata only: the visible panel is a GFM alert in the body. */
      notes: z.array(z.strictObject({ url: z.url(), title: z.string().min(1) })).min(1).optional(),
      /** Only to override the reading order that a series derives from its folder. */
      series: z.strictObject({ order: z.number().int().positive().optional() }).optional(),
      // Written by the content pipeline's `link` step. The site renders only what is listed here.
      media: z
        .strictObject({
          cover: coverSchema.optional(),
          thumbnail: thumbnailSchema.optional(),
          social: socialSchema.optional(),
          audio: z
            .strictObject({
              src: z.string().regex(/^\.\/_assets\/.+\.(mp3|m4a|mp4)$/),
              chapters: z.string().regex(/^\.\/_assets\/.+\.json$/),
              durationSec: z.number().positive(),
            })
            .optional(),
          pdf: z.string().regex(/^\.\/_assets\/.+\.pdf$/).optional(),
          llms: z.string().regex(/^\.\/_assets\/.+\.(md|txt)$/).optional(),
        })
        .default({}),
      })
      .superRefine((d, ctx) => {
      if (d.status === 'published' && !d.date) {
        ctx.addIssue({ code: 'custom', path: ['date'], message: 'Required when status is published' });
      }
      }),
});

export const collections = { posts };
