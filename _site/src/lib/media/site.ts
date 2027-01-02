// Site-side entry points: frontmatter media (paths relative to a post or group folder) → markup and meta.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { createOptimizer, type Optimizer } from './optimize.ts';
import { renderPicture } from './picture.ts';
import type { Cover, Social, Thumbnail } from './schema.ts';
import { spConfig } from '../../../sp.config.ts';

/** A post or series group folder. */
export interface MediaOwner {
  url: string;
  absDir: string;
}

export interface SeoImage {
  url: string;
  width: number;
  height: number;
  alt: string;
}

const siteDir = path.join(import.meta.env.SP_REPO_ROOT, '_site');

export const optimizerFor = (owner: MediaOwner): Optimizer =>
  createOptimizer({ siteDir, mode: import.meta.env.DEV ? 'dev' : 'build', baseUrl: owner.url });

const abs = (owner: MediaOwner, rel: string) => path.join(owner.absDir, rel);

/** Fails the build when frontmatter links a file that is not there. */
export function assertMediaExists(owner: MediaOwner, media: object | undefined): void {
  for (const value of Object.values(media ?? {})) {
    if (typeof value === 'string' && value.startsWith('./_assets/')) {
      if (!fs.existsSync(abs(owner, value))) {
        throw new Error(`[content] ${owner.url}: media file linked in frontmatter is missing: ${value}`);
      }
    } else if (value && typeof value === 'object') assertMediaExists(owner, value);
  }
}

export function coverPicture(owner: MediaOwner, cover: Cover, zoom = false, describedBy?: string): Promise<string> {
  const files = (p: { light: string; dark: string } | undefined) =>
    p ? { light: abs(owner, p.light), dark: abs(owner, p.dark) } : {};
  return renderPicture(optimizerFor(owner), {
    variants: { desktop: files(cover.desktop), mobile: files(cover.mobile) },
    widths: { desktop: [800, 1200, 1600], mobile: [540, 1080] },
    sizes: { desktop: '(max-width: 860px) 100vw, 820px', mobile: '100vw' },
    display: { desktop: 820, mobile: 640 },
    zoom,
    alt: cover.alt,
    describedBy,
    loading: 'eager',
    fetchPriority: 'high',
  });
}

/** Decorative in post lists: the linked title next to it carries the meaning. */
export function thumbnailPicture(owner: MediaOwner, thumb: Thumbnail): Promise<string> {
  const sizes = '(max-width: 560px) 100vw, 160px';
  return renderPicture(optimizerFor(owner), {
    variants: { desktop: { light: abs(owner, thumb.light), dark: abs(owner, thumb.dark) }, mobile: {} },
    widths: { desktop: [320, 800], mobile: [320, 800] },
    sizes: { desktop: sizes, mobile: sizes },
    alt: '',
  });
}

export interface SeoSource {
  owner: MediaOwner;
  media?: { social?: Social; cover?: Cover };
}

export const DEFAULT_SEO_IMAGE: SeoImage = { url: '/og-default.jpg', width: 1200, height: 630, alt: spConfig.siteName };

/** Own social image → series social image → own light cover (cropped) → site default. */
export async function seoImage(own: SeoSource, series?: SeoSource): Promise<SeoImage> {
  for (const source of [own, series]) {
    const social = source?.media?.social;
    if (!source || !social) continue;
    const meta = await sharp(abs(source.owner, social.og)).metadata();
    return {
      url: `${source.owner.url}${social.og.slice(2)}`,
      width: meta.autoOrient.width,
      height: meta.autoOrient.height,
      alt: social.alt,
    };
  }
  const cover = own.media?.cover;
  if (!cover) return DEFAULT_SEO_IMAGE;
  const og = await optimizerFor(own.owner).crop(abs(own.owner, cover.desktop.light), 1200, 630, 'jpg');
  return { ...og, alt: cover.alt };
}
