// Frontmatter `media` shapes shared by posts (content.config.ts) and series groups (series.ts).
import { z } from 'astro/zod';

const imagePath = z.string().regex(/^\.\/_assets\/.+\.(png|jpe?g|webp)$/, 'must be an image under ./_assets/');
const pair = z.strictObject({ light: imagePath, dark: imagePath });

export const coverSchema = z.strictObject({
  desktop: pair,
  mobile: pair.optional(),
  alt: z.string().min(1),
  caption: z.string().min(1).optional(),
  /** Long description, Markdown. */
  description: z.string().min(1).optional(),
});
export const thumbnailSchema = pair.extend({ alt: z.string().min(1) });
export const socialSchema = z.strictObject({
  og: imagePath,
  portrait: imagePath.optional(),
  square: imagePath.optional(),
  landscape: imagePath.optional(),
  story: imagePath.optional(),
  alt: z.string().min(1),
});

export type Cover = z.infer<typeof coverSchema>;
export type Thumbnail = z.infer<typeof thumbnailSchema>;
export type Social = z.infer<typeof socialSchema>;
